const express = require('express');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { getShipmentInfo, updateShipment } = require('../controllers/shipmentController');

// UCD9000 - View Shipment Information
router.get('/order/:orderId', authenticate, getShipmentInfo);

// Staff only: Update shipment
router.put('/order/:orderId', authenticate, requireRole('staff', 'manager'), updateShipment);

module.exports = router;