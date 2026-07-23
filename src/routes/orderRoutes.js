const express = require('express');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { 
    placeOrder, 
    getOrders, 
    getOrder, 
    updateOrderStatus, 
    deleteOrder 
} = require('../controllers/orderController');

// Customer routes
router.post('/', authenticate, placeOrder);
router.get('/', authenticate, getOrders);
router.get('/:id', authenticate, getOrder);

// Staff routes
router.put('/:id/status', authenticate, requireRole('staff', 'manager'), updateOrderStatus);
router.delete('/:id', authenticate, requireRole('staff', 'manager'), deleteOrder);

module.exports = router;