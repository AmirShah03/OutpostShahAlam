const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const LoyaltyPoint = sequelize.define('LoyaltyPoint', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    user_id: {
        type: DataTypes.UUID,
        allowNull: false,
        unique: true,
        references: {
            model: 'users',
            key: 'id'
        },
        field: 'user_id'
    },
    balance: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        validate: { min: 0 }
    },
    total_earned: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        field: 'total_earned',
        validate: { min: 0 }
    },
    total_used: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        field: 'total_used',
        validate: { min: 0 }
    }
}, {
    tableName: 'loyalty_points',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = LoyaltyPoint;