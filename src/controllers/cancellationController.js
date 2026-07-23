const { sequelize } = require('../config/database');
const { CancellationRequest, Order, OrderItem, Product, ProductSize, Shipment, User, LoyaltyPoint, LoyaltyTransaction } = require('../models');

// ===== REQUEST CANCELLATION =====
exports.requestCancellation = async (req, res, next) => {
    const t = await sequelize.transaction();
    
    try {
        const { orderId, reason } = req.body;
        const userId = req.user.id;
        
        if (!reason || reason.trim().length === 0) {
            await t.rollback();
            return res.status(400).json({ message: 'Please provide a reason for cancellation' });
        }
        
        const order = await Order.findOne({
            where: { id: orderId, user_id: userId }
        });
        
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        
        const cancellableStatuses = ['pending', 'pending_verification', 'processing'];
        if (!cancellableStatuses.includes(order.status)) {
            await t.rollback();
            return res.status(400).json({ 
                message: 'Order cannot be cancelled at this stage.' 
            });
        }
        
        const existingRequest = await CancellationRequest.findOne({
            where: { order_id: orderId, status: 'pending' }
        });
        
        if (existingRequest) {
            await t.rollback();
            return res.status(400).json({ message: 'Cancellation request already submitted' });
        }
        
        const request = await CancellationRequest.create({
            order_id: orderId,
            user_id: userId,
            reason: reason,
            status: 'pending',
            previous_status: order.status
        }, { transaction: t });
        
        await order.update({
            status: 'cancellation_requested'
        }, { transaction: t });
        
        await t.commit();
        
        res.status(201).json({
            message: 'Cancellation request submitted successfully',
            request
        });
    } catch (error) {
        await t.rollback();
        console.error('Error requesting cancellation:', error);
        res.status(500).json({ message: error.message || 'Failed to request cancellation' });
    }
};

// ===== GET CANCELLATION REQUESTS (STAFF) =====
exports.getCancellationRequests = async (req, res, next) => {
    try {
        const { status, page = 1, limit = 20 } = req.query;
        
        const where = {};
        if (status) where.status = status;
        
        const offset = (parseInt(page) - 1) * parseInt(limit);
        
        const { count, rows } = await CancellationRequest.findAndCountAll({
            where,
            include: [
                {
                    model: Order,
                    as: 'order'
                },
                {
                    model: User,
                    as: 'user',
                    attributes: ['id', 'full_name', 'email', 'phone_number']
                }
            ],
            order: [['created_at', 'DESC']],
            limit: parseInt(limit),
            offset: parseInt(offset)
        });
        
        res.json({
            requests: rows,
            pagination: {
                total: count,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages: Math.ceil(count / parseInt(limit))
            }
        });
    } catch (error) {
        console.error('Error getting cancellation requests:', error);
        res.status(500).json({ message: error.message || 'Failed to load cancellation requests' });
    }
};

// ===== PROCESS CANCELLATION (STAFF) =====
exports.processCancellation = async (req, res, next) => {
    const t = await sequelize.transaction();
    
    try {
        const { requestId } = req.params;
        const { action, staff_notes } = req.body;
        const staffId = req.user.id;
        
        const request = await CancellationRequest.findByPk(requestId);
        if (!request) {
            await t.rollback();
            return res.status(404).json({ message: 'Cancellation request not found' });
        }
        
        if (request.status !== 'pending') {
            await t.rollback();
            return res.status(400).json({ message: 'Request already processed' });
        }
        
        const order = await Order.findByPk(request.order_id);
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        
        await request.update({
            status: action === 'approve' ? 'approved' : 'rejected',
            staff_id: staffId,
            staff_notes: staff_notes || null
        }, { transaction: t });
        
        if (action === 'approve') {
            await order.update({
                status: 'cancelled',
                payment_status: 'refunded'
            }, { transaction: t });
            
            const orderItems = await OrderItem.findAll({ 
                where: { order_id: order.id },
                transaction: t
            });
            
            for (const item of orderItems) {
                if (item.size) {
                    await ProductSize.increment(
                        'stock_quantity',
                        { by: item.quantity, where: { product_id: item.product_id, size: item.size }, transaction: t }
                    );
                } else {
                    await Product.increment(
                        'stock_quantity',
                        { by: item.quantity, where: { id: item.product_id }, transaction: t }
                    );
                }
            }
            
            await Shipment.update(
                { status: 'cancelled' },
                { where: { order_id: order.id }, transaction: t }
            );
            
            if (order.loyalty_discount > 0) {
                const pointsToRefund = Math.round(order.loyalty_discount / 0.10);
                const loyaltyPoints = await LoyaltyPoint.findOne({ 
                    where: { user_id: order.user_id },
                    transaction: t
                });
                if (loyaltyPoints) {
                    await LoyaltyPoint.update(
                        { 
                            balance: loyaltyPoints.balance + pointsToRefund,
                            total_used: loyaltyPoints.total_used - pointsToRefund
                        },
                        { where: { id: loyaltyPoints.id }, transaction: t }
                    );
                    await LoyaltyTransaction.create({
                        user_id: order.user_id,
                        order_id: order.id,
                        points: pointsToRefund,
                        type: 'earned',
                        description: `Refunded ${pointsToRefund} points from cancelled order`
                    }, { transaction: t });
                }
            }
        } else {
            await order.update({
                status: request.previous_status || order.status
            }, { transaction: t });
        }
        
        await t.commit();
        
        res.json({
            message: `Cancellation ${action}d successfully`,
            request
        });
    } catch (error) {
        await t.rollback();
        console.error('Error processing cancellation:', error);
        res.status(500).json({ message: error.message || 'Failed to process cancellation' });
    }
};