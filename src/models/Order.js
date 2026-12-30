const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Order = sequelize.define('Order', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    order_number: { 
        type: DataTypes.STRING(50), 
        allowNull: false, 
        unique: true,
        defaultValue: () => 'ORD-' + Date.now() + '-' + Math.floor(1000 + Math.random() * 9000)
    },
    user_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' } },
    total_amount: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    subtotal: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
    tax: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
    delivery_charge: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
    loyalty_discount: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 },
    status: { type: DataTypes.STRING(50), defaultValue: 'pending' },
    payment_method: { type: DataTypes.STRING(50), allowNull: true },
    payment_status: { type: DataTypes.STRING(50), defaultValue: 'pending' },
    stock_reserved: { type: DataTypes.BOOLEAN, defaultValue: false },
    loyalty_earned: { type: DataTypes.BOOLEAN, defaultValue: false },
    shipping_address: { type: DataTypes.TEXT, allowNull: false },
    phone_number: { type: DataTypes.STRING(20), allowNull: true },
    receipt_image_url: { type: DataTypes.TEXT, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true }
}, {
    tableName: 'orders',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = Order;