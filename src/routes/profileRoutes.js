const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { getProfile, updateProfile, deleteAccount } = require('../controllers/profileController');

// UCD700 - Manage Customer Profile
router.get('/', authenticate, getProfile);
router.put('/', authenticate, updateProfile);
router.delete('/', authenticate, deleteAccount);

module.exports = router;
