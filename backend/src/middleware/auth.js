const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { execute } = require('../config/db');

// Parol "izi" (password version): sha256(password_hash) ning birinchi 16 hex belgisi.
// Tokenga hash'ning o'zi emas, faqat shu iz yoziladi. Parol o'zgarsa hash ham, iz ham
// o'zgaradi va eski tokenlar avtomatik bekor bo'ladi (sxema o'zgarmaydi).
function passwordVersion(passwordHash) {
    return crypto.createHash('sha256').update(String(passwordHash)).digest('hex').slice(0, 16);
}

// Ikki qatorni vaqt bo'yicha bir xil tezlikda solishtirish
function safeEqual(a, b) {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

const MSG_INVALID = 'Token yaroqsiz yoki muddati tugagan';

// Vaqtinchalik parol bilan kirgan foydalanuvchi faqat shu yo'llarga kira oladi:
// hozirgi holatni ko'rish va parolni almashtirish. Kalit: "METOD yo'l" (baseUrl + path).
const PASSWORD_CHANGE_ALLOWED = new Set(['GET /api/auth/me', 'PUT /api/auth/password']);
const MSG_CHANGE_REQUIRED = "Avval yangi parol o'rnating";

// Tokenni tekshiradi, so'ng foydalanuvchining HOZIRGI rolini bazadan oladi.
// Shunda roli bekor qilingan sotuvchi darhol huquqini yo'qotadi.
async function requireAuth(req, res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Token topilmadi, avval login qiling' });
    }
    const token = header.split(' ')[1];
    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
        return res.status(401).json({ message: MSG_INVALID });
    }
    // pv da'vosi yo'q (eski) tokenlar ham qabul qilinmaydi: foydalanuvchi qayta kiradi
    if (!payload || typeof payload.pv !== 'string' || !Number.isInteger(payload.id)) {
        return res.status(401).json({ message: MSG_INVALID });
    }
    try {
        // must_change_password va muddat shu so'rovda o'qiladi (qo'shimcha so'rov yo'q).
        // temp_expired: vaqtinchalik parol muddati o'tgan (yoki muddat yozilmagan) -- DB vaqti bilan
        const rows = await execute(
            `SELECT id, role, password_hash, must_change_password,
                    (must_change_password = 1 AND (temp_password_expires_at IS NULL OR temp_password_expires_at < NOW())) AS temp_expired
             FROM users WHERE id = ?`,
            [payload.id]
        );
        const user = rows[0];
        if (!user) {
            return res.status(401).json({ message: 'Foydalanuvchi topilmadi, qayta login qiling' });
        }
        if (!safeEqual(payload.pv, passwordVersion(user.password_hash))) {
            return res.status(401).json({ message: 'Parol o\'zgargan, qayta login qiling' });
        }
        // Muddati o'tgan vaqtinchalik parol bilan token ishlamaydi (yangi parol so'rash kerak)
        if (Number(user.temp_expired) === 1) {
            return res.status(401).json({ message: MSG_INVALID });
        }
        // Vaqtinchalik parol: faqat ruxsat etilgan yo'llar ochiq
        if (Number(user.must_change_password) === 1 && !PASSWORD_CHANGE_ALLOWED.has(`${req.method} ${req.baseUrl}${req.path}`)) {
            return res.status(403).json({ message: MSG_CHANGE_REQUIRED, code: 'PASSWORD_CHANGE_REQUIRED' });
        }
        // at: sessiya boshlangan vaqt (soniya); tokenni yangilashda saqlanadi
        req.user = { id: user.id, role: user.role, at: Number.isInteger(payload.at) ? payload.at : payload.iat };
        next();
    } catch (err) {
        next(err);
    }
}

function requireAdmin(req, res, next) {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({ message: 'Faqat admin uchun ruxsat berilgan' });
    }
    next();
}

function requireSellerOrAdmin(req, res, next) {
    if (req.user?.role !== 'seller' && req.user?.role !== 'admin') {
        return res.status(403).json({ message: 'Faqat sotuvchi yoki admin uchun ruxsat berilgan' });
    }
    next();
}

module.exports = { requireAuth, requireAdmin, requireSellerOrAdmin, passwordVersion };
