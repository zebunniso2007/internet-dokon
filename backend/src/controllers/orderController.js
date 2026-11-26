const { execute, withTransaction } = require('../config/db');

// Foydalanuvchiga ko'rinadigan xato (status bilan), errorHandler xabarni mijozga chiqaradi
function httpError(status, message) {
    return Object.assign(new Error(message), { status });
}

const ALLOWED_STATUSES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];

// Buyurtma qatorlari bo'yicha omborni qaytaradi (faqat tranzaksiya ichida chaqiriladi)
async function restoreStock(conn, orderId) {
    const [items] = await conn.execute(
        'SELECT product_id, quantity FROM order_items WHERE order_id = ? ORDER BY product_id',
        [orderId]
    );
    for (const item of items) {
        await conn.execute(
            'UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?',
            [item.quantity, item.product_id]
        );
    }
}

// POST /api/orders
// Hammasi bitta tranzaksiyada: savat + mahsulotlar FOR UPDATE bilan qulflanadi,
// ombor tekshiriladi, buyurtma yoziladi, ombor kamayadi, savat tozalanadi.
// Narx faqat bazadan olinadi (mijoz yuborgan narx hech qachon ishlatilmaydi).
async function createOrder(req, res, next) {
    try {
        const result = await withTransaction(async (conn) => {
            // ORDER BY p.id tartibni yaxshilaydi, lekin kafolatlamaydi: deadlock bo'lsa withTransaction qayta urinadi
            const [items] = await conn.execute(
                `SELECT c.product_id, c.quantity, p.name, p.price, p.stock_qty
                 FROM cart_items c JOIN products p ON p.id = c.product_id
                 WHERE c.user_id = ?
                 ORDER BY p.id
                 FOR UPDATE`,
                [req.user.id]
            );
            if (items.length === 0) {
                throw httpError(400, 'Savat bo\'sh');
            }

            // Avval hamma qatorni tekshiramiz: bittasi yetmasa hech narsa yozilmaydi
            for (const item of items) {
                const stock = Number(item.stock_qty) || 0;
                if (item.quantity < 1 || item.quantity > stock) {
                    throw httpError(400,
                        `"${item.name}" mahsulotidan omborda faqat ${stock} dona bor, savatingizda ${item.quantity} dona`);
                }
            }

            // Pul hisobi tiyinlarda (butun son), kasr xatolari yig'ilmasin
            const totalCents = items.reduce(
                (sum, i) => sum + Math.round(Number(i.price) * 100) * i.quantity, 0);
            if (totalCents > 9999999999) { // DECIMAL(10,2) chegarasi
                throw httpError(400, 'Buyurtma summasi juda katta');
            }
            const total = totalCents / 100;

            const [orderResult] = await conn.execute(
                'INSERT INTO orders (user_id, total_price) VALUES (?, ?)',
                [req.user.id, total]
            );
            const orderId = orderResult.insertId;

            for (const item of items) {
                await conn.execute(
                    'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)',
                    [orderId, item.product_id, item.quantity, item.price]
                );
                const [upd] = await conn.execute(
                    'UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND stock_qty >= ?',
                    [item.quantity, item.product_id, item.quantity]
                );
                if (upd.affectedRows === 0) {
                    // Qator qulflangani uchun bo'lmasligi kerak; bo'lsa hammasi rollback qilinadi
                    throw httpError(400, `"${item.name}" mahsuloti omborda yetarli emas`);
                }
            }

            await conn.execute('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);
            return { orderId, total };
        });

        res.status(201).json({ message: 'Buyurtma yaratildi', order_id: result.orderId, total: result.total });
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
// cancelled buyurtma holati o'zgarmaydi; boshqa holatdan cancelled ga o'tganda ombor tiklanadi.
async function updateStatus(req, res, next) {
    try {
        const { status } = req.body;
        if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status)) {
            return res.status(400).json({
                message: 'Noto\'g\'ri status. Ruxsat etilgan: ' + ALLOWED_STATUSES.join(', ')
            });
        }
        await withTransaction(async (conn) => {
            const [rows] = await conn.execute(
                'SELECT status FROM orders WHERE id = ? FOR UPDATE',
                [req.params.id]
            );
            if (rows.length === 0) {
                throw httpError(404, 'Buyurtma topilmadi');
            }
            if (rows[0].status === 'cancelled') {
                throw httpError(400, 'Bekor qilingan buyurtma holatini o\'zgartirib bo\'lmaydi');
            }
            if (status === 'cancelled') {
                await restoreStock(conn, req.params.id);
            }
            await conn.execute('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
        });
        res.json({ message: 'Status yangilandi' });
    } catch (err) {
        next(err);
    }
}

// PUT /api/orders/:id/cancel - faqat "kutilmoqda" holatidagi o'z buyurtmasini bekor qilish
// Tranzaksiyada: buyurtma qulflanadi, ombor tiklanadi, holat cancelled bo'ladi.
async function cancelOrder(req, res, next) {
    try {
        await withTransaction(async (conn) => {
            const [rows] = await conn.execute(
                'SELECT status FROM orders WHERE id = ? AND user_id = ? FOR UPDATE',
                [req.params.id, req.user.id]
            );
            if (rows.length === 0) {
                throw httpError(404, 'Buyurtma topilmadi');
            }
            if (rows[0].status !== 'pending') {
                throw httpError(400, 'Faqat "kutilmoqda" holatidagi buyurtmani bekor qilish mumkin');
            }
            await restoreStock(conn, req.params.id);
            await conn.execute('UPDATE orders SET status = ? WHERE id = ?', ['cancelled', req.params.id]);
        });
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
