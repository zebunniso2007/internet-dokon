const { execute } = require('../config/db');

// GET /api/cart
async function getCart(req, res, next) {
    try {
        const rows = await execute(
            `SELECT c.id, c.product_id, p.name, p.price, c.quantity,
                    (p.price * c.quantity) AS subtotal
             FROM cart_items c
             JOIN products p ON p.id = c.product_id
             WHERE c.user_id = ?`,
            [req.user.id]
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// POST /api/cart { product_id, quantity }
async function addItem(req, res, next) {
    try {
        const { product_id, quantity } = req.body;
        const existing = await execute(
            'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ?',
            [req.user.id, product_id]
        );
        if (existing.length > 0) {
            const newQty = existing[0].quantity + (quantity || 1);
            await execute('UPDATE cart_items SET quantity = ? WHERE id = ?', [newQty, existing[0].id]);
        } else {
            await execute(
                'INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)',
                [req.user.id, product_id, quantity || 1]
            );
        }
        res.status(201).json({ message: 'Savatga qo\'shildi' });
    } catch (err) {
        next(err);
    }
}

// DELETE /api/cart/:id
async function removeItem(req, res, next) {
    try {
        await execute('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
        res.json({ message: 'Savatdan o\'chirildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getCart, addItem, removeItem };
