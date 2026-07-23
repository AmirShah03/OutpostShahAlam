const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticate, requireRole } = require('../middleware/auth');

const CONFIG_PATH = path.join(__dirname, '../../uploads/banners-config.json');

function defaultConfig() {
    return {
        hero: [],
        catalog: [],
        category: { Uniform: [], Accessories: [], Boots: [], Tshirt: [] }
    };
}

const OLD_BANNER_PATH = path.join(__dirname, '../../uploads/banner.json');

function readConfig() {
    try {
        if (fs.existsSync(CONFIG_PATH)) {
            const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
            const def = defaultConfig();
            return {
                hero: Array.isArray(raw.hero) ? raw.hero : def.hero,
                catalog: Array.isArray(raw.catalog) ? raw.catalog : def.catalog,
                category: raw.category && typeof raw.category === 'object' ? { ...def.category, ...raw.category } : def.category
            };
        }
        // Migrate from old banner.json
        if (fs.existsSync(OLD_BANNER_PATH)) {
            const old = JSON.parse(fs.readFileSync(OLD_BANNER_PATH, 'utf8'));
            const oldImages = old.images || (old.url ? [old.url] : []);
            if (oldImages.length > 0) {
                const migrated = defaultConfig();
                migrated.hero = oldImages;
                writeConfig(migrated);
                return migrated;
            }
        }
    } catch (e) {}
    return defaultConfig();
}

function writeConfig(data) {
    const dir = path.dirname(CONFIG_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(data, null, 2), 'utf8');
}

const productStorage = multer.diskStorage({
    destination: function(req, file, cb) {
        const uploadDir = path.join(__dirname, '../../uploads/products');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        cb(null, uploadDir);
    },
    filename: function(req, file, cb) {
        const unique = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, 'product-' + unique + ext);
    }
});

const bannerStorage = multer.diskStorage({
    destination: function(req, file, cb) {
        const uploadDir = path.join(__dirname, '../../uploads/banners');
        if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
        cb(null, uploadDir);
    },
    filename: function(req, file, cb) {
        const ext = path.extname(file.originalname);
        cb(null, 'banner-' + Date.now() + ext);
    }
});

const imageFilter = function(req, file, cb) {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Invalid file type. Only JPEG, PNG, GIF, WEBP allowed.'));
};

const productUpload = multer({ storage: productStorage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: imageFilter });
const bannerUpload = multer({ storage: bannerStorage, limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: imageFilter });

function addUrl(section, url, category) {
    const config = readConfig();
    if (section === 'category' && category) {
        if (!config.category[category]) config.category[category] = [];
        if (!config.category[category].includes(url)) config.category[category].push(url);
    } else if (section === 'hero') {
        if (!config.hero.includes(url)) config.hero.push(url);
    } else if (section === 'catalog') {
        if (!config.catalog.includes(url)) config.catalog.push(url);
    }
    writeConfig(config);
    return config;
}

function removeUrl(section, url, category) {
    const config = readConfig();
    if (section === 'category' && category && config.category[category]) {
        config.category[category] = config.category[category].filter(u => u !== url);
    } else if (section === 'hero') {
        config.hero = config.hero.filter(u => u !== url);
    } else if (section === 'catalog') {
        config.catalog = config.catalog.filter(u => u !== url);
    }
    writeConfig(config);
    return config;
}

// ===== PRODUCT IMAGE UPLOAD =====
router.post('/upload', authenticate, requireRole('staff', 'manager'), productUpload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const imageUrl = `/uploads/products/${req.file.filename}`;
    res.json({ message: 'File uploaded successfully', url: imageUrl, filename: req.file.filename });
});

// ===== GET FULL CONFIG (staff only) =====
router.get('/banners/config', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const config = readConfig();
    res.json(config);
});

// ===== GET HERO BANNERS (public, used by homepage) =====
router.get('/banner', (req, res) => {
    const config = readConfig();
    res.json({ images: config.hero || [] });
});

// ===== GET CATEGORY BANNERS (public) =====
router.get('/banners/category', (req, res) => {
    const config = readConfig();
    res.json({ categories: config.category || {} });
});

// ===== HERO UPLOAD FILE =====
router.post('/banners/hero/upload', authenticate, requireRole('staff', 'manager'), bannerUpload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const url = `/uploads/banners/${req.file.filename}`;
    const config = addUrl('hero', url);
    res.json({ message: 'Hero banner uploaded', url, config });
});

// ===== HERO ADD URL =====
router.post('/banners/hero/url', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const { url } = req.body;
    if (!url || !url.trim()) return res.status(400).json({ message: 'URL is required' });
    const config = addUrl('hero', url.trim());
    res.json({ message: 'Hero banner URL added', url: url.trim(), config });
});

// ===== HERO REMOVE =====
router.post('/banners/hero/remove', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const { url } = req.body;
    const config = removeUrl('hero', url);
    res.json({ message: 'Hero banner removed', config });
});

// ===== CATALOG UPLOAD FILE =====
router.post('/banners/catalog/upload', authenticate, requireRole('staff', 'manager'), bannerUpload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const url = `/uploads/banners/${req.file.filename}`;
    const config = addUrl('catalog', url);
    res.json({ message: 'Catalog banner uploaded', url, config });
});

// ===== CATALOG ADD URL =====
router.post('/banners/catalog/url', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const { url } = req.body;
    if (!url || !url.trim()) return res.status(400).json({ message: 'URL is required' });
    const config = addUrl('catalog', url.trim());
    res.json({ message: 'Catalog banner URL added', url: url.trim(), config });
});

// ===== CATALOG REMOVE =====
router.post('/banners/catalog/remove', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const { url } = req.body;
    const config = removeUrl('catalog', url);
    res.json({ message: 'Catalog banner removed', config });
});

// ===== CATEGORY UPLOAD FILE =====
router.post('/banners/category/upload', authenticate, requireRole('staff', 'manager'), bannerUpload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });
    const url = `/uploads/banners/${req.file.filename}`;
    const category = req.body.category || 'Uniform';
    const config = addUrl('category', url, category);
    res.json({ message: `Category banner uploaded for ${category}`, url, config });
});

// ===== CATEGORY ADD URL =====
router.post('/banners/category/url', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const { url, category } = req.body;
    if (!url || !url.trim()) return res.status(400).json({ message: 'URL is required' });
    const cat = category || 'Uniform';
    const config = addUrl('category', url.trim(), cat);
    res.json({ message: `Category banner URL added for ${cat}`, url: url.trim(), config });
});

// ===== CATEGORY REMOVE =====
router.post('/banners/category/remove', authenticate, requireRole('staff', 'manager'), (req, res) => {
    const { url, category } = req.body;
    const config = removeUrl('category', url, category);
    res.json({ message: 'Category banner removed', config });
});

module.exports = router;
