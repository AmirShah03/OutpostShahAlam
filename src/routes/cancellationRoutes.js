const express = require('express');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const { 
  requestCancellation, 
  getCancellationRequests, 
  processCancellation 
} = require('../controllers/cancellationController');

// UCD800 - Request Order Cancellation
router.post('/', authenticate, requestCancellation);

// Staff routes
router.get('/requests', authenticate, requireRole('staff', 'manager'), getCancellationRequests);
router.put('/:requestId/process', authenticate, requireRole('staff', 'manager'), processCancellation);

module.exports = router;