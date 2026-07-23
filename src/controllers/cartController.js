const { sequelize } = require('../config/database');
const Cart = require('../models/Cart');
const CartItem = require('../models/CartItem');
const Product = require('../models/Product');
const ProductSize = require('../models/ProductSize');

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
                            attributes: ['id', 'name', 'price', 'image_url', 'stock_quantity']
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
            return { ...json, size: item.size };
        });
        
        res.json({ cart, items: itemsWithSize, total });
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
    
    // Validate product exists and has stock (include sizes for accurate stock check)
    const product = await Product.findByPk(productId, {
      include: [{ model: ProductSize, as: 'sizes' }]
    });
    if (!product || !product.is_active) {
      await t.rollback();
      return res.status(404).json({ message: 'Product not found' });
    }
    
    // Calculate actual stock from sizes if available
    let actualStock = parseInt(product.stock_quantity, 10) || 0;
    if (product.sizes && product.sizes.length > 0) {
      actualStock = product.sizes.reduce((sum, s) => sum + (parseInt(s.stock_quantity, 10) || 0), 0);
    }
    
    if (actualStock < quantity) {
      await t.rollback();
      return res.status(400).json({ message: 'Insufficient stock' });
    }
    
    // Get or create cart
    let cart = await Cart.findOne({ where: { userId } });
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
    
    const newQuantity = cartItem ? cartItem.quantity + quantity : quantity;
    
    // Check if total cart items exceed 100
    const totalItems = await CartItem.sum('quantity', { 
      where: { cartId: cart.id },
      transaction: t
    }) || 0;
    
    if ((totalItems || 0) + quantity > 100) {
      await t.rollback();
      return res.status(400).json({ message: 'Maximum limit reached (100 items)' });
    }
    
    if (cartItem) {
      await cartItem.update({ quantity: newQuantity }, { transaction: t });
    } else {
      cartItem = await CartItem.create({
        cartId: cart.id,
        productId,
        quantity,
        size: size || null
      }, { transaction: t });
    }
    
    await t.commit();
    
    res.json({
      message: 'Item added to cart',
      item: cartItem,
      quantity: newQuantity
    });
  } catch (error) {
    await t.rollback();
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
  try {
    const { itemId } = req.params;
    const { quantity } = req.body;
    const userId = req.user.id;
    
    if (quantity < 1) {
      return res.status(400).json({ message: 'Quantity must be at least 1' });
    }
    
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
    
    await cartItem.update({ quantity });
    res.json({ message: 'Cart updated successfully', item: cartItem });
  } catch (error) {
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