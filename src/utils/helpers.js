const crypto = require('crypto');

// Generate random order number
const generateOrderNumber = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `ORD-${year}${month}${day}-${random}`;
};

// Calculate loyalty points
const calculateLoyaltyPoints = (amount) => {
  return Math.floor(amount / 10); // 1 point per RM10
};

// Validate file upload
const validateFileUpload = (file, allowedTypes = ['image/jpeg', 'image/png', 'image/jpg']) => {
  if (!file) return false;
  if (!allowedTypes.includes(file.mimetype)) return false;
  if (file.size > 5 * 1024 * 1024) return false; // 5MB limit
  return true;
};

// Format currency
const formatCurrency = (amount) => {
  return new Intl.NumberFormat('my-MY', {
    style: 'currency',
    currency: 'MYR'
  }).format(amount);
};

module.exports = {
  generateOrderNumber,
  calculateLoyaltyPoints,
  validateFileUpload,
  formatCurrency
};