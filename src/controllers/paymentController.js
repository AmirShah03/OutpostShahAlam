const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Product = require('../models/Product');
const ProductSize = require('../models/ProductSize');
const Shipment = require('../models/Shipment');
const stockService = require('../services/stockService');
const loyaltyService = require('../services/loyaltyService');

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

// Simulated FPX bank authentication (E1)
// A real integration would call the bank gateway here. For this demo the
// account '0000000000' is rejected so the failure/retry flow can be tested.
exports.authenticateBank = async (req, res, next) => {
  try {
    const { bank, account_number } = req.body;

    if (!bank || typeof bank !== 'string' || !bank.trim()) {
      return res.status(400).json({
        code: 'BANK_REQUIRED',
        message: 'Please select a bank.'
      });
    }

    const account = String(account_number || '').trim();
    if (!/^\d+$/.test(account)) {
      return res.status(400).json({
        code: 'INVALID_ACCOUNT_NUMBER',
        message: 'Bank account number must contain digits only.'
      });
    }
    if (account.length > 10) {
      return res.status(400).json({
        code: 'ACCOUNT_TOO_LONG',
        message: 'Bank account number must not exceed 10 digits.'
      });
    }

    // Mock gateway response: all-zero accounts fail authentication.
    if (/^0+$/.test(account)) {
      return res.status(401).json({
        code: 'BANK_AUTH_FAILED',
        message: 'Invalid Bank Credentials'
      });
    }

    return res.json({
      authenticated: true,
      bank,
      account_number: account
    });
  } catch (error) {
    next(error);
  }
};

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

    // Reserve stock on payment (temporary deduction until staff approves)
    if (!order.stock_reserved) {
      const reservedItems = await OrderItem.findAll({ where: { order_id: order.id }, transaction: t });
      await stockService.reserveStock(reservedItems, t);
      await order.update({ stock_reserved: true }, { transaction: t });
    }
    const orderItems = await OrderItem.findAll({ where: { order_id: order.id }, transaction: t });
    
    // Process based on payment method
    let paymentStatus = 'pending';
    let orderStatus = 'pending_verification';
    
    if (paymentMethod === 'card') {
      // Simulate card payment processing
      paymentStatus = 'verified';
      orderStatus = 'processing';

      // Card payment is auto-approved: make the temporary deduction permanent
      await stockService.finalizeReservedStock(orderItems, t);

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
      status: orderStatus,
      stock_reserved: paymentStatus === 'verified' ? false : order.stock_reserved
    }, { transaction: t });

    // Card payment is instantly approved -> award 1 point per RM10 if no discount claimed
    if (paymentStatus === 'verified') {
      await loyaltyService.awardOrderPoints(order, t);
    }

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
    
    const order = await Order.findByPk(orderId, { transaction: t });
    if (!order) {
      await t.rollback();
      return res.status(404).json({ message: 'Order not found' });
    }
    if (order.payment_status !== 'pending') {
      await t.rollback();
      return res.status(400).json({ message: 'Payment already processed' });
    }

    const orderItems = await OrderItem.findAll({ where: { order_id: orderId }, transaction: t });

    if (status === 'verified') {
      // Stock was temporarily deducted at payment -> approval makes it permanent.
      // (Older orders without a reservation are deducted here instead.)
      if (order.stock_reserved) {
        await stockService.finalizeReservedStock(orderItems, t);
      } else {
        await stockService.reserveStock(orderItems, t);
        await stockService.finalizeReservedStock(orderItems, t);
      }

      await order.update({
        payment_status: 'verified',
        status: 'processing',
        stock_reserved: false
      }, { transaction: t });

      // Reward loyalty points only when the customer did not claim a discount
      await loyaltyService.awardOrderPoints(order, t);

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
      // Rejected payment -> return reserved stock to available stock
      if (order.stock_reserved) {
        await stockService.releaseReservedStock(orderItems, t);
      }
      await loyaltyService.revokeOrderPoints(order, t);
      await order.update({
        payment_status: 'failed',
        status: 'cancelled',
        stock_reserved: false,
        notes: notes || 'Payment verification failed'
      }, { transaction: t });
    }
    
    await t.commit();
    
    res.json({
      message: `Payment ${status} successfully`,
      order
    });
  } catch (error) {
    if (!t.finished) await t.rollback();
    next(error);
  }
};