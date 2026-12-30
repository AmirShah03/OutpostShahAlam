const express = require('express');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { authenticateBank, makePayment, verifyPayment } = require('../controllers/paymentController');

// FPX bank credential check (E1)
router.post('/authenticate-bank', authenticate, authenticateBank);

// UCD600 - Make Payment
router.post('/', authenticate, makePayment);

// Staff only: Verify payment
router.put('/:orderId/verify', authenticate, requireRole('staff', 'manager'), verifyPayment);

module.exports = router;