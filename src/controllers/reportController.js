const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const Report = require('../models/Report');
const Order = require('../models/Order');
const OrderItem = require('../models/OrderItem');
const Product = require('../models/Product');
const ProductSize = require('../models/ProductSize');
const User = require('../models/User');

function buildDateRange(type, month, year, startDate, endDate) {
    let start, end;
    if (type === 'daily' && startDate) {
        start = new Date(startDate);
        end = new Date(startDate);
        end.setHours(23, 59, 59, 999);
    } else if (type === 'weekly' && startDate && endDate) {
        start = new Date(startDate);
        end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
    } else if (type === 'custom' && startDate && endDate) {
        start = new Date(startDate);
        end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
    } else {
        start = new Date(year, (month || 1) - 1, 1);
        end = new Date(year, (month || 1), 0, 23, 59, 59, 999);
    }
    return { start, end };
}

// ===== GENERATE REPORT =====
exports.generateReport = async (req, res, next) => {
    try {
        const { type, month, year, startDate, endDate, title, notes, filters } = req.body;
        const userId = req.user.id;

        const reportType = type || 'sales';
        const range = buildDateRange(req.body.dateRange, month, year, startDate, endDate);

        const reportTitle = title || `${reportType.charAt(0).toUpperCase() + reportType.slice(1)} Report - ${range.start.toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })} to ${range.end.toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })}`;

        let reportData = {};

        switch (reportType) {
            case 'sales':
                reportData = await generateSalesReport(range, filters);
                break;
            case 'inventory':
                reportData = await generateInventoryReport();
                break;
            case 'orders':
                reportData = await generateOrdersReport(range, filters);
                break;
            default:
                reportData = await generateSalesReport(range, filters);
        }

        const report = await Report.create({
            title: reportTitle,
            type: reportType,
            notes: notes || null,
            report_month: month || range.start.getMonth() + 1,
            report_year: year || range.start.getFullYear(),
            date_start: range.start,
            date_end: range.end,
            filters: filters || null,
            generated_by: userId,
            data: reportData
        });

        res.status(201).json({
            message: 'Report generated successfully',
            report,
            data: reportData
        });
    } catch (error) {
        console.error('Error generating report:', error);
        res.status(500).json({ message: error.message || 'Failed to generate report' });
    }
};

async function generateSalesReport(range, filters) {
    const where = {
        status: 'delivered',
        created_at: { [Op.between]: [range.start, range.end] }
    };

    if (filters && filters.payment_method) {
        where.payment_method = filters.payment_method;
    }

    const orders = await Order.findAll({
        where,
        include: [{ model: OrderItem, as: 'items' }]
    });

    const totalOrders = orders.length;
    const totalRevenue = orders.reduce((sum, o) => sum + parseFloat(o.total_amount || 0), 0);
    let totalItemsSold = 0;
    const productSales = {};
    const dailyRevenue = {};

    for (const order of orders) {
        const dateKey = new Date(order.created_at).toISOString().slice(0, 10);
        dailyRevenue[dateKey] = (dailyRevenue[dateKey] || 0) + parseFloat(order.total_amount);

        for (const item of order.items) {
            totalItemsSold += item.quantity;
            const pn = item.product_name;
            if (!productSales[pn]) productSales[pn] = { quantity: 0, revenue: 0 };
            productSales[pn].quantity += item.quantity;
            productSales[pn].revenue += parseFloat(item.subtotal || 0);
        }
    }

    const revenueTrend = Object.entries(dailyRevenue)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, revenue]) => ({ date, revenue: Math.round(revenue * 100) / 100 }));

    const topProducts = Object.entries(productSales)
        .sort((a, b) => b[1].quantity - a[1].quantity)
        .slice(0, 10)
        .map(([name, info]) => ({ name, ...info, revenue: Math.round(info.revenue * 100) / 100 }));

    return {
        summary: {
            total_orders: totalOrders,
            total_revenue: Math.round(totalRevenue * 100) / 100,
            total_items_sold: totalItemsSold,
            average_order_value: totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0
        },
        revenue_trend: revenueTrend,
        top_products: topProducts,
        orders: orders.map(o => ({
            order_number: o.order_number,
            total_amount: parseFloat(o.total_amount),
            created_at: o.created_at,
            payment_method: o.payment_method,
            status: o.status
        }))
    };
}

async function generateInventoryReport() {
    const products = await Product.findAll({
        include: [{ model: ProductSize, as: 'sizes' }]
    });

    let totalStock = 0;
    let totalProducts = products.length;
    let lowStockItems = [];
    const categoryBreakdown = {};

    for (const p of products) {
        let stock = 0;
        if (p.sizes && p.sizes.length > 0) {
            stock = p.sizes.reduce((s, sz) => s + (parseInt(sz.stock_quantity) || 0), 0);
        } else {
            stock = parseInt(p.stock_quantity) || 0;
        }
        totalStock += stock;

        const cat = p.category || 'Uncategorized';
        if (!categoryBreakdown[cat]) categoryBreakdown[cat] = { count: 0, stock: 0 };
        categoryBreakdown[cat].count += 1;
        categoryBreakdown[cat].stock += stock;

        if (stock <= 5) {
            lowStockItems.push({
                name: p.name,
                category: p.category,
                stock,
                sizes: p.sizes ? p.sizes.map(s => ({ size: s.size, stock: s.stock_quantity })) : []
            });
        }
    }

    const categoryChart = Object.entries(categoryBreakdown)
        .map(([name, info]) => ({ name, count: info.count, stock: info.stock }));

    lowStockItems.sort((a, b) => a.stock - b.stock);

    return {
        summary: {
            total_products: totalProducts,
            total_stock: totalStock,
            low_stock_count: lowStockItems.length
        },
        category_breakdown: categoryChart,
        low_stock_items: lowStockItems.slice(0, 20)
    };
}

async function generateOrdersReport(range, filters) {
    const where = {
        created_at: { [Op.between]: [range.start, range.end] }
    };
    if (filters && filters.status) where.status = filters.status;
    if (filters && filters.payment_status) where.payment_status = filters.payment_status;

    const orders = await Order.findAll({
        where,
        include: [{ model: OrderItem, as: 'items' }]
    });

    const statusBreakdown = {};
    let totalRevenue = 0;
    let totalOrders = orders.length;

    for (const o of orders) {
        const st = o.status || 'unknown';
        if (!statusBreakdown[st]) statusBreakdown[st] = { count: 0, revenue: 0 };
        statusBreakdown[st].count += 1;
        statusBreakdown[st].revenue += parseFloat(o.total_amount || 0);
        totalRevenue += parseFloat(o.total_amount || 0);
    }

    const statusChart = Object.entries(statusBreakdown).map(([status, info]) => ({
        status,
        count: info.count,
        revenue: Math.round(info.revenue * 100) / 100
    }));

    const paymentBreakdown = {};
    for (const o of orders) {
        const pm = o.payment_method || 'unknown';
        if (!paymentBreakdown[pm]) paymentBreakdown[pm] = 0;
        paymentBreakdown[pm] += 1;
    }

    return {
        summary: {
            total_orders: totalOrders,
            total_revenue: Math.round(totalRevenue * 100) / 100
        },
        status_breakdown: statusChart,
        payment_breakdown: Object.entries(paymentBreakdown).map(([method, count]) => ({ method, count })),
        orders: orders.map(o => ({
            order_number: o.order_number,
            total_amount: parseFloat(o.total_amount),
            status: o.status,
            payment_method: o.payment_method,
            payment_status: o.payment_status,
            created_at: o.created_at
        }))
    };
}

// ===== GET REPORTS =====
exports.getReports = async (req, res, next) => {
    try {
        const { page = 1, limit = 20 } = req.query;
        const offset = (parseInt(page) - 1) * parseInt(limit);

        const { count, rows } = await Report.findAndCountAll({
            include: [{ model: User, as: 'generatedBy', attributes: ['id', 'full_name', 'email'] }],
            order: [['created_at', 'DESC']],
            limit: parseInt(limit),
            offset: parseInt(offset)
        });

        res.json({
            reports: rows,
            pagination: { total: count, page: parseInt(page), limit: parseInt(limit), totalPages: Math.ceil(count / parseInt(limit)) }
        });
    } catch (error) {
        console.error('Error loading reports:', error);
        res.json({ reports: [], pagination: { total: 0, page: 1, limit: 20, totalPages: 0 } });
    }
};

// ===== GET REPORT BY ID =====
exports.getReportById = async (req, res, next) => {
    try {
        const report = await Report.findByPk(req.params.id, {
            include: [{ model: User, as: 'generatedBy', attributes: ['id', 'full_name', 'email'] }]
        });
        if (!report) return res.status(404).json({ message: 'Report not found' });
        res.json(report);
    } catch (error) {
        next(error);
    }
};

// ===== GET REPORT BY MONTH =====
exports.getReportByMonth = async (req, res, next) => {
    try {
        const { month, year } = req.params;
        const report = await Report.findOne({
            where: { report_month: month, report_year: year },
            include: [{ model: User, as: 'generatedBy', attributes: ['id', 'full_name', 'email'] }]
        });
        if (!report) return res.status(404).json({ message: 'Report not found for this month' });
        res.json(report);
    } catch (error) {
        next(error);
    }
};

// ===== UPDATE REPORT =====
exports.updateReport = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { title, notes } = req.body;

        const report = await Report.findByPk(id);
        if (!report) return res.status(404).json({ message: 'Report not found' });

        const updates = {};
        if (title !== undefined) updates.title = title;
        if (notes !== undefined) updates.notes = notes;
        await report.update(updates);

        res.json({ message: 'Report updated successfully', report });
    } catch (error) {
        next(error);
    }
};

// ===== DELETE REPORT =====
exports.deleteReport = async (req, res, next) => {
    try {
        const report = await Report.findByPk(req.params.id);
        if (!report) return res.status(404).json({ message: 'Report not found' });
        await report.destroy();
        res.json({ message: 'Report deleted successfully' });
    } catch (error) {
        next(error);
    }
};

// ===== EXPORT REPORT =====
exports.exportReport = async (req, res, next) => {
    try {
        const report = await Report.findByPk(req.params.id);
        if (!report) return res.status(404).json({ message: 'Report not found' });
        if (!report.data) return res.status(400).json({ message: 'Report has no data' });

        const format = req.query.format || 'csv';
        const data = report.data;

        if (format === 'csv') {
            let csv = '';
            // Summary
            csv += 'Outpost System Report\n';
            csv += `Title,${report.title}\n`;
            csv += `Type,${report.type}\n`;
            csv += `Generated,${new Date(report.created_at).toLocaleString()}\n\n`;

            if (data.summary) {
                csv += 'Summary\n';
                csv += 'Metric,Value\n';
                for (const [key, val] of Object.entries(data.summary)) {
                    csv += `${key},${val}\n`;
                }
                csv += '\n';
            }

            if (data.top_products) {
                csv += 'Top Products\n';
                csv += 'Name,Quantity,Revenue\n';
                for (const p of data.top_products) {
                    csv += `${p.name},${p.quantity},${p.revenue}\n`;
                }
                csv += '\n';
            }

            if (data.orders) {
                csv += 'Orders\n';
                csv += 'Order Number,Total Amount,Status,Payment Method,Date\n';
                for (const o of data.orders) {
                    csv += `${o.order_number},${o.total_amount},${o.status},${o.payment_method},${new Date(o.created_at).toISOString()}\n`;
                }
            }

            if (data.low_stock_items) {
                csv += '\nLow Stock Items\n';
                csv += 'Name,Category,Stock\n';
                for (const item of data.low_stock_items) {
                    csv += `${item.name},${item.category},${item.stock}\n`;
                }
            }

            if (data.category_breakdown) {
                csv += '\nCategory Breakdown\n';
                csv += 'Category,Products,Stock\n';
                for (const c of data.category_breakdown) {
                    csv += `${c.name},${c.count},${c.stock}\n`;
                }
            }

            if (data.status_breakdown) {
                csv += '\nOrder Status Breakdown\n';
                csv += 'Status,Count,Revenue\n';
                for (const s of data.status_breakdown) {
                    csv += `${s.status},${s.count},${s.revenue}\n`;
                }
            }

            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="${report.title.replace(/[^a-zA-Z0-9]/g, '_')}.csv"`);
            res.send(csv);
        } else {
            res.status(400).json({ message: 'Unsupported format. Use csv.' });
        }
    } catch (error) {
        next(error);
    }
};
