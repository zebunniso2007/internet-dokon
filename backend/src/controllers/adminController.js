const { execute } = require('../config/db');

// GET /api/auth/sellers (faqat admin): sotuvchilar va arizasi rad etilganlar (parol hashsiz)
async function listSellers(req, res, next) {
    try {
        const rows = await execute(
            `SELECT id, full_name, email, role, seller_status FROM users
             WHERE role = 'seller' OR seller_status = 'rejected'
             ORDER BY full_name`
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/sellers/:id/revoke: sotuvchilikni bekor qilish (mahsulotlari saqlanadi)
async function revokeSeller(req, res, next) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "Noto'g'ri foydalanuvchi ID" });
        }
        const rows = await execute('SELECT id, role FROM users WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        if (id === req.user.id || rows[0].role === 'admin') {
            return res.status(400).json({ message: "Adminning rolini o'zgartirib bo'lmaydi" });
        }
        if (rows[0].role !== 'seller') {
            return res.status(400).json({ message: 'Bu foydalanuvchi sotuvchi emas' });
        }
        await execute("UPDATE users SET role = 'customer', seller_status = 'none' WHERE id = ? AND role = 'seller'", [id]);
        res.json({ message: 'Sotuvchilik bekor qilindi' });
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/sellers/:id/reconsider: rad etilgan arizani qayta ko'rib chiqishga qaytarish
async function reconsiderSeller(req, res, next) {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "Noto'g'ri foydalanuvchi ID" });
        }
        const rows = await execute('SELECT seller_status FROM users WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        const result = await execute(
            "UPDATE users SET seller_status = 'pending' WHERE id = ? AND role = 'customer' AND seller_status = 'rejected'",
            [id]
        );
        if (result.affectedRows === 0) {
            return res.status(400).json({ message: "Faqat rad etilgan arizani qayta ko'rib chiqish mumkin" });
        }
        res.json({ message: "Ariza qayta ko'rib chiqishga qaytarildi" });
    } catch (err) {
        next(err);
    }
}

// GET /api/products/admin/list: barcha mahsulotlar egasining ismi bilan
async function listProductsAdmin(req, res, next) {
    try {
        const rows = await execute(
            `SELECT p.id, p.name, p.price, p.stock_qty, p.seller_id, u.full_name AS seller_name
             FROM products p LEFT JOIN users u ON u.id = p.seller_id
             ORDER BY p.id DESC`
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

module.exports = { listSellers, revokeSeller, reconsiderSeller, listProductsAdmin };
