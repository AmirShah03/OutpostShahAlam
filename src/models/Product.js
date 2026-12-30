const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Product = sequelize.define('Product', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    name: { type: DataTypes.STRING(255), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    price: { type: DataTypes.DECIMAL(10, 2), allowNull: false, validate: { min: 0 } },
    category: { type: DataTypes.STRING(100), allowNull: true },
    color: { type: DataTypes.STRING(50), allowNull: true },
    stock_quantity: { type: DataTypes.INTEGER, defaultValue: 0 },
    reserved_stock: { type: DataTypes.INTEGER, defaultValue: 0 },
    image_url: { type: DataTypes.TEXT, allowNull: true },
    image_name: { type: DataTypes.STRING(255), allowNull: true },
    image_type: { type: DataTypes.STRING(50), defaultValue: 'url' },
    is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
}, {
    tableName: 'products',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = Product;