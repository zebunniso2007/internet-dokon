const { execute } = require('../config/db');

// GET /api/products?category_id=1
async function getAll(req, res, next) {
    try {
        const { category_id } = req.query;
        let sql = 'SELECT id, name, description, price, stock_qty, category_id, image_url FROM products';
        const params = [];
        if (category_id) {
            sql += ' WHERE category_id = ?';
            params.push(category_id);
        }
        const rows = await execute(sql, params);
        res.json(rows);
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
        await execute('DELETE FROM products WHERE id = ?', [req.params.id]);
        res.json({ message: 'Mahsulot o\'chirildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getAll, getMine, getById, create, update, remove };