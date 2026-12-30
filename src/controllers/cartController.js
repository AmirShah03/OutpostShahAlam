const { sequelize } = require('../config/database');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Product = require('../models/Product');
const ProductSize = require('../models/ProductSize');

const MAX_CART_QUANTITY = 100;

const toInt = (value) => {
    const number = parseInt(value, 10);
    return isNaN(number) || number < 0 ? 0 : number;
};

// Stock check must follow the selected size (not just the product total)
const availableStockFor = (product, size) => {
    const sizes = (product && product.sizes) || [];
    if (size) {
        const row = sizes.find(s => s.size === size);
        return row ? toInt(row.stock_quantity) : 0;
    }
    if (sizes.length > 0) {
        return sizes.reduce((sum, s) => sum + toInt(s.stock_quantity), 0);
    }
    return product ? toInt(product.stock_quantity) : 0;
};

// Get cart with items
exports.getCart = async (req, res, next) => {
    try {
        const userId = req.user.id;
        
        const cart = await Cart.findOne({
            where: { userId },
            include: [
                {
                    model: CartItem,
                    as: 'items',
                    include: [
                        {
                            model: Product,
                            as: 'product',
                            attributes: ['id', 'name', 'price', 'image_url', 'stock_quantity'],
                            include: [{ model: ProductSize, as: 'sizes', attributes: ['size', 'stock_quantity'] }]
                        }
                    ]
                }
            ]
        });
        
        if (!cart) {
            const newCart = await Cart.create({ userId });
            return res.json({ cart: newCart, items: [], total: 0 });
        }
        
        const items = cart.items || [];
        const total = items.reduce((sum, item) => {
            const price = (item.product && item.product.price) ? parseFloat(item.product.price) : 0;
            return sum + (item.quantity * price);
        }, 0);
        
        const itemsWithSize = items.map(item => {
            const json = item.toJSON ? item.toJSON() : item;
            const product = json.product || {};
            return {
                ...json,
                // Frontends read product_id, Sequelize exposes productId
                product_id: json.productId || json.product_id,
                size: item.size || null,
                available_stock: availableStockFor(product, item.size)
            };
        });
        
        res.json({ cart, items: itemsWithSize, total, cartLimit: MAX_CART_QUANTITY });
    } catch (error) {
        console.error('Error in getCart:', error);
        next(error);
    }
};

// UCD1200 - Add item to cart
exports.addToCart = async (req, res, next) => {
  const t = await sequelize.transaction();
  
  try {
    const { productId, quantity = 1, size } = req.body;
    const userId = req.user.id;
    const qty = parseInt(quantity, 10);

    if (!Number.isInteger(qty) || qty < 1) {
      await t.rollback();
      return res.status(400).json({ message: 'Quantity must be at least 1' });
    }
    if (qty > MAX_CART_QUANTITY) {
      await t.rollback();
      return res.status(400).json({ message: `Maximum ${MAX_CART_QUANTITY} items allowed in cart` });
    }
    
    // Include sizes so the check is done against the selected size stock
    const product = await Product.findByPk(productId, {
      include: [{ model: ProductSize, as: 'sizes' }],
      transaction: t
    });
    if (!product || !product.is_active) {
      await t.rollback();
      return res.status(404).json({ message: 'Product not found' });
    }
    
    const availableStock = availableStockFor(product, size);
    if (availableStock < qty) {
      await t.rollback();
      return res.status(400).json({ message: `Only ${availableStock} available${size ? ` for size ${size}` : ''}` });
    }
    
    // Get or create cart
    let cart = await Cart.findOne({ where: { userId }, transaction: t });
    if (!cart) {
      cart = await Cart.create({ userId }, { transaction: t });
    }
    
    // Check if item already in cart (same product AND same size)
    const whereClause = { cartId: cart.id, productId };
    if (size) whereClause.size = size;
    
    let cartItem = await CartItem.findOne({
      where: whereClause,
      transaction: t
    });
    
    const newQuantity = (cartItem ? toInt(cartItem.quantity) : 0) + qty;

    // Cannot exceed the stock for this size, including what is already in the cart
    if (newQuantity > availableStock) {
      await t.rollback();
      return res.status(400).json({ message: `Only ${availableStock} available${size ? ` for size ${size}` : ''}` });
    }
    
    // Whole cart cannot exceed 100 items
    const totalItems = await CartItem.sum('quantity', { 
      where: { cartId: cart.id },
      transaction: t
    }) || 0;
    
    if (toInt(totalItems) + qty > MAX_CART_QUANTITY) {
      await t.rollback();
      return res.status(400).json({ message: `Maximum ${MAX_CART_QUANTITY} items allowed in cart` });
    }
    
    if (cartItem) {
      await cartItem.update({ quantity: newQuantity }, { transaction: t });
    } else {
      cartItem = await CartItem.create({
        cartId: cart.id,
        productId,
        quantity: qty,
        size: size || null
      }, { transaction: t });
    }
    
    await t.commit();
    
    res.json({
      message: 'Item added to cart',
      item: cartItem,
      quantity: newQuantity,
      available_stock: availableStock
    });
  } catch (error) {
    if (!t.finished) await t.rollback();
    if (error.name === 'SequelizeValidationError' || error.name === 'SequelizeForeignKeyConstraintError') {
      const messages = error.errors ? error.errors.map(e => e.message).join(', ') : (error.message || 'Data validation failed');
      return res.status(400).json({ message: 'Validation error: ' + messages });
    }
    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({ message: 'Item already in cart' });
    }
    next(error);
  }
};

// Update cart item quantity
exports.updateCartItem = async (req, res, next) => {
  const t = await sequelize.transaction();

  try {
    const { itemId } = req.params;
    const qty = parseInt(req.body.quantity, 10);
    const userId = req.user.id;

    if (!Number.isInteger(qty) || qty < 1) {
      await t.rollback();
      return res.status(400).json({ message: 'Quantity must be at least 1' });
    }
    if (qty > MAX_CART_QUANTITY) {
      await t.rollback();
      return res.status(400).json({ message: `Maximum ${MAX_CART_QUANTITY} items allowed in cart` });
    }
    
    const cartItem = await CartItem.findByPk(itemId, {
      include: [
        {
          model: Cart,
          as: 'cart',
          where: { userId }
        },
        {
          model: Product,
          as: 'product',
          include: [{ model: ProductSize, as: 'sizes', attributes: ['size', 'stock_quantity'] }]
        }
      ],
      transaction: t
    });
    
    if (!cartItem) {
      await t.rollback();
      return res.status(404).json({ message: 'Item not found in cart' });
    }
    if (!cartItem.product || !cartItem.product.is_active) {
      await t.rollback();
      return res.status(404).json({ message: 'Product not found' });
    }

    const availableStock = availableStockFor(cartItem.product, cartItem.size);
    if (qty > availableStock) {
      await t.rollback();
      return res.status(400).json({ message: `Only ${availableStock} available${cartItem.size ? ` for size ${cartItem.size}` : ''}` });
    }

    const totalItems = await CartItem.sum('quantity', {
      where: { cartId: cartItem.cartId },
      transaction: t
    }) || 0;
    const newTotal = toInt(totalItems) - toInt(cartItem.quantity) + qty;
    if (newTotal > MAX_CART_QUANTITY) {
      await t.rollback();
      return res.status(400).json({ message: `Maximum ${MAX_CART_QUANTITY} items allowed in cart` });
    }
    
    await cartItem.update({ quantity: qty }, { transaction: t });
    await t.commit();

    res.json({ message: 'Cart updated successfully', item: cartItem, available_stock: availableStock });
  } catch (error) {
    if (!t.finished) await t.rollback();
    next(error);
  }
};

// Remove item from cart
exports.removeFromCart = async (req, res, next) => {
  try {
    const { itemId } = req.params;
    const userId = req.user.id;
    
    const cartItem = await CartItem.findByPk(itemId, {
      include: [
        {
          model: Cart,
          as: 'cart',
          where: { userId }
        }
      ]
    });
    
    if (!cartItem) {
      return res.status(404).json({ message: 'Item not found in cart' });
    }
    
    await cartItem.destroy();
    res.json({ message: 'Item removed from cart' });
  } catch (error) {
    next(error);
  }
};

// Clear cart
exports.clearCart = async (req, res, next) => {
  try {
    const userId = req.user.id;
    
    const cart = await Cart.findOne({ where: { userId } });
    if (!cart) {
      return res.status(404).json({ message: 'Cart not found' });
    }
    
    await CartItem.destroy({ where: { cartId: cart.id } });
    res.json({ message: 'Cart cleared successfully' });
  } catch (error) {
    next(error);
  }
};