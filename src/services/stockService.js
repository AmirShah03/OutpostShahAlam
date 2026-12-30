const { Product, ProductSize } = require('../models');

const toInt = (value) => {
    const number = parseInt(value, 10);
    return isNaN(number) || number < 0 ? 0 : number;
};

// product.stock_quantity / reserved_stock are mirrors of the size rows
const syncProductTotals = async (productId, t) => {
    const sizes = await ProductSize.findAll({
        where: { product_id: productId },
        attributes: ['stock_quantity', 'reserved_stock'],
        transaction: t
    });
    if (sizes.length === 0) return;

    await Product.update({
        stock_quantity: sizes.reduce((sum, s) => sum + toInt(s.stock_quantity), 0),
        reserved_stock: sizes.reduce((sum, s) => sum + toInt(s.reserved_stock), 0)
    }, { where: { id: productId }, transaction: t });
};

const updateSizeRow = async (item, updater, t) => {
    const qty = toInt(item.quantity);
    if (qty <= 0) return;

    if (item.size) {
        const row = await ProductSize.findOne({
            where: { product_id: item.product_id, size: item.size },
            transaction: t
        });
        if (row) {
            await updater('size', row, qty, t);
            await syncProductTotals(item.product_id, t);
        }
        return;
    }

    const product = await Product.findByPk(item.product_id, { transaction: t });
    if (product) {
        await updater('product', product, qty, t);
    }
};

// Customer pays -> available stock goes down, reserved stock goes up
exports.reserveStock = async (items, t) => {
    for (const item of items) {
        await updateSizeRow(item, async (kind, row, qty, transaction) => {
            if (kind === 'size') {
                await ProductSize.update({
                    stock_quantity: Math.max(0, toInt(row.stock_quantity) - qty),
                    reserved_stock: toInt(row.reserved_stock) + qty
                }, { where: { id: row.id }, transaction });
            } else {
                await Product.update({
                    stock_quantity: Math.max(0, toInt(row.stock_quantity) - qty),
                    reserved_stock: toInt(row.reserved_stock) + qty
                }, { where: { id: row.id }, transaction });
            }
        }, t);
    }
};

// Staff approves -> stock stays deducted, only the reservation is cleared
exports.finalizeReservedStock = async (items, t) => {
    for (const item of items) {
        await updateSizeRow(item, async (kind, row, qty, transaction) => {
            if (kind === 'size') {
                await ProductSize.update({
                    reserved_stock: Math.max(0, toInt(row.reserved_stock) - qty)
                }, { where: { id: row.id }, transaction });
            } else {
                await Product.update({
                    reserved_stock: Math.max(0, toInt(row.reserved_stock) - qty)
                }, { where: { id: row.id }, transaction });
            }
        }, t);
    }
};

// Staff rejects / cancels while still reserved -> put the stock back
exports.releaseReservedStock = async (items, t) => {
    for (const item of items) {
        await updateSizeRow(item, async (kind, row, qty, transaction) => {
            if (kind === 'size') {
                await ProductSize.update({
                    stock_quantity: toInt(row.stock_quantity) + qty,
                    reserved_stock: Math.max(0, toInt(row.reserved_stock) - qty)
                }, { where: { id: row.id }, transaction });
            } else {
                await Product.update({
                    stock_quantity: toInt(row.stock_quantity) + qty,
                    reserved_stock: Math.max(0, toInt(row.reserved_stock) - qty)
                }, { where: { id: row.id }, transaction });
            }
        }, t);
    }
};

// Order was already approved (stock permanently deducted) then cancelled -> return stock
exports.restoreFinalizedStock = async (items, t) => {
    for (const item of items) {
        await updateSizeRow(item, async (kind, row, qty, transaction) => {
            if (kind === 'size') {
                await ProductSize.update({
                    stock_quantity: toInt(row.stock_quantity) + qty
                }, { where: { id: row.id }, transaction });
            } else {
                await Product.update({
                    stock_quantity: toInt(row.stock_quantity) + qty
                }, { where: { id: row.id }, transaction });
            }
        }, t);
    }
};
