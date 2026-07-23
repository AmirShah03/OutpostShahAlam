const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Report = sequelize.define('Report', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    title: { type: DataTypes.STRING(255), allowNull: false },
    type: { type: DataTypes.STRING(50), allowNull: true, defaultValue: 'sales' },
    notes: { type: DataTypes.TEXT, allowNull: true },
    report_month: { type: DataTypes.INTEGER, allowNull: true },
    report_year: { type: DataTypes.INTEGER, allowNull: true },
    date_start: { type: DataTypes.DATEONLY, allowNull: true },
    date_end: { type: DataTypes.DATEONLY, allowNull: true },
    filters: { type: DataTypes.JSONB, allowNull: true },
    file_path: { type: DataTypes.STRING(500), allowNull: true },
    generated_by: { type: DataTypes.UUID, allowNull: false, references: { model: 'users', key: 'id' } },
    data: { type: DataTypes.JSONB, allowNull: true }
}, {
    tableName: 'reports',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
});

module.exports = Report;
