const { execute } = require('../config/db');

// POST /api/orders
async function createOrder(req, res, next) {
    try {
        const items = await execute(
            `SELECT c.product_id, c.quantity, p.price
             FROM cart_items c JOIN products p ON p.id = c.product_id
             WHERE c.user_id = ?`,
            [req.user.id]
        );
        if (items.length === 0) {
            return res.status(400).json({ message: 'Savat bo\'sh' });
        }

        const total = items.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);

        const orderResult = await execute(
            'INSERT INTO orders (user_id, total_price) VALUES (?, ?)',
            [req.user.id, total]
        );
        const orderId = orderResult.insertId;

        for (const item of items) {
            await execute(
                'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)',
                [orderId, item.product_id, item.quantity, item.price]
            );
        }

        await execute('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);

        res.status(201).json({ message: 'Buyurtma yaratildi', order_id: orderId, total });
    } catch (err) {
        next(err);
    }
}

// GET /api/orders/my
async function getMyOrders(req, res, next) {
    try {
        const rows = await execute(
            'SELECT id, total_price, status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC',
            [req.user.id]
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// GET /api/orders (faqat admin)
async function getAllOrders(req, res, next) {
    try {
        const rows = await execute(
            `SELECT o.id, o.total_price, o.status, o.created_at, u.full_name, u.email
             FROM orders o JOIN users u ON u.id = o.user_id
             ORDER BY o.created_at DESC`
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// PUT /api/orders/:id/status (faqat admin) { status }
async function updateStatus(req, res, next) {
    try {
        const { status } = req.body;
        await execute('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
        res.json({ message: 'Status yangilandi' });
    } catch (err) {
        next(err);
    }
}

// PUT /api/orders/:id/cancel - faqat "kutilmoqda" holatidagi o'z buyurtmasini bekor qilish
async function cancelOrder(req, res, next) {
    try {
        const rows = await execute(
            'SELECT status FROM orders WHERE id = ? AND user_id = ?',
            [req.params.id, req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Buyurtma topilmadi' });
        }
        if (rows[0].status !== 'pending') {
            return res.status(400).json({ message: 'Faqat "kutilmoqda" holatidagi buyurtmani bekor qilish mumkin' });
        }
        await execute('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', req.params.id]);
        res.json({ message: 'Buyurtma bekor qilindi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { createOrder, getMyOrders, getAllOrders, updateStatus, cancelOrder };
