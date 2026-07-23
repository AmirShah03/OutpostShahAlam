const express = require('express');
const router = express.Router();
const { authenticate, requireRole } = require('../middleware/auth');
const {
    browseItems, getItem, createProduct, updateProduct, deleteProduct
} = require('../controllers/productController');

router.get('/', browseItems);
router.get('/:id', getItem);
router.post('/', authenticate, requireRole('staff', 'manager'), createProduct);
router.put('/:id', authenticate, requireRole('staff', 'manager'), updateProduct);
router.delete('/:id', authenticate, requireRole('staff', 'manager'), deleteProduct);

module.exports = router;