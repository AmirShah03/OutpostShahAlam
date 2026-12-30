const { LoyaltyPoint, LoyaltyTransaction } = require('../models');

const toNumber = (value) => {
    const number = parseFloat(value);
    return isNaN(number) || number < 0 ? 0 : number;
};

const EARNING_STATUSES = ['processing', 'packed', 'out_for_delivery', 'delivered'];

// 1 loyalty point for every RM10 of the final checkout amount
const earnedPointsFor = (order) => Math.floor(toNumber(order.total_amount) / 10);

exports.earnedPointsFor = earnedPointsFor;

// Called once when an approved order no longer uses a loyalty discount
exports.awardOrderPoints = async (order, t) => {
    await order.reload({ transaction: t });

    if (order.loyalty_earned) return 0;
    if (toNumber(order.loyalty_discount) > 0) return 0;
    if (!EARNING_STATUSES.includes(order.status)) return 0;

    const points = earnedPointsFor(order);
    if (points <= 0) return 0;

    const [loyaltyPoints] = await LoyaltyPoint.findOrCreate({
        where: { user_id: order.user_id },
        defaults: { balance: 0, total_earned: 0, total_used: 0 },
        transaction: t
    });

    await LoyaltyPoint.update({
        balance: toNumber(loyaltyPoints.balance) + points,
        total_earned: toNumber(loyaltyPoints.total_earned) + points
    }, { where: { id: loyaltyPoints.id }, transaction: t });

    await LoyaltyTransaction.create({
        user_id: order.user_id,
        order_id: order.id,
        points,
        type: 'earned',
        description: `Earned ${points} point(s) from order ${order.order_number} (1 point per RM10)`
    }, { transaction: t });

    await order.update({ loyalty_earned: true }, { transaction: t });
    return points;
};

// Reversal when an already-approved order is cancelled / deleted
exports.revokeOrderPoints = async (order, t) => {
    await order.reload({ transaction: t });

    if (!order.loyalty_earned) return 0;

    const points = earnedPointsFor(order);
    const loyaltyPoints = await LoyaltyPoint.findOne({
        where: { user_id: order.user_id },
        transaction: t
    });

    let reversed = 0;
    if (loyaltyPoints && points > 0) {
        const balance = toNumber(loyaltyPoints.balance);
        reversed = Math.min(points, balance);

        await LoyaltyPoint.update({
            balance: balance - reversed,
            total_earned: Math.max(0, toNumber(loyaltyPoints.total_earned) - reversed)
        }, { where: { id: loyaltyPoints.id }, transaction: t });

        await LoyaltyTransaction.create({
            user_id: order.user_id,
            order_id: order.id,
            points: -reversed,
            type: 'used',
            description: `Reversed ${reversed} point(s) from cancelled order ${order.order_number}`
        }, { transaction: t });
    }

    await order.update({ loyalty_earned: false }, { transaction: t });
    return reversed;
};
