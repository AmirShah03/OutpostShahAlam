module.exports = {
    jwtSecret: process.env.JWT_SECRET || 'your-secret-key-change-in-production',
    jwtExpiry: '7d',
    saltRounds: 10,
    roles: {
        CUSTOMER: 'customer',
        STAFF: 'staff',
        MANAGER: 'manager'
    },
    orderStatuses: {
        PENDING: 'pending',
        PENDING_VERIFICATION: 'pending_verification',
        PROCESSING: 'processing',
        PACKED: 'packed',
        OUT_FOR_DELIVERY: 'out_for_delivery',
        DELIVERED: 'delivered',
        CANCELLED: 'cancelled',
        CANCELLATION_REQUESTED: 'cancellation_requested'
    },
    paymentStatuses: {
        PENDING: 'pending',
        VERIFIED: 'verified',
        FAILED: 'failed',
        REFUNDED: 'refunded'
    }
};