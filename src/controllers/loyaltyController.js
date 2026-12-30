const LoyaltyPoint = require('../models/LoyaltyPoint');
const LoyaltyTransaction = require('../models/LoyaltyTransaction');
const Order = require('../models/Order');

// UCD500 - Manage Loyalty Points
exports.getPoints = async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    const [loyaltyPoints] = await LoyaltyPoint.findOrCreate({
      where: { user_id: userId },
      defaults: { balance: 0, total_earned: 0, total_used: 0 }
    });

    res.json({
      balance: loyaltyPoints.balance,
      total_earned: loyaltyPoints.total_earned,
      total_used: loyaltyPoints.total_used
    });
  } catch (error) {
    next(error);
  }
};

exports.getTransactions = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { page = 1, limit = 20 } = req.query;
    
    const offset = (parseInt(page) - 1) * parseInt(limit);
    
    const { count, rows } = await LoyaltyTransaction.findAndCountAll({
      where: { user_id: userId },
      order: [['created_at', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });
    
    res.json({
      transactions: rows,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / parseInt(limit))
      }
    });
  } catch (error) {
    next(error);
  }
};

// Get available points for a specific order
exports.getAvailablePointsForOrder = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const userId = req.user.id;
    
    const order = await Order.findOne({
      where: { id: orderId, user_id: userId }
    });
    
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }
    
    const loyaltyPoints = await LoyaltyPoint.findOne({
      where: { user_id: userId }
    });
    
    // Max 20% of the final checkout price (1 point = RM0.10), never above subtotal
    const originalTotal = (parseFloat(order.subtotal) || 0) +
        (parseFloat(order.tax) || 0) + (parseFloat(order.delivery_charge) || 0);
    const maxDiscount = Math.min(originalTotal * 0.20, parseFloat(order.subtotal) || 0);
    const maxPointsToUse = Math.floor(maxDiscount / 0.10);
    
    res.json({
      balance: loyaltyPoints ? loyaltyPoints.balance : 0,
      max_points_to_use: maxPointsToUse,
      value_per_point: 0.10 // RM0.10 per point
    });
  } catch (error) {
    next(error);
  }
};