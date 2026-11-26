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

// GET /api/orders/seller (sotuvchi yoki admin)
// Sotuvchining O'Z mahsulotlari bo'yicha buyurtma qatorlari; admin hammasini ko'radi.
// Mijozdan faqat full_name chiqadi (email va boshqa ma'lumotlar yo'q).
async function getSellerOrders(req, res, next) {
    try {
        const isAdmin = req.user.role === 'admin';
        const params = [];
        let where = '';
        if (!isAdmin) {
            where = 'WHERE p.seller_id = ?';
            params.push(req.user.id);
        }
        const rows = await execute(
            `SELECT o.id AS order_id, o.created_at, o.status,
                    p.id AS product_id, p.name AS product_name,
                    oi.quantity, oi.price, u.full_name AS customer_name
             FROM order_items oi
             JOIN orders o ON o.id = oi.order_id
             JOIN products p ON p.id = oi.product_id
             JOIN users u ON u.id = o.user_id
             ${where}
             ORDER BY o.created_at DESC, o.id DESC, oi.id`,
            params
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// GET /api/orders/:id (egasi yoki admin; boshqalarga 404)
async function getOrderById(req, res, next) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(404).json({ message: 'Buyurtma topilmadi' });
        }
        const orders = await execute(
            'SELECT id, user_id, total_price, status, created_at FROM orders WHERE id = ?',
            [id]
        );
        const order = orders[0];
        if (!order || (req.user.role !== 'admin' && order.user_id !== req.user.id)) {
            return res.status(404).json({ message: 'Buyurtma topilmadi' });
        }
        const items = await execute(
            `SELECT oi.product_id, p.name AS product_name, oi.quantity, oi.price
             FROM order_items oi JOIN products p ON p.id = oi.product_id
             WHERE oi.order_id = ?
             ORDER BY oi.id`,
            [id]
        );
        const { user_id, ...orderData } = order;
        res.json({ ...orderData, items });
    } catch (err) {
        next(err);
    }
}

module.exports = { createOrder, getMyOrders, getAllOrders, updateStatus, cancelOrder, getSellerOrders, getOrderById };
