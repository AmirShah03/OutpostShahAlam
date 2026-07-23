const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const { Order, OrderItem, Product, ProductSize, Cart, CartItem, User, LoyaltyPoint, LoyaltyTransaction, Shipment, CancellationRequest } = require('../models');

// ===== PLACE ORDER =====
exports.placeOrder = async (req, res, next) => {
    const t = await sequelize.transaction();
    
    try {
        const { 
            shipping_address, 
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
            
            if (product.stock_quantity < item.quantity) {
                await t.rollback();
                return res.status(400).json({ 
                    message: `Insufficient stock for ${product.name}` 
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
        
        let loyaltyDiscount = 0;
        const loyaltyPoints = await LoyaltyPoint.findOne({ 
            where: { user_id: userId },
            transaction: t
        });
        
        if (use_loyalty_points > 0 && loyaltyPoints) {
            if (loyaltyPoints.balance < use_loyalty_points) {
                await t.rollback();
                return res.status(400).json({ message: 'Insufficient loyalty points' });
            }
            
            // Max 20% of total (subtotal + tax + delivery) can be claimed
            const maxDiscount = (subtotal + (subtotal * 0.06) + 10) * 0.20;
            const maxPoints = Math.floor(maxDiscount / 0.10);
            const pointsToUse = Math.min(use_loyalty_points, maxPoints);
            
            if (pointsToUse <= 0) {
                await t.rollback();
                return res.status(400).json({ message: 'Loyalty points discount cannot be applied - minimum purchase requirements not met' });
            }
            
            loyaltyDiscount = pointsToUse * 0.10;
            if (loyaltyDiscount > subtotal) {
                loyaltyDiscount = subtotal;
            }
        }
        
        const tax = subtotal * 0.06;
        const deliveryCharge = 10;
        const totalAmount = subtotal + tax + deliveryCharge - loyaltyDiscount;
        
        const order = await Order.create({
            user_id: userId,
            total_amount: totalAmount,
            subtotal: subtotal,
            tax: tax,
            delivery_charge: deliveryCharge,
            loyalty_discount: loyaltyDiscount,
            payment_method: payment_method,
            shipping_address: shipping_address,
            phone_number: phone_number,
            notes: notes,
            status: 'pending_verification',
            payment_status: 'pending'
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
        
        if (loyaltyDiscount > 0) {
            const pointsUsed = Math.round(loyaltyDiscount / 0.10);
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
        const { status, page = 1, limit = 20 } = req.query;
        const userId = req.user.id;
        const isStaff = ['staff', 'manager'].includes(req.user.role);
        
        const where = {};
        if (!isStaff) {
            where.user_id = userId;
        }
        if (status) {
            where.status = status;
        }
        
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

        const ordersWithUser = rows.map(order => {
            const data = order.toJSON();
            data.user = userMap[order.user_id] || null;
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
        
        // Deduct stock when order moves from pending_verification/pending to processing or beyond
        const isForwardStatus = ['processing', 'packed', 'out_for_delivery', 'delivered'].includes(status);
        const wasUnprocessed = ['pending', 'pending_verification'].includes(prevStatus);
        if (isForwardStatus && wasUnprocessed) {
            const existingItems = await OrderItem.findAll({ where: { order_id: id }, transaction: t });
            for (const item of existingItems) {
                if (item.size) {
                    const sizeRow = await ProductSize.findOne({
                        where: { product_id: item.product_id, size: item.size },
                        transaction: t
                    });
                    if (sizeRow) {
                        const deductQty = Math.min(item.quantity, sizeRow.stock_quantity);
                        await ProductSize.update(
                            { stock_quantity: sizeRow.stock_quantity - deductQty },
                            { where: { id: sizeRow.id }, transaction: t }
                        );
                    }
                } else {
                    const product = await Product.findByPk(item.product_id, { transaction: t });
                    if (product) {
                        const deductQty = Math.min(item.quantity, product.stock_quantity);
                        await Product.update(
                            { stock_quantity: product.stock_quantity - deductQty },
                            { where: { id: item.product_id }, transaction: t }
                        );
                    }
                }
            }
        }
        
        // Award loyalty points when order is out for delivery
        if (status === 'out_for_delivery' && prevStatus !== 'cancelled') {
            const usedLoyalty = parseFloat(order.loyalty_discount) > 0;
            if (!usedLoyalty) {
                const pointsEarned = Math.floor(order.total_amount / 10);
                const loyaltyPoints = await LoyaltyPoint.findOne({
                    where: { user_id: order.user_id },
                    transaction: t
                });
                if (loyaltyPoints && pointsEarned > 0) {
                    await LoyaltyPoint.update(
                        {
                            balance: loyaltyPoints.balance + pointsEarned,
                            total_earned: loyaltyPoints.total_earned + pointsEarned
                        },
                        { where: { id: loyaltyPoints.id }, transaction: t }
                    );
                    await LoyaltyTransaction.create({
                        user_id: order.user_id,
                        order_id: order.id,
                        points: pointsEarned,
                        type: 'earned',
                        description: `Earned ${pointsEarned} points from order ${order.order_number}`
                    }, { transaction: t });
                }
            }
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
        
        if (status === 'cancelled') {
            const orderItems = await OrderItem.findAll({ 
                where: { order_id: id },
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
        
        for (const item of orderItems) {
            await Product.increment(
                'stock_quantity',
                { by: item.quantity, where: { id: item.product_id }, transaction: t }
            );
        }
        
        await order.destroy({ transaction: t });
        
        await t.commit();
        
        res.json({ message: 'Order deleted successfully' });
    } catch (error) {
        await t.rollback();
        console.error('Error in deleteOrder:', error);
        next(error);
    }
};