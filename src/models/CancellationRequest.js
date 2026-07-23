const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const CancellationRequest = sequelize.define('CancellationRequest', {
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
    user_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
            model: 'users',
            key: 'id'
        },
        field: 'user_id'
    },
    reason: {
        type: DataTypes.TEXT,
        allowNull: false
    },
    // ===== THE FIX: Use STRING, NOT ENUM =====
    status: {
        type: DataTypes.STRING(50),  // ✅ THIS PREVENTS THE ENUM ERROR
        defaultValue: 'pending'
    },
    staff_id: {
        type: DataTypes.UUID,
        allowNull: true,
        references: {
            model: 'users',
            key: 'id'
        },
        field: 'staff_id'
    },
    previous_status: {
        type: DataTypes.STRING(50),
        allowNull: true,
        field: 'previous_status'
    },
    staff_notes: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'staff_notes'
    }
}, {
    tableName: 'cancellation_requests',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = CancellationRequest;