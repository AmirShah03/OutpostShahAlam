const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Shipment = sequelize.define('Shipment', {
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
        field: 'order_id',
        unique: true
    },
    tracking_number: {
        type: DataTypes.STRING(100),
        allowNull: true,
        field: 'tracking_number'
    },
    carrier: {
        type: DataTypes.STRING(100),
        allowNull: true
    },
    // ===== THE FIX: Use STRING, NOT ENUM =====
    status: {
        type: DataTypes.STRING(50),  // ✅ THIS PREVENTS THE ENUM ERROR
        defaultValue: 'pending'
    },
    estimated_delivery: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'estimated_delivery'
    },
    expected_delivery_time: {
        type: DataTypes.STRING(20),
        allowNull: true,
        field: 'expected_delivery_time'
    },
    actual_delivery: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'actual_delivery'
    }
}, {
    tableName: 'shipments',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = Shipment;