const User = require('./User');
const Product = require('./Product');
const ProductSize = require('./ProductSize');
const Cart = require('./Cart');
const CartItem = require('./CartItem');
const Order = require('./Order');
const OrderItem = require('./OrderItem');
const LoyaltyPoint = require('./LoyaltyPoint');
const LoyaltyTransaction = require('./LoyaltyTransaction');
const CancellationRequest = require('./CancellationRequest');
const Shipment = require('./Shipment');
const Report = require('./Report');

// ===== USER =====
User.hasOne(Cart, { foreignKey: 'userId', as: 'cart' });
Cart.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(Order, { foreignKey: 'user_id', as: 'orders' });
Order.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasOne(LoyaltyPoint, { foreignKey: 'user_id', as: 'loyaltyPoints' });
LoyaltyPoint.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(LoyaltyTransaction, { foreignKey: 'user_id', as: 'loyaltyTransactions' });
LoyaltyTransaction.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(CancellationRequest, { foreignKey: 'user_id', as: 'cancellationRequests' });
CancellationRequest.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

User.hasMany(Report, { foreignKey: 'generated_by', as: 'reports' });
Report.belongsTo(User, { foreignKey: 'generated_by', as: 'generatedBy' });

// ===== PRODUCT =====
Product.hasMany(ProductSize, { foreignKey: 'productId', as: 'sizes' });
ProductSize.belongsTo(Product, { foreignKey: 'productId', as: 'product' });

// ===== CART =====
Cart.hasMany(CartItem, { foreignKey: 'cartId', as: 'items' });
CartItem.belongsTo(Cart, { foreignKey: 'cartId', as: 'cart' });
CartItem.belongsTo(Product, { foreignKey: 'productId', as: 'product' });
Product.hasMany(CartItem, { foreignKey: 'productId', as: 'cartItems' });

// ===== ORDER =====
Order.hasMany(OrderItem, { foreignKey: 'order_id', as: 'items' });
OrderItem.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });
OrderItem.belongsTo(Product, { foreignKey: 'product_id', as: 'product' });
Product.hasMany(OrderItem, { foreignKey: 'product_id', as: 'orderItems' });

Order.hasOne(Shipment, { foreignKey: 'order_id', as: 'shipment' });
Shipment.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

Order.hasOne(CancellationRequest, { foreignKey: 'order_id', as: 'cancellationRequest' });
CancellationRequest.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

Order.hasMany(LoyaltyTransaction, { foreignKey: 'order_id', as: 'loyaltyTransactions' });
LoyaltyTransaction.belongsTo(Order, { foreignKey: 'order_id', as: 'order' });

// ===== CANCELLATION =====
User.hasMany(CancellationRequest, { foreignKey: 'staff_id', as: 'processedCancellations' });
CancellationRequest.belongsTo(User, { foreignKey: 'staff_id', as: 'staff' });

module.exports = {
    User, Product, ProductSize, Cart, CartItem, Order, OrderItem,
    LoyaltyPoint, LoyaltyTransaction, CancellationRequest, Shipment, Report
};