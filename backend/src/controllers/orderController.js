const { execute, withTransaction } = require('../config/db');
const { MAX_LIST_ROWS, markTruncated } = require('../config/limits');

// Foydalanuvchiga ko'rinadigan xato (status bilan), errorHandler xabarni mijozga chiqaradi
function httpError(status, message) {
    return Object.assign(new Error(message), { status });
}

const ALLOWED_STATUSES = ['pending', 'paid', 'shipped', 'completed', 'cancelled'];

const PHONE_ERROR = 'Telefon raqami noto\'g\'ri. Masalan: +998901234567';

// Telefon: bo'shliq, tire va qavslar olib tashlanadi, so'ng +998XXXXXXXXX ko'rinishiga keltiriladi.
// Qabul qilinadi: +998XXXXXXXXX, 998XXXXXXXXX yoki 9 ta raqam. Boshqasi null qaytaradi.
function normalizePhone(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.replace(/[\s\-()]/g, '');
    if (/^\+998\d{9}$/.test(s)) return s;
    if (/^998\d{9}$/.test(s)) return '+' + s;
    if (/^\d{9}$/.test(s)) return '+998' + s;
    return null;
}

// Yetkazib berish ma'lumotini tekshiradi. Tranzaksiyadan OLDIN chaqiriladi:
// xato bo'lsa ombor o'zgarmaydi, buyurtma yozilmaydi, savat tozalanmaydi.
function parseContact(body) {
    const b = body || {};
    const phone = normalizePhone(b.phone);
    if (!phone) {
        throw httpError(400, PHONE_ERROR);
    }
    // Uzunlik belgilarda o'lchanadi (MySQL VARCHAR ham belgi hisoblaydi)
    const address = typeof b.address === 'string' ? b.address.trim() : '';
    const addressLen = [...address].length;
    if (addressLen < 5 || addressLen > 300) {
        throw httpError(400, 'Manzil 5 dan 300 belgigacha bo\'lishi kerak');
    }
    let comment = null;
    if (b.comment !== undefined && b.comment !== null) {
        if (typeof b.comment !== 'string') {
            throw httpError(400, 'Izoh matn bo\'lishi kerak');
        }
        const trimmed = b.comment.trim();
        if ([...trimmed].length > 500) {
            throw httpError(400, 'Izoh 500 belgidan oshmasligi kerak');
        }
        comment = trimmed === '' ? null : trimmed;
    }
    return { phone, address, comment };
}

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

const DELETED_PRODUCT_NAME = "(o'chirilgan mahsulot)";

// Buyurtmalar ro'yxatiga items [{product_id, name, quantity, price}] biriktiradi (bitta so'rov bilan).
// Mahsulot o'chirilgan bo'lsa (LEFT JOIN topmasa) nom "(o'chirilgan mahsulot)" bo'ladi.
async function attachItems(orders) {
    for (const o of orders) o.items = [];
    if (orders.length === 0) return orders;
    const byId = new Map(orders.map((o) => [o.id, o]));
    const ids = [...byId.keys()];
    const rows = await execute(
        `SELECT oi.order_id, oi.product_id, p.name, oi.quantity, oi.price
         FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id IN (${ids.map(() => '?').join(',')})
         ORDER BY oi.order_id, oi.id`,
        ids
    );
    for (const r of rows) {
        byId.get(r.order_id).items.push({
            product_id: r.product_id,
            name: r.name || DELETED_PRODUCT_NAME,
            quantity: r.quantity,
            price: r.price
        });
    }
    return orders;
}

// POST /api/orders { phone, address, comment? }
// Avval telefon/manzil tekshiriladi (tranzaksiyadan oldin).
// Keyin hammasi bitta tranzaksiyada: savat + mahsulotlar FOR UPDATE bilan qulflanadi,
// ombor tekshiriladi, buyurtma yoziladi, ombor kamayadi, savat tozalanadi.
// Narx faqat bazadan olinadi (mijoz yuborgan narx hech qachon ishlatilmaydi).
async function createOrder(req, res, next) {
    try {
        const contact = parseContact(req.body);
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
                `INSERT INTO orders (user_id, total_price, phone, address, \`comment\`, payment_method)
                 VALUES (?, ?, ?, ?, ?, 'cash')`,
                [req.user.id, total, contact.phone, contact.address, contact.comment]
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
            `SELECT id, total_price, status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ${MAX_LIST_ROWS}`,
            [req.user.id]
        );
        res.json(await attachItems(rows));
    } catch (err) {
        next(err);
    }
}

// GET /api/orders (faqat admin): har buyurtmada items [{product_id, name, quantity, price}]
async function getAllOrders(req, res, next) {
    try {
        const rows = await execute(
            `SELECT o.id, o.total_price, o.status, o.created_at, o.phone, o.address,
                    u.full_name, u.email
             FROM orders o JOIN users u ON u.id = o.user_id
             ORDER BY o.created_at DESC, o.id DESC
             LIMIT ${MAX_LIST_ROWS}`
        );
        markTruncated(res, rows); // eng yangi 1000 ta; kesilgan bo'lsa X-Total-Truncated: 1
        res.json(await attachItems(rows));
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
            // Faqat oldinga: pending -> paid -> shipped -> completed. Bekor qilish faqat jo'natishdan oldin
            // (yetkazilgan tovar omborga qaytib qolmasin).
            const current = rows[0].status;
            if (status !== current) {
                const flow = ['pending', 'paid', 'shipped', 'completed'];
                if (status === 'cancelled') {
                    if (!['pending', 'paid'].includes(current)) {
                        throw httpError(400, 'Jo\'natilgan yoki yakunlangan buyurtmani bekor qilib bo\'lmaydi');
                    }
                } else if (flow.indexOf(status) < flow.indexOf(current)) {
                    throw httpError(400, 'Buyurtma holatini orqaga qaytarib bo\'lmaydi');
                }
            }
            if (status === 'cancelled' && current !== 'cancelled') {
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
// Mijozdan faqat full_name chiqadi (email yo'q).
// Telefon va manzil: admin uchun hamma qatorda; sotuvchiga faqat o'z mahsuloti va
// bekor qilinmagan buyurtma qatorida, qolganda null.
async function getSellerOrders(req, res, next) {
    try {
        const isAdmin = req.user.role === 'admin';
        const params = [];
        let where = '';
        let contactSql = 'o.phone, o.address';
        if (!isAdmin) {
            const visible = "p.seller_id = ? AND o.status <> 'cancelled'";
            contactSql = `CASE WHEN ${visible} THEN o.phone ELSE NULL END AS phone,
                          CASE WHEN ${visible} THEN o.address ELSE NULL END AS address`;
            // SELECT dagi ikki "?" va WHERE dagi "?" uchun id uch marta
            params.push(req.user.id, req.user.id, req.user.id);
            where = 'WHERE p.seller_id = ?';
        }
        const rows = await execute(
            `SELECT o.id AS order_id, o.created_at, o.status,
                    p.id AS product_id, p.name AS product_name,
                    oi.quantity, oi.price, u.full_name AS customer_name,
                    ${contactSql}
             FROM order_items oi
             JOIN orders o ON o.id = oi.order_id
             JOIN products p ON p.id = oi.product_id
             JOIN users u ON u.id = o.user_id
             ${where}
             ORDER BY o.created_at DESC, o.id DESC, oi.id
             LIMIT ${MAX_LIST_ROWS}`,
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
            'SELECT id, user_id, total_price, status, created_at, phone, address, `comment`, payment_method FROM orders WHERE id = ?',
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

module.exports = {
    createOrder, getMyOrders, getAllOrders, updateStatus, cancelOrder, getSellerOrders, getOrderById,
    normalizePhone, parseContact
};
