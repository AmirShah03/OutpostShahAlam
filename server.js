require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { sequelize } = require('./src/config/database');
require('./src/models');
const logger = require('./src/utils/logger');
const { seedDatabase } = require('./src/seed');

const authRoutes = require('./src/routes/authRoutes');
const productRoutes = require('./src/routes/productRoutes');
const cartRoutes = require('./src/routes/cartRoutes');
const orderRoutes = require('./src/routes/orderRoutes');
const paymentRoutes = require('./src/routes/paymentRoutes');
const loyaltyRoutes = require('./src/routes/loyaltyRoutes');
const profileRoutes = require('./src/routes/profileRoutes');
const cancellationRoutes = require('./src/routes/cancellationRoutes');
const shipmentRoutes = require('./src/routes/shipmentRoutes');
const reportRoutes = require('./src/routes/reportRoutes');
const uploadRoutes = require('./src/routes/uploadRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== MIDDLEWARE =====
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: '*', credentials: true }));

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    message: 'Too many requests'
});
app.use('/api', limiter);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(compression());

// ===== STATIC FILES =====
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ===== HTML ROUTES =====
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.get('/cart.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'cart.html'));
});
app.get('/checkout.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'checkout.html'));
});
app.get('/staff/dashboard.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'dashboard.html'));
});
app.get('/staff/orders.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'orders.html'));
});
app.get('/staff/products.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'products.html'));
});
app.get('/staff/cancellations.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'cancellations.html'));
});
app.get('/staff/shipments.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'shipments.html'));
});
app.get('/staff/reports.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'reports.html'));
});
app.get('/staff/banners.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'staff', 'banners.html'));
});

// ===== CUSTOMER PAGE ROUTES =====
app.get('/orders.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'orders.html'));
});
app.get('/profile.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'profile.html'));
});

// ===== API =====
app.get('/api', (req, res) => {
    res.json({ name: 'Outpost Shah Alam API', version: '1.0.0', status: 'running' });
});
app.get('/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/loyalty', loyaltyRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/cancellation', cancellationRoutes);
app.use('/api/shipment', shipmentRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/upload', uploadRoutes);

// ===== 404 =====
app.use((req, res) => {
    res.status(404).json({ message: 'Route not found', path: req.originalUrl });
});

// ===== ERROR HANDLER =====
app.use((err, req, res, next) => {
    console.error('Error:', err.message);
    if (err.name && err.name.startsWith('Sequelize')) {
        const messages = err.errors ? err.errors.map(e => e.message).join(', ') : 'Database validation failed';
        return res.status(400).json({ message: messages });
    }
    res.status(err.status || 500).json({ message: err.message || 'Internal Server Error' });
});

// ===== START SERVER =====
const startServer = async () => {
    try {
        await sequelize.authenticate();
        console.log('✅ Database connected');
        
        // SIMPLE SYNC - NO FORCE
        await sequelize.sync({ alter: true });
        console.log('✅ Database synced');

        try {
            await sequelize.query(`
                UPDATE products
                SET stock_quantity = (
                        SELECT COALESCE(SUM(stock_quantity), 0)
                        FROM product_sizes
                        WHERE product_id = products.id
                    ),
                    reserved_stock = (
                        SELECT COALESCE(SUM(reserved_stock), 0)
                        FROM product_sizes
                        WHERE product_id = products.id
                    )
                WHERE EXISTS (
                    SELECT 1 FROM product_sizes WHERE product_id = products.id
                );
            `);
            console.log('✅ Product stock quantities synced');
        } catch (syncErr) {
            console.warn('⚠️ Stock sync on startup skipped:', syncErr.message);
        }

        await seedDatabase();

        app.listen(PORT, () => {
            console.log(`✅ Server running on http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error('❌ Failed to start:', error.message);
        process.exit(1);
    }
};

startServer();

module.exports = app;