const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ProductSize = sequelize.define('ProductSize', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    product_id: { type: DataTypes.UUID, allowNull: false, references: { model: 'products', key: 'id' } },
    size: { type: DataTypes.STRING(50), allowNull: false },
    stock_quantity: { type: DataTypes.INTEGER, defaultValue: 0, validate: { min: 0 } },
    reserved_stock: { type: DataTypes.INTEGER, defaultValue: 0, validate: { min: 0 } },
    price_adjustment: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0 }
}, {
    tableName: 'product_sizes',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = ProductSize;