const { execute } = require('../config/db');

// Barcha kategoriyalarni nomi bo'yicha tartiblab qaytaradi.
// Kirish: req, res (parametr yo'q). Chiqish: JSON massiv [{ id, name }].
async function getAll(req, res, next) {
    try {
        const rows = await execute('SELECT id, name FROM categories ORDER BY name');
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// Yangi kategoriya qo'shadi: nomini tekshiradi, bazaga yozadi, dublikat bo'lsa 409 qaytaradi.
// Kirish: req.body.name (matn, 100 belgigacha). Chiqish: 201 yoki 400/409 xabari.
async function create(req, res, next) {
    try {
        const { name } = req.body;
        if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
            return res.status(400).json({ message: 'name majburiy (matn, 100 belgigacha)' });
        }
        try {
            await execute('INSERT INTO categories (name) VALUES (?)', [name]);
        } catch (err) {
            // 1062: UNIQUE buzildi - bunday nomli kategoriya allaqachon bor
            if (err.errno === 1062 || err.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ message: 'Bunday nomli kategoriya allaqachon mavjud' });
            }
            throw err;
        }
        res.status(201).json({ message: 'Kategoriya qo\'shildi' });
    } catch (err) {
        next(err);
    }
}

const MAX_CATEGORY_NAME = 100;

// :id faqat musbat butun son (10 xonagacha) bo'lishi kerak
function parseId(raw) {
    return typeof raw === 'string' && /^\d{1,10}$/.test(raw) && Number(raw) >= 1 ? Number(raw) : null;
}

// PUT /api/categories/:id (faqat admin): nomini o'zgartirish
async function update(req, res, next) {
    try {
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: 'Kategoriya id noto\'g\'ri' });
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (!name) return res.status(400).json({ message: 'Kategoriya nomi bo\'sh bo\'lmasligi kerak' });
        if (name.length > MAX_CATEGORY_NAME) {
            return res.status(400).json({ message: `Kategoriya nomi ${MAX_CATEGORY_NAME} belgidan oshmasligi kerak` });
        }
        let result;
        try {
            result = await execute('UPDATE categories SET name = ? WHERE id = ?', [name, id]);
        } catch (err) {
            if (err.errno === 1062 || err.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ message: 'Bunday nomli kategoriya allaqachon mavjud' });
            }
            throw err;
        }
        // affectedRows: nom o'zgarmagan bo'lsa ham mavjud qator uchun 1 (mysql2 "found rows" rejimi)
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Kategoriya topilmadi' });
        res.json({ message: 'Kategoriya yangilandi', category: { id, name } });
    } catch (err) {
        next(err);
    }
}

// DELETE /api/categories/:id (faqat admin): mahsulotlari bo'lsa 409
async function remove(req, res, next) {
    try {
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: 'Kategoriya id noto\'g\'ri' });
        const MSG_BAND = 'Bu kategoriyada mahsulotlar bor, o\'chirib bo\'lmaydi. Avval mahsulotlarni boshqa kategoriyaga o\'tkazing';
        const used = await execute('SELECT 1 FROM products WHERE category_id = ? LIMIT 1', [id]);
        if (used.length > 0) return res.status(409).json({ message: MSG_BAND });
        let result;
        try {
            result = await execute('DELETE FROM categories WHERE id = ?', [id]);
        } catch (err) {
            // 1451: tekshiruvdan keyin mahsulot qo'shilib qolgan (poyga holati) - FK himoyasi
            if (err.errno === 1451 || err.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(409).json({ message: MSG_BAND });
            }
            throw err;
        }
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Kategoriya topilmadi' });
        res.json({ message: 'Kategoriya o\'chirildi' });
    } catch (err) {
        next(err);
    }
}

module.exports = { getAll, create, update, remove };
