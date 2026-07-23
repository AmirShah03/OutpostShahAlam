const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { 
  getPoints, 
  getTransactions, 
  getAvailablePointsForOrder 
} = require('../controllers/loyaltyController');

// UCD500 - Manage Loyalty Points
router.get('/', authenticate, getPoints);
router.get('/transactions', authenticate, getTransactions);
router.get('/order/:orderId/available', authenticate, getAvailablePointsForOrder);

module.exports = router;