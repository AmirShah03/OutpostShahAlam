const { Op } = require('sequelize');
const { Product, ProductSize } = require('../models');

exports.browseItems = async (req, res) => {
    try {
        const { category, search, page = 1, limit = 20, sortBy, order } = req.query;
        const where = { is_active: true };
        if (category) where.category = category;
        if (search) {
            where[Op.or] = [
                { name: { [Op.iLike]: `%${search}%` } },
                { description: { [Op.iLike]: `%${search}%` } }
            ];
        }
        const offset = (parseInt(page) - 1) * parseInt(limit);

        let orderClause = [['created_at', 'DESC']];
        const validSorts = { 'name': 'name', 'price': 'price', 'created_at': 'created_at' };
        const validOrders = { 'asc': 'ASC', 'desc': 'DESC' };
        if (sortBy && validSorts[sortBy] && order && validOrders[order]) {
            orderClause = [[validSorts[sortBy], validOrders[order]]];
        }

        const { count, rows } = await Product.findAndCountAll({
            where,
            include: [{ model: ProductSize, as: 'sizes' }],
            order: orderClause,
            limit: parseInt(limit),
            offset
        });

        const items = rows.map(row => {
            const item = row.toJSON();
            if (item.sizes && item.sizes.length > 0) {
                const sizesStock = item.sizes.reduce((sum, s) => sum + (parseInt(s.stock_quantity, 10) || 0), 0);
                item.stock_quantity = sizesStock;
            }
            return item;
        });

        res.json({ items, pagination: { total: count, page: parseInt(page), limit: parseInt(limit), totalPages: Math.ceil(count / parseInt(limit)) } });
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
};

exports.getItem = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await Product.findByPk(id, {
            include: [{ model: ProductSize, as: 'sizes' }]
        });
        if (!product || !product.is_active) {
            return res.status(404).json({ message: 'Product not found' });
        }
        const item = product.toJSON();
        if (item.sizes && item.sizes.length > 0) {
            const sizesStock = item.sizes.reduce((sum, s) => sum + (parseInt(s.stock_quantity, 10) || 0), 0);
            item.stock_quantity = sizesStock;
        }
        res.json(item);
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
};

exports.createProduct = async (req, res) => {
    try {
        const { name, description, price, category, color, image_url, sizes = [], stock_quantity, stock } = req.body;

        if (!name) return res.status(400).json({ message: 'Product name is required' });
        if (!price || price <= 0) return res.status(400).json({ message: 'Valid price is required' });

        let processedSizes = Array.isArray(sizes) ? [...sizes] : [];
        const directStock = parseInt(stock_quantity !== undefined ? stock_quantity : stock, 10);

        // If no sizes array provided but direct stock was provided, create a default size
        if (processedSizes.length === 0 && !isNaN(directStock) && directStock > 0) {
            processedSizes.push({ size: 'One Size', stock: directStock, priceAdj: 0 });
        }

        if (processedSizes.length === 0) {
            return res.status(400).json({ message: 'At least one size or valid stock quantity is required' });
        }

        const totalStock = processedSizes.reduce((sum, size) => {
            const stockVal = parseInt(size.stock !== undefined ? size.stock : (size.stock_quantity !== undefined ? size.stock_quantity : size.stockQuantity), 10) || 0;
            return sum + stockVal;
        }, 0);

        // Create product
        const product = await Product.create({
            name, description: description || null, price,
            category: category || null, color: color || null,
            image_url: image_url || null, is_active: true,
            stock_quantity: totalStock
        });

        // Create sizes
        for (const s of processedSizes) {
            const sStock = parseInt(s.stock !== undefined ? s.stock : (s.stock_quantity !== undefined ? s.stock_quantity : s.stockQuantity), 10) || 0;
            await ProductSize.create({
                product_id: product.id,
                size: s.size || 'One Size',
                stock_quantity: sStock,
                price_adjustment: parseFloat(s.priceAdj !== undefined ? s.priceAdj : (s.price_adjustment !== undefined ? s.price_adjustment : s.priceAdjustment)) || 0
            });
        }

        // Get product with sizes
        const productWithSizes = await Product.findByPk(product.id, {
            include: [{ model: ProductSize, as: 'sizes' }]
        });

        const resData = productWithSizes.toJSON();
        resData.stock_quantity = totalStock;

        res.status(201).json({ message: 'Product created successfully', product: resData });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
};

exports.updateProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, price, category, color, image_url, is_active, stock_quantity, stock, sizes } = req.body;

        const product = await Product.findByPk(id, {
            include: [{ model: ProductSize, as: 'sizes' }]
        });
        if (!product) return res.status(404).json({ message: 'Product not found' });

        let totalStock = product.stock_quantity;

        if (Array.isArray(sizes) && sizes.length > 0) {
            totalStock = 0;
            await ProductSize.destroy({ where: { product_id: id } });
            for (const s of sizes) {
                const sStock = parseInt(s.stock !== undefined ? s.stock : (s.stock_quantity !== undefined ? s.stock_quantity : s.stockQuantity), 10) || 0;
                totalStock += sStock;
                await ProductSize.create({
                    product_id: id,
                    size: s.size || 'One Size',
                    stock_quantity: sStock,
                    price_adjustment: parseFloat(s.priceAdj !== undefined ? s.priceAdj : (s.price_adjustment !== undefined ? s.price_adjustment : s.priceAdjustment)) || 0
                });
            }
        } else if (stock_quantity !== undefined || stock !== undefined) {
            totalStock = parseInt(stock_quantity !== undefined ? stock_quantity : stock, 10) || 0;
        }

        await product.update({
            name: name || product.name,
            description: description !== undefined ? description : product.description,
            price: price || product.price,
            category: category !== undefined ? category : product.category,
            color: color !== undefined ? color : product.color,
            image_url: image_url !== undefined ? image_url : product.image_url,
            is_active: is_active !== undefined ? is_active : product.is_active,
            stock_quantity: totalStock
        });

        const updatedProduct = await Product.findByPk(id, {
            include: [{ model: ProductSize, as: 'sizes' }]
        });

        const resData = updatedProduct.toJSON();
        resData.stock_quantity = totalStock;

        res.json({ message: 'Product updated successfully', product: resData });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
};

exports.deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await Product.findByPk(id);
        if (!product) return res.status(404).json({ message: 'Product not found' });
        await product.update({ is_active: false });
        res.json({ message: 'Product deleted successfully' });
    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: error.message });
    }
};
