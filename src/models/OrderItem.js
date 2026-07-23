const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const OrderItem = sequelize.define('OrderItem', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    order_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
            model: 'orders',
            key: 'id'
        },
        field: 'order_id'
    },
    product_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
            model: 'products',
            key: 'id'
        },
        field: 'product_id'
    },
    product_name: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'product_name'
    },
    product_price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        field: 'product_price',
        validate: { min: 0 }
    },
    quantity: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: { min: 1 }
    },
    size: {
        type: DataTypes.STRING(50),
        allowNull: true
    },
    subtotal: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        validate: { min: 0 }
    },
    image_url: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'image_url'
    }
}, {
    tableName: 'order_items',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: false
});

module.exports = OrderItem;