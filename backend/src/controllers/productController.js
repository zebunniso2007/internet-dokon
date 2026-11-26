const { execute, withTransaction } = require('../config/db');

// Saralash: ORDER BY ga faqat oq ro'yxatdagi literal qo'yiladi (foydalanuvchi qiymati emas)
const SORTS = {
    yangi: 'created_at DESC, id DESC',
    arzon: 'price ASC, id DESC',
    qimmat: 'price DESC, id DESC'
};
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;
const MAX_PAGE = 1000; // offset ilmiy yozuvga (1e+24) aylanib ketmasligi va katta OFFSET sekinlashmasligi uchun
const MAX_Q_LENGTH = 100; // qidiruv matni uzunligi chegarasi

// Musbat butun son bo'lmasa standart qiymatga qaytadi
function toPositiveInt(value, fallback) {
    const n = Number.parseInt(value, 10);
    return Number.isInteger(n) && n >= 1 ? n : fallback;
}

// GET /api/products?category_id=1&q=olma&sort=arzon&page=1&limit=12
// page va limit YO'Q bo'lsa - to'liq massiv (eski sahifalar uchun);
// page yoki limit bo'lsa - { items, total, page, limit, has_more }
async function getAll(req, res, next) {
    try {
        const { category_id, q } = req.query;
        const sortKey = typeof req.query.sort === 'string' && Object.hasOwn(SORTS, req.query.sort)
            ? req.query.sort : 'yangi';
        const orderBy = SORTS[sortKey];

        const params = [];
        const conds = [];
        if (category_id !== undefined && category_id !== '') {
            // ?category_id[a]=1 yoki ?category_id=1&category_id=2 kabi massiv/obyekt qiymatlar rad etiladi
            if (typeof category_id !== 'string' || !/^\d{1,10}$/.test(category_id)) {
                return res.status(400).json({ message: 'category_id musbat butun son bo\'lishi kerak' });
            }
            conds.push('category_id = ?');
            params.push(Number(category_id));
        }
        if (typeof q === 'string' && q.trim()) {
            // LIKE belgilarini (% _ \) oddiy matn sifatida qidiramiz
            const safe = q.trim().slice(0, MAX_Q_LENGTH).replace(/[\\%_]/g, ch => '\\' + ch);
            conds.push('name LIKE ?');
            params.push(`%${safe}%`);
        }
        const where = conds.length ? ' WHERE ' + conds.join(' AND ') : '';
        const base = 'SELECT id, name, description, price, stock_qty, category_id, image_url FROM products' + where;

        if (req.query.page === undefined && req.query.limit === undefined) {
            const rows = await execute(base + ' ORDER BY ' + orderBy, params);
            return res.json(rows);
        }

        const page = Math.min(toPositiveInt(req.query.page, 1), MAX_PAGE);
        const limit = Math.min(toPositiveInt(req.query.limit, DEFAULT_LIMIT), MAX_LIMIT);
        const offset = (page - 1) * limit;

        const countRows = await execute('SELECT COUNT(*) AS total FROM products' + where, params);
        const total = Number(countRows[0].total);
        // limit va offset tekshirilgan butun sonlar, shuning uchun qator ichiga qo'yish xavfsiz
        const items = await execute(
            `${base} ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`,
            params
        );
        res.json({ items, total, page, limit, has_more: offset + items.length < total });
    } catch (err) {
        next(err);
    }
}

// GET /api/products/mine - faqat o'zining (yoki admin bo'lsa - hammasi) mahsulotlari
async function getMine(req, res, next) {
    try {
        let sql = 'SELECT id, name, description, price, stock_qty, category_id, image_url, seller_id FROM products';
        const params = [];
        if (req.user.role !== 'admin') {
            sql += ' WHERE seller_id = ?';
            params.push(req.user.id);
        }
        const rows = await execute(sql, params);
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// GET /api/products/:id
async function getById(req, res, next) {
    try {
        const rows = await execute(
            'SELECT id, name, description, price, stock_qty, category_id, image_url FROM products WHERE id = ?',
            [req.params.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        res.json(rows[0]);
    } catch (err) {
        next(err);
    }
}

// POST /api/products (sotuvchi yoki admin)
async function create(req, res, next) {
    try {
        const { name, description, price, stock_qty, category_id, image_url } = req.body;
        if (!name || !price) {
            return res.status(400).json({ message: 'name va price majburiy' });
        }
        await execute(
            `INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [name, description || null, price, stock_qty || 0, category_id || null, image_url || null, req.user.id]
        );
        res.status(201).json({ message: 'Mahsulot qo\'shildi' });
    } catch (err) {
        next(err);
    }
}

// PUT /api/products/:id (faqat o'z mahsuloti yoki admin)
async function update(req, res, next) {
    try {
        const existing = await execute('SELECT seller_id FROM products WHERE id = ?', [req.params.id]);
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        if (req.user.role !== 'admin' && existing[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Bu mahsulot sizga tegishli emas' });
        }
        const { name, description, price, stock_qty, category_id, image_url } = req.body;
        await execute(
            `UPDATE products SET name = ?, description = ?, price = ?, stock_qty = ?, category_id = ?, image_url = ?
             WHERE id = ?`,
            [name, description, price, stock_qty, category_id, image_url, req.params.id]
        );
        res.json({ message: 'Mahsulot yangilandi' });
    } catch (err) {
        next(err);
    }
}

// DELETE /api/products/:id (faqat o'z mahsuloti yoki admin)
async function remove(req, res, next) {
    try {
        const existing = await execute('SELECT seller_id FROM products WHERE id = ?', [req.params.id]);
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Mahsulot topilmadi' });
        }
        if (req.user.role !== 'admin' && existing[0].seller_id !== req.user.id) {
            return res.status(403).json({ message: 'Bu mahsulot sizga tegishli emas' });
        }
        const MSG_BUYURTMADA = 'Bu mahsulot buyurtmalarda mavjud, o\'chirib bo\'lmaydi. Omborni 0 qilib qo\'ying';
        // Oldindan tekshiruv: buyurtmada bo'lsa savatni ham tegmasdan 409 qaytaramiz
        const inOrders = await execute('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1', [req.params.id]);
        if (inOrders.length > 0) {
            return res.status(409).json({ message: MSG_BUYURTMADA });
        }
        // Savatdagi qatorlar (FK cart_items -> products) va mahsulot bitta tranzaksiyada o'chiriladi:
        // mahsulot o'chmasa, savat qatorlari ham joyida qoladi (rollback)
        try {
            await withTransaction(async (conn) => {
                await conn.execute('DELETE FROM cart_items WHERE product_id = ?', [req.params.id]);
                await conn.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
            });
        } catch (err) {
            // 1451: oldindan tekshiruvdan keyin buyurtma paydo bo'lib qolgan (poyga holati)
            if (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(409).json({ message: MSG_BUYURTMADA });
            }
            throw err;
        }
        res.json({ message: 'Mahsulot o\'chirildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getAll, getMine, getById, create, update, remove };