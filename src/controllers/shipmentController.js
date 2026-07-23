const Shipment = require('../models/Shipment');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');

// UCD9000 - View Shipment Information
exports.getShipmentInfo = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    const isStaff = ['staff', 'manager'].includes(req.user.role);
    
    const where = { id: orderId };
    if (!isStaff) {
      where.user_id = userId;
    }
    
    const order = await Order.findOne({
      where,
      include: [
        {
          model: OrderItem,
          as: 'items'
        },
        {
          model: Shipment,
          as: 'shipment'
        }
      ]
    });
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    
    res.json(order);
  } catch (error) {
    next(error);
  }
};

// Staff only: Update shipment
exports.updateShipment = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { tracking_number, carrier, status, estimated_delivery } = req.body;
    
    const shipment = await Shipment.findOne({ where: { order_id: orderId } });
    if (!shipment) {
      return res.status(404).json({ message: 'Shipment not found' });
    }
    
    await shipment.update({
      tracking_number: tracking_number || shipment.tracking_number,
      carrier: carrier || shipment.carrier,
      status: status || shipment.status,
      estimated_delivery: estimated_delivery || shipment.estimated_delivery,
      actual_delivery: status === 'delivered' ? new Date() : shipment.actual_delivery
    });
    
    // Update order status if needed
    if (status) {
      const order = await Order.findByPk(orderId);
      if (order) {
        const statusMap = {
          'packed': 'packed',
          'out_for_delivery': 'out_for_delivery',
          'delivered': 'delivered'
        };
        await order.update({ status: statusMap[status] || order.status });
      }
    }
    
    res.json({
      message: 'Shipment updated successfully',
      shipment
    });
  } catch (error) {
    next(error);
  }
};