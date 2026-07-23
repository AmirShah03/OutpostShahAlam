const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const User = require('../models/User');
const Cart = require('../models/Cart');
const LoyaltyPoint = require('../models/LoyaltyPoint');
const { jwtSecret, jwtExpiry } = require('../config/auth');

const generateToken = (user) => {
    return jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        jwtSecret,
        { expiresIn: jwtExpiry }
    );
};

// ===== REGISTER =====
exports.register = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ message: 'Validation error', errors: errors.array() });
        }

        const { email, password, full_name, phone_number, address } = req.body;

        const existingUser = await User.findOne({ where: { email } });
        if (existingUser) {
            return res.status(409).json({ message: 'Email already exists' });
        }

        const user = await User.create({
            email,
            password_hash: password,
            full_name,
            phone_number,
            address,
            role: 'customer'
        });

        await Cart.create({ userId: user.id });
        await LoyaltyPoint.create({ user_id: user.id });

        const token = generateToken(user);

        res.status(201).json({
            message: 'Registration successful',
            user: user.toJSON(),
            token
        });
    } catch (error) {
        next(error);
    }
};

// ===== LOGIN =====
exports.login = async (req, res, next) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ message: 'Validation error', errors: errors.array() });
        }

        const { email, password } = req.body;

        const user = await User.findOne({ where: { email } });
        if (!user || !user.is_active) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        const isValidPassword = await user.comparePassword(password);
        if (!isValidPassword) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }

        const token = generateToken(user);

        res.json({
            message: 'Login successful',
            user: user.toJSON(),
            token
        });
    } catch (error) {
        next(error);
    }
};

// ===== GET CURRENT USER =====
exports.getCurrentUser = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.user.id);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.json(user.toJSON());
    } catch (error) {
        next(error);
    }
};

// ===== LOGOUT =====
exports.logout = async (req, res) => {
    res.json({ message: 'Logged out successfully' });
};