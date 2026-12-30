const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const { Order, OrderItem, Product, ProductSize, Cart, CartItem, User, LoyaltyPoint, LoyaltyTransaction, Shipment, CancellationRequest } = require('../models');
const stockService = require('../services/stockService');
const loyaltyService = require('../services/loyaltyService');

// ===== PLACE ORDER =====
exports.placeOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    
    try {
        const { 
            phone_number, 
            payment_method,
            use_loyalty_points = 0,
            cart_item_ids,
            notes 
        } = req.body;
        
        const userId = req.user.id;
        
        const cart = await Cart.findOne({
            where: { user_id: userId },
            include: [
                {
                    model: CartItem,
                    as: 'items',
                    include: [
                        {
                            model: Product,
                            as: 'product'
                        }
                    ]
                }
            ]
        });
        
        if (!cart || !cart.items || cart.items.length === 0) {
            await t.rollback();
            return res.status(400).json({ message: 'Cart is empty' });
        }

        // Delivery address must be saved in the customer's profile first.
        const customer = await User.findByPk(userId, { transaction: t });
        if (!customer || !customer.address || !String(customer.address).trim()) {
            await t.rollback();
            return res.status(400).json({
                message: 'Please add your delivery address in your profile before placing an order'
            });
        }
        
        // Filter to selected items if cart_item_ids provided
        let itemsToCheckout = cart.items;
        if (cart_item_ids && Array.isArray(cart_item_ids) && cart_item_ids.length > 0) {
            itemsToCheckout = cart.items.filter(item => cart_item_ids.includes(item.id));
            if (itemsToCheckout.length === 0) {
                await t.rollback();
                return res.status(400).json({ message: 'No valid items selected' });
            }
        }
        
        let subtotal = 0;
        const orderItems = [];
        
        for (const item of itemsToCheckout) {
            const product = item.product;
            
            // Check stock for the selected size (fallback to product stock if no size)
            let availableStock = parseInt(product.stock_quantity, 10) || 0;
            if (item.size) {
                const sizeRow = await ProductSize.findOne({
                    where: { product_id: product.id, size: item.size },
                    transaction: t
                });
                availableStock = sizeRow ? (parseInt(sizeRow.stock_quantity, 10) || 0) : 0;
            }

            if (availableStock < item.quantity) {
                await t.rollback();
                return res.status(400).json({ 
                    message: `Insufficient stock for ${product.name}${item.size ? ` (size ${item.size})` : ''}`
                });
            }
            
            const itemSubtotal = product.price * item.quantity;
            subtotal += itemSubtotal;
            
            orderItems.push({
                product_id: product.id,
                product_name: product.name,
                product_price: product.price,
                quantity: item.quantity,
                size: item.size || null,
                subtotal: itemSubtotal,
                image_url: product.image_url || null
            });
        }
        
        // Customer paid -> temporarily deduct stock and hold it as reserved
        await stockService.reserveStock(orderItems, t);

        const tax = subtotal * 0.06;
        const deliveryCharge = 10;
        const rawTotal = subtotal + tax + deliveryCharge;

        let loyaltyDiscount = 0;
        let pointsUsed = 0;
        const [loyaltyPoints] = await LoyaltyPoint.findOrCreate({
            where: { user_id: userId },
            defaults: { balance: 0, total_earned: 0, total_used: 0 },
            transaction: t
        });

        if (use_loyalty_points > 0 && loyaltyPoints) {
            if (loyaltyPoints.balance < use_loyalty_points) {
                await t.rollback();
                return res.status(400).json({ message: 'Insufficient loyalty points' });
            }

            // Up to 20% of the final checkout price (1 point = RM0.10), capped at subtotal
            const maxDiscount = Math.min(rawTotal * 0.20, subtotal);
            const maxPoints = Math.floor(maxDiscount / 0.10);
            const pointsToUse = Math.min(parseInt(use_loyalty_points, 10) || 0, maxPoints);

            if (pointsToUse <= 0) {
                await t.rollback();
                return res.status(400).json({ message: 'Loyalty points discount cannot be applied - minimum purchase requirements not met' });
            }

            pointsUsed = pointsToUse;
            loyaltyDiscount = pointsToUse * 0.10;
        }

        const totalAmount = rawTotal - loyaltyDiscount;
        
        const order = await Order.create({
            user_id: userId,
            total_amount: totalAmount,
            subtotal: subtotal,
            tax: tax,
            delivery_charge: deliveryCharge,
            loyalty_discount: loyaltyDiscount,
            payment_method: payment_method,
            shipping_address: customer.address,
            phone_number: phone_number,
            notes: notes,
            status: 'pending_verification',
            payment_status: 'pending',
            stock_reserved: true
        }, { transaction: t });
        
        for (const item of orderItems) {
            await OrderItem.create({
                ...item,
                order_id: order.id
            }, { transaction: t });
        }
        
        const checkedOutItemIds = itemsToCheckout.map(i => i.id);
        await CartItem.destroy({
            where: { id: checkedOutItemIds },
            transaction: t
        });
        
        if (pointsUsed > 0) {
            await LoyaltyPoint.update(
                {
                    balance: loyaltyPoints.balance - pointsUsed,
                    total_used: loyaltyPoints.total_used + pointsUsed
                },
                { where: { id: loyaltyPoints.id }, transaction: t }
            );

            await LoyaltyTransaction.create({
                user_id: userId,
                order_id: order.id,
                points: -pointsUsed,
                type: 'used',
                description: `Used ${pointsUsed} points for order ${order.order_number}`
            }, { transaction: t });
        }
        
        await Shipment.create({
            order_id: order.id,
            status: 'pending',
            tracking_number: null,
            carrier: null
        }, { transaction: t });
        
        await t.commit();
        
        res.status(201).json({
            message: 'Order placed successfully',
            order: order,
            order_number: order.order_number,
            total_amount: totalAmount,
            loyalty_discount: loyaltyDiscount
        });
    } catch (error) {
        await t.rollback();
        console.error('Error in placeOrder:', error);
        next(error);
    }
};

// ===== GET ORDERS =====
exports.getOrders = async (req, res, next) => {
    try {
        const { status, orderId, order_id, orderNumber, date, dateStart, dateEnd, page = 1, limit = 20 } = req.query;
        const userId = req.user.id;
        const isStaff = ['staff', 'manager'].includes(req.user.role);

        const filters = [];
        if (!isStaff) {
            filters.push({ user_id: userId });
        }
        if (status) {
            filters.push({ status });
        }

        // Match either the internal UUID or the human-readable order number
        const idQuery = orderId || order_id || orderNumber;
        if (idQuery) {
            const value = String(idQuery).trim();
            // Only compare against the UUID column when the input is a real UUID;
            // otherwise Postgres rejects the query before the order-number match runs.
            const idMatches = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
                ? [{ id: value }]
                : [];
            filters.push({
                [Op.or]: [
                    ...idMatches,
                    { order_number: { [Op.iLike]: `%${value}%` } }
                ]
            });
        }

        // Filter by calendar day. The browser sends explicit local-day boundaries
        // so the filter matches the date shown in the UI, regardless of server TZ.
        if (dateStart && dateEnd) {
            const start = new Date(dateStart);
            const end = new Date(dateEnd);
            if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
                filters.push({ created_at: { [Op.between]: [start, end] } });
            }
        } else if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
            filters.push({
                created_at: {
                    [Op.between]: [
                        new Date(`${date}T00:00:00.000Z`),
                        new Date(`${date}T23:59:59.999Z`)
                    ]
                }
            });
        }

        const where = filters.length ? { [Op.and]: filters } : {};
        
        const offset = (parseInt(page) - 1) * parseInt(limit);
        
        const { count, rows } = await Order.findAndCountAll({
            where,
            include: [
                {
                    model: OrderItem,
                    as: 'items',
                    include: [{
                        model: Product,
                        as: 'product',
                        attributes: ['image_url']
                    }]
                },
                {
                    model: Shipment,
                    as: 'shipment'
                },
                {
                    model: CancellationRequest,
                    as: 'cancellationRequest'
                }
            ],
            order: [['created_at', 'DESC']],
            limit: parseInt(limit),
            offset: parseInt(offset)
        });

        // Attach user info to each order
        const userIds = [...new Set(rows.map(o => o.user_id))];
        const users = await User.findAll({
            where: { id: userIds },
            attributes: ['id', 'full_name', 'email']
        });
        const userMap = {};
        users.forEach(u => { userMap[u.id] = u; });

        // A customer can request cancellation more than once (after a rejection),
        // so surface the live pending request separately from the historical one.
        const pendingRequests = await CancellationRequest.findAll({
            where: {
                order_id: { [Op.in]: rows.map(o => o.id) },
                status: 'pending'
            }
        });
        const pendingRequestMap = {};
        pendingRequests.forEach(r => { pendingRequestMap[r.order_id] = r; });

        const ordersWithUser = rows.map(order => {
            const data = order.toJSON();
            data.user = userMap[order.user_id] || null;
            data.pendingCancellationRequest = pendingRequestMap[order.id] || null;
            return data;
        });
        
        res.json({
            orders: ordersWithUser,
            pagination: {
                total: count,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages: Math.ceil(count / parseInt(limit))
            }
        });
    } catch (error) {
        console.error('Error in getOrders:', error);
        res.json({
            orders: [],
            pagination: {
                total: 0,
                page: 1,
                limit: 20,
                totalPages: 0
            }
        });
    }
};

// ===== GET ORDER =====
exports.getOrder = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const isStaff = ['staff', 'manager'].includes(req.user.role);
        
        const where = { id };
        if (!isStaff) {
            where.user_id = userId;
        }
        
        const order = await Order.findOne({
            where,
            include: [
                {
                    model: User,
                    as: 'user',
                    attributes: ['id', 'full_name', 'email', 'phone_number']
                },
                {
                    model: OrderItem,
                    as: 'items'
                },
                {
                    model: Shipment,
                    as: 'shipment'
                }
            ]
        });
        
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        
        res.json(order);
    } catch (error) {
        console.error('Error in getOrder:', error);
        next(error);
    }
};

// ===== UPDATE ORDER STATUS =====
exports.updateOrderStatus = async (req, res, next) => {
    const t = await sequelize.transaction();
    
    try {
        const { id } = req.params;
        const { status, tracking_number, carrier } = req.body;
        
        const order = await Order.findByPk(id);
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        
        const prevStatus = order.status;
        await order.update({ status }, { transaction: t });
        
        // Stock was already reserved at payment. Approving only clears the reservation.
        const isForwardStatus = ['processing', 'packed', 'out_for_delivery', 'delivered'].includes(status);
        const wasUnprocessed = ['pending', 'pending_verification'].includes(prevStatus);
        if (isForwardStatus && wasUnprocessed && order.stock_reserved) {
            const existingItems = await OrderItem.findAll({ where: { order_id: id }, transaction: t });
            await stockService.finalizeReservedStock(existingItems, t);
            await order.update({
                stock_reserved: false,
                payment_status: order.payment_status === 'pending' ? 'verified' : order.payment_status
            }, { transaction: t });
        }
        
        // Earn 1 point per RM10 on approval, only when no loyalty discount was claimed
        if (isForwardStatus) {
            await loyaltyService.awardOrderPoints(order, t);
        }

        if (status === 'packed' || status === 'out_for_delivery' || status === 'delivered') {
            const shipment = await Shipment.findOne({ where: { order_id: id }, transaction: t });
            if (shipment) {
                const carriers = ['J&T Express', 'DHL eCommerce', 'PosLaju', 'GDEX', 'Ninja Van', 'Shopee Xpress', 'City-Link', 'ABX Express'];
                const prefixes = ['MY', 'SG', 'TH', 'ID', 'PH', 'VN'];
                const autoTracking = `${prefixes[Math.floor(Math.random() * prefixes.length)]}${String(Math.floor(Math.random() * 1000000000)).padStart(9, '0')}MY`;

                const newEstDelivery = status === 'out_for_delivery' || (!shipment.estimated_delivery && status === 'packed') ? 
                    new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) : shipment.estimated_delivery;
                const hours = Math.floor(Math.random() * 11) + 8;
                const minutes = Math.random() < 0.5 ? '00' : '30';
                const period = hours >= 12 ? 'PM' : 'AM';
                const displayHour = hours > 12 ? hours - 12 : hours;
                const deliveryTime = `${displayHour}:${minutes} ${period}`;
                await shipment.update({
                    status: status,
                    tracking_number: tracking_number || shipment.tracking_number || autoTracking,
                    carrier: carrier || shipment.carrier || carriers[Math.floor(Math.random() * carriers.length)],
                    estimated_delivery: newEstDelivery,
                    expected_delivery_time: !shipment.expected_delivery_time ? deliveryTime : shipment.expected_delivery_time,
                    actual_delivery: status === 'delivered' ? new Date() : null
                }, { transaction: t });
            }
        }
        
        if (status === 'cancelled' && prevStatus !== 'cancelled') {
            const orderItems = await OrderItem.findAll({ 
                where: { order_id: id },
                transaction: t
            });

            if (order.stock_reserved) {
                await stockService.releaseReservedStock(orderItems, t);
            } else {
                await stockService.restoreFinalizedStock(orderItems, t);
            }
            await order.update({ stock_reserved: false }, { transaction: t });
            await loyaltyService.revokeOrderPoints(order, t);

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
        }
        
        await t.commit();
        
        res.json({
            message: 'Order status updated successfully',
            order
        });
    } catch (error) {
        await t.rollback();
        console.error('Error in updateOrderStatus:', error);
        next(error);
    }
};

// ===== DELETE ORDER =====
exports.deleteOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    
    try {
        const { id } = req.params;
        
        const order = await Order.findByPk(id);
        if (!order) {
            await t.rollback();
            return res.status(404).json({ message: 'Order not found' });
        }
        
        const orderItems = await OrderItem.findAll({ 
            where: { order_id: id },
            transaction: t
        });
        
        if (order.stock_reserved) {
            await stockService.releaseReservedStock(orderItems, t);
        } else if (order.status !== 'cancelled') {
            await stockService.restoreFinalizedStock(orderItems, t);
        }

        // Put back points spent on this order and reverse any points it earned
        if (parseFloat(order.loyalty_discount) > 0) {
            const pointsToRefund = Math.round(parseFloat(order.loyalty_discount) / 0.10);
            const loyaltyPoints = await LoyaltyPoint.findOne({
                where: { user_id: order.user_id },
                transaction: t
            });
            if (loyaltyPoints) {
                await LoyaltyPoint.update({
                    balance: loyaltyPoints.balance + pointsToRefund,
                    total_used: Math.max(0, loyaltyPoints.total_used - pointsToRefund)
                }, { where: { id: loyaltyPoints.id }, transaction: t });
                await LoyaltyTransaction.create({
                    user_id: order.user_id,
                    order_id: order.id,
                    points: pointsToRefund,
                    type: 'earned',
                    description: `Refunded ${pointsToRefund} points from deleted order`
                }, { transaction: t });
            }
        }
        await loyaltyService.revokeOrderPoints(order, t);

        await order.destroy({ transaction: t });
        
        await t.commit();
        
        res.json({ message: 'Order deleted successfully' });
    } catch (error) {
        await t.rollback();
        console.error('Error in deleteOrder:', error);
        next(error);
    }
};