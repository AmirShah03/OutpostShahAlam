const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Product = require('../models/Product');
const ProductSize = require('../models/ProductSize');
const Shipment = require('../models/Shipment');

function generateTrackingNumber() {
    const prefixes = ['MY', 'SG', 'TH', 'ID', 'PH', 'VN'];
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const nums = String(Math.floor(Math.random() * 1000000000)).padStart(9, '0');
    return `${prefix}${nums}MY`;
}

function generateDeliveryTime() {
    const hours = Math.floor(Math.random() * 11) + 8; // 8..18 (8am-6pm)
    const minutes = Math.random() < 0.5 ? '00' : '30';
    const period = hours >= 12 ? 'PM' : 'AM';
    const displayHour = hours > 12 ? hours - 12 : hours;
    return `${displayHour}:${minutes} ${period}`;
}

function randomCarrier() {
    const carriers = ['J&T Express', 'DHL eCommerce', 'PosLaju', 'GDEX', 'Ninja Van', 'Shopee Xpress', 'City-Link', 'ABX Express'];
    return carriers[Math.floor(Math.random() * carriers.length)];
}

// UCD600 - Make Payment
exports.makePayment = async (req, res, next) => {
  const t = await sequelize.transaction();
  
  try {
    const { orderId, paymentMethod, receiptImage } = req.body;
    const userId = req.user.id;
    
    const order = await Order.findOne({
      where: { id: orderId, user_id: userId }
    });
    
    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: 'Order not found' });
    }
    
    if (order.payment_status !== 'pending') {
      await t.rollback();
      return res.status(400).json({ message: 'Payment already processed' });
    }
    
    // Process based on payment method
    let paymentStatus = 'pending';
    let orderStatus = 'pending_verification';
    
    if (paymentMethod === 'card') {
      // Simulate card payment processing
      paymentStatus = 'verified';
      orderStatus = 'processing';

      // Generate random shipment info for card payment
      const shipment = await Shipment.findOne({ where: { order_id: order.id }, transaction: t });
      if (shipment) {
        await shipment.update({
          tracking_number: generateTrackingNumber(),
          carrier: randomCarrier(),
          status: 'packed',
          estimated_delivery: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)
        }, { transaction: t });
      }
      
    } else if (paymentMethod === 'online_banking' || paymentMethod === 'qr_code') {
      // Manual verification required
      if (!receiptImage) {
        await t.rollback();
        return res.status(400).json({ message: 'Receipt image required for manual payment' });
      }
      
      order.receipt_image_url = receiptImage;
      paymentStatus = 'pending';
      orderStatus = 'pending_verification';
    } else {
      await t.rollback();
      return res.status(400).json({ message: 'Invalid payment method' });
    }
    
    await order.update({
      payment_method: paymentMethod,
      payment_status: paymentStatus,
      status: orderStatus
    }, { transaction: t });
    
    await t.commit();
    
    res.json({
      message: 'Payment processed successfully',
      order,
      payment_status: paymentStatus,
      requires_verification: paymentMethod !== 'card'
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};

// Staff only: Verify payment
exports.verifyPayment = async (req, res, next) => {
  const t = await sequelize.transaction();
  
  try {
    const { orderId } = req.params;
    const { status, notes } = req.body; // status: 'verified' or 'rejected'
    
    const order = await Order.findByPk(orderId);
    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: 'Order not found' });
    }
    
    if (status === 'verified') {
      // Deduct stock from products and product_sizes
      const orderItems = await OrderItem.findAll({ where: { order_id: orderId }, transaction: t });
      for (const item of orderItems) {
        if (item.size) {
          const sizeRow = await ProductSize.findOne({
            where: { product_id: item.product_id, size: item.size },
            transaction: t
          });
          if (sizeRow) {
            const deductQty = Math.min(item.quantity, sizeRow.stock_quantity);
            await ProductSize.update(
              { stock_quantity: sizeRow.stock_quantity - deductQty },
              { where: { id: sizeRow.id }, transaction: t }
            );
          }
        } else {
          const product = await Product.findByPk(item.product_id, { transaction: t });
          if (product) {
            const deductQty = Math.min(item.quantity, product.stock_quantity);
            await Product.update(
              { stock_quantity: product.stock_quantity - deductQty },
              { where: { id: item.product_id }, transaction: t }
            );
          }
        }
      }

      await order.update({
        payment_status: 'verified',
        status: 'processing'
      }, { transaction: t });

      // Generate random shipment info
      const shipment = await Shipment.findOne({ where: { order_id: orderId }, transaction: t });
      if (shipment) {
        await shipment.update({
          tracking_number: generateTrackingNumber(),
          carrier: randomCarrier(),
          status: 'packed',
          estimated_delivery: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
          expected_delivery_time: generateDeliveryTime()
        }, { transaction: t });
      }

    } else {
      await order.update({
        payment_status: 'failed',
        status: 'cancelled',
        notes: notes || 'Payment verification failed'
      }, { transaction: t });
    }
    
    await t.commit();
    
    res.json({
      message: `Payment ${status} successfully`,
      order
    });
  } catch (error) {
    await t.rollback();
    next(error);
  }
};