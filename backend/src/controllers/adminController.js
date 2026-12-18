const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { execute } = require('../config/db');
const { MAX_LIST_ROWS, markTruncated } = require('../config/limits');

const BCRYPT_ROUNDS = 10;
// Parol belgilari: 0, O, o, 1, l, I chalkashtirmaslik uchun olib tashlangan
const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const TEMP_LENGTH = 10;

// crypto.randomInt: kriptografik jihatdan xavfsiz tasodifiy belgilar
function generateTempPassword() {
    let out = '';
    for (let i = 0; i < TEMP_LENGTH; i++) {
        out += TEMP_ALPHABET[crypto.randomInt(TEMP_ALPHABET.length)];
    }
    return out;
}

// Vaqtinchalik parol amal qilish muddati (soat). TEMP_PASSWORD_TTL_HOURS bo'sh, noto'g'ri
// yoki 1..8760 (bir yil) oralig'ida bo'lmasa, standart 24 soat ishlatiladi.
const DEFAULT_TEMP_TTL_HOURS = 24;
const MAX_TEMP_TTL_HOURS = 8760;
// TEMP_PASSWORD_TTL_HOURS muhit o'zgaruvchisidan vaqtinchalik parol muddatini (soatda) o'qiydi.
// Kirish: yo'q. Chiqish: 1..8760 oralig'idagi son yoki standart 24 soat.
function tempPasswordTtlHours() {
    const raw = String(process.env.TEMP_PASSWORD_TTL_HOURS || '').trim();
    const n = /^\d+$/.test(raw) ? Number(raw) : 0;
    return n >= 1 && n <= MAX_TEMP_TTL_HOURS ? n : DEFAULT_TEMP_TTL_HOURS;
}

// POST /api/auth/users/:id/temp-password (faqat admin)
// Parol hashi yangilanadi, must_change_password = 1 va muddat (temp_password_expires_at) qo'yiladi.
// Eski tokenlar pv tufayli bekor bo'ladi.
// Parolning o'zi faqat bir marta javobda qaytadi: bazada faqat bcrypt hash saqlanadi, logga yozilmaydi.
async function issueTempPassword(req, res, next) {
    try {
        const raw = String(req.params.id);
        const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : 0;
        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ message: "Noto'g'ri foydalanuvchi ID" });
        }
        const rows = await execute('SELECT id, role FROM users WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        if (id === req.user.id || rows[0].role === 'admin') {
            return res.status(400).json({ message: "Admin uchun vaqtinchalik parol berib bo'lmaydi" });
        }

        const tempPassword = generateTempPassword();
        const hash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);
        // role shart: so'rov orasida rol admin ga o'zgargan bo'lsa, yozilmaydi.
        // Muddat DB vaqti (NOW()) bo'yicha hisoblanadi: vaqt zonasi muammosi yo'q.
        const result = await execute(
            "UPDATE users SET password_hash = ?, must_change_password = 1, temp_password_expires_at = NOW() + INTERVAL ? HOUR WHERE id = ? AND role <> 'admin'",
            [hash, tempPasswordTtlHours(), id]
        );
        if (result.affectedRows === 0) {
            return res.status(400).json({ message: "Admin uchun vaqtinchalik parol berib bo'lmaydi" });
        }

        // Shu foydalanuvchining ochiq tiklash so'rovlari yopiladi
        await execute(
            "UPDATE password_reset_requests SET status = 'done', handled_at = NOW() WHERE user_id = ? AND status = 'open'",
            [id]
        );

        // Audit: faqat kim, kimga, qachon. Parol va email yozilmaydi.
        console.log(`[AUDIT] vaqtinchalik parol berildi: admin_id=${req.user.id} user_id=${id} vaqt=${new Date().toISOString()}`);
        res.set('Cache-Control', 'no-store');
        res.json({
            message: "Vaqtinchalik parol berildi. Foydalanuvchi keyingi kirishda yangi parol o'rnatishi shart.",
            temp_password: tempPassword
        });
    } catch (err) {
        next(err);
    }
}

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

// GET /api/products/admin/list: barcha mahsulotlar sotuvchisining do'kon nomi bilan (ism/email chiqmaydi)
async function listProductsAdmin(req, res, next) {
    try {
        const rows = await execute(
            `SELECT p.id, p.name, p.price, p.stock_qty, p.seller_id, COALESCE(NULLIF(u.shop_name, ''), 'Sakura') AS seller_name
             FROM products p LEFT JOIN users u ON u.id = p.seller_id
             ORDER BY p.id DESC
             LIMIT ${MAX_LIST_ROWS}`
        );
        markTruncated(res, rows); // eng yangi 1000 ta; kesilgan bo'lsa X-Total-Truncated: 1
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// GET /api/auth/users?q=... (faqat admin): ism yoki email bo'yicha qidirish (admin bo'lmagan foydalanuvchilar).
// Parol xesh'i va boshqa maxfiy maydonlar qaytarilmaydi.
async function searchUsers(req, res, next) {
    try {
        const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
        if (q.length < 2) return res.status(400).json({ message: 'Qidiruv kamida 2 belgidan iborat bo\'lsin' });
        const safe = q.replace(/[\\%_]/g, (ch) => '\\' + ch);
        const rows = await execute(
            `SELECT id, full_name, email, role FROM users
             WHERE role <> 'admin' AND (full_name LIKE ? OR email LIKE ?)
             ORDER BY full_name LIMIT 20`,
            [`%${safe}%`, `%${safe}%`]
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

module.exports = {
    listSellers, revokeSeller, reconsiderSeller, listProductsAdmin, issueTempPassword, searchUsers,
    tempPasswordTtlHours, DEFAULT_TEMP_TTL_HOURS
};
