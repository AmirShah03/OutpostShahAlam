const User = require('../models/User');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Shipment = require('../models/Shipment');
const CancellationRequest = require('../models/CancellationRequest');
const LoyaltyPoint = require('../models/LoyaltyPoint');
const LoyaltyTransaction = require('../models/LoyaltyTransaction');

// UCD700 - Manage Customer Profile (Get)
exports.getProfile = async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json(user.toJSON());
  } catch (error) {
    console.error('Error getting profile:', error);
    res.status(500).json({ message: error.message || 'Failed to get profile' });
  }
};

// UCD700 - Manage Customer Profile (Update)
exports.updateProfile = async (req, res, next) => {
  try {
    const { full_name, phone_number, address } = req.body;
    const user = await User.findByPk(req.user.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if ((!user.address || !String(user.address).trim()) && (!address || !String(address).trim())) {
      return res.status(400).json({ message: 'Please add your delivery address before checkout' });
    }

    await user.update({
      full_name: full_name || user.full_name,
      phone_number: phone_number || user.phone_number,
      address: address || user.address
    });

    res.json({
      message: 'Profile updated successfully',
      user: user.toJSON()
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    res.status(500).json({ message: error.message || 'Failed to update profile' });
  }
};

// Delete user account and all associated data
exports.deleteAccount = async (req, res, next) => {
  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ message: 'Password is required' });
  }

  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isValid = await user.comparePassword(password);
    if (!isValid) {
      return res.status(401).json({ message: 'Incorrect password' });
    }

    const userId = user.id;

    const orders = await Order.findAll({ where: { user_id: userId }, attributes: ['id'] });
    const orderIds = orders.map(o => o.id);

    if (orderIds.length > 0) {
      await CancellationRequest.destroy({ where: { order_id: orderIds } });
      await OrderItem.destroy({ where: { order_id: orderIds } });
      await Shipment.destroy({ where: { order_id: orderIds } });
      await Order.destroy({ where: { user_id: userId } });
    }

    const cart = await Cart.findOne({ where: { userId } });
    if (cart) {
      await CartItem.destroy({ where: { cartId: cart.id } });
      await cart.destroy();
    }

    await LoyaltyTransaction.destroy({ where: { user_id: userId } });
    await LoyaltyPoint.destroy({ where: { user_id: userId } });

    await user.destroy();

    res.json({ message: 'Account deleted successfully' });
  } catch (error) {
    console.error('Error deleting account:', error);
    res.status(500).json({ message: error.message || 'Failed to delete account' });
  }
};
