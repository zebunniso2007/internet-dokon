const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { execute } = require('../config/db');
const { passwordVersion } = require('../middleware/auth');

const MAX_SESSION_SECONDS = 30 * 24 * 3600; // /me orqali yangilash bilan sessiya ko'pi bilan 30 kun
const BCRYPT_ROUNDS = 10;
// Foydalanuvchi topilmasa ham bcrypt.compare ishlaydi: javob vaqti bilan email mavjudligi bilinmasin
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);
// Yangi parol uchun eng kam uzunlik (login'da tekshirilmaydi: eski 6-7 belgili parollar ishlayveradi)
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt 72 baytdan keyingisini e'tiborsiz qoldiradi

// user.password_hash majburiy: tokenga uning izi (pv) yoziladi, hash'ning o'zi emas.
// Parol o'zgarsa pv mos kelmay qoladi va eski tokenlar bekor bo'ladi.
function generateToken(user, sessionStart) {
    if (!user.password_hash) {
        throw new Error('generateToken: password_hash berilmadi');
    }
    return jwt.sign(
        { id: user.id, role: user.role, pv: passwordVersion(user.password_hash), at: sessionStart || Math.floor(Date.now() / 1000) },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );
}

// Brauzerga yuboriladigan foydalanuvchi ma'lumoti (parolsiz)
function publicUser(u) {
    return {
        id: u.id,
        full_name: u.full_name,
        email: u.email,
        role: u.role,
        seller_status: u.seller_status || 'none',
        must_change_password: Number(u.must_change_password) === 1,
        shop_name: u.shop_name || null
    };
}

// POST /api/auth/register
async function register(req, res, next) {
    try {
        const { full_name, email, password } = req.body;
        if (!full_name || !email || !password) {
            return res.status(400).json({ message: 'Barcha maydonlarni to\'ldiring' });
        }
        if (typeof full_name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
            return res.status(400).json({ message: 'Ism, email va parol matn bo\'lishi kerak' });
        }
        if (full_name.trim().length > 100) {
            return res.status(400).json({ message: 'Ism 100 belgidan oshmasligi kerak' });
        }
        if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({ message: 'Email noto\'g\'ri' });
        }
        if (password.length < MIN_PASSWORD_LENGTH) {
            return res.status(400).json({ message: `Parol kamida ${MIN_PASSWORD_LENGTH} belgidan iborat bo'lsin` });
        }
        if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
            return res.status(400).json({ message: 'Parol 72 baytdan oshmasligi kerak' });
        }

        const existing = await execute('SELECT id FROM users WHERE email = ?', [email]);
        if (existing.length > 0) {
            return res.status(400).json({ message: 'Bu email allaqachon ro\'yxatdan o\'tgan' });
        }

        const hash = await bcrypt.hash(password, 10);
        const result = await execute(
            'INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)',
            [full_name, email, hash]
        );

        const newUser = { id: result.insertId, full_name, email, role: 'customer', seller_status: 'none' };
        res.status(201).json({
            token: generateToken({ ...newUser, password_hash: hash }),
            user: publicUser(newUser)
        });
    } catch (err) {
        next(err);
    }
}

// POST /api/auth/login
async function login(req, res, next) {
    try {
        const { email, password } = req.body;
        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
            return res.status(400).json({ message: 'Email va parolni kiriting' });
        }
        // temp_expired: muddati o'tgan vaqtinchalik parol (yoki muddat yozilmagan). DB vaqti bilan
        const rows = await execute(
            `SELECT id, full_name, email, password_hash, role, seller_status, must_change_password, shop_name,
                    (must_change_password = 1 AND (temp_password_expires_at IS NULL OR temp_password_expires_at < NOW())) AS temp_expired
             FROM users WHERE email = ?`,
            [email]
        );
        const user = rows[0];
        const match = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
        if (!user) {
            return res.status(401).json({ message: 'Email yoki parol noto\'g\'ri' });
        }
        // Muddati o'tgan vaqtinchalik parol xato parol kabi rad etiladi (token berilmaydi)
        if (!match || Number(user.temp_expired) === 1) {
            return res.status(401).json({ message: 'Email yoki parol noto\'g\'ri' });
        }
        res.json({ token: generateToken(user), user: publicUser(user) });
    } catch (err) {
        next(err);
    }
}

// GET /api/auth/me - bazadagi eng yangi rol va holat bilan yangi token
// (admin ariza tasdiqlagach, foydalanuvchi qayta login qilmasdan sotuvchi bo'ladi)
async function me(req, res, next) {
    try {
        // password_hash faqat token izi (pv) uchun o'qiladi, javobga chiqmaydi
        const rows = await execute(
            'SELECT id, full_name, email, password_hash, role, seller_status, must_change_password, shop_name FROM users WHERE id = ?',
            [req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        // Profil sahifasi uchun buyurtmalar soni (user tuzilmasi o'zgarmaydi)
        const cnt = await execute('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [req.user.id]);
        // Sessiya 30 kundan oshgan bo'lsa yangi token berilmaydi (eski token o'z muddatida tugaydi)
        const withinLimit = Math.floor(Date.now() / 1000) - req.user.at < MAX_SESSION_SECONDS;
        res.json({
            ...(withinLimit ? { token: generateToken(rows[0], req.user.at) } : {}),
            user: publicUser(rows[0]),
            orders_count: Number(cnt[0].n)
        });
    } catch (err) {
        next(err);
    }
}

const SHOP_NAME_MIN = 3;
const SHOP_NAME_MAX = 60;

// shop_name tekshiruvi: { value: string|null } yoki { error }. Bo'sh/null -> NULL (tozalash)
function parseShopName(raw) {
    if (raw === null) return { value: null };
    if (typeof raw !== 'string') return { error: 'Do\'kon nomi matn bo\'lishi kerak' };
    const v = raw.trim();
    if (v === '') return { value: null };
    if (/[\u0000-\u001f\u007f]/.test(v)) return { error: 'Do\'kon nomida boshqaruv belgilari bo\'lmasligi kerak' };
    if (v.length < SHOP_NAME_MIN || v.length > SHOP_NAME_MAX) {
        return { error: `Do'kon nomi ${SHOP_NAME_MIN}-${SHOP_NAME_MAX} belgi bo'lishi kerak` };
    }
    return { value: v };
}

// PUT /api/auth/profile - ism va (tasdiqlangan sotuvchi/admin uchun) do'kon nomini o'zgartirish
async function updateProfile(req, res, next) {
    try {
        const body = req.body || {};
        const hasShop = body.shop_name !== undefined;
        const hasName = body.full_name !== undefined || !hasShop; // faqat do'kon nomi yuborilsa ism talab qilinmaydi

        const sets = [];
        const params = [];
        if (hasName) {
            const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
            if (!fullName) {
                return res.status(400).json({ message: 'Ism bo\'sh bo\'lmasligi kerak' });
            }
            if (fullName.length > 100) {
                return res.status(400).json({ message: 'Ism 100 belgidan oshmasligi kerak' });
            }
            sets.push('full_name = ?');
            params.push(fullName);
        }
        if (hasShop) {
            // Huquq bazadagi HOZIRGI holat bo'yicha: tasdiqlangan sotuvchi yoki admin
            const cur = await execute('SELECT role, seller_status FROM users WHERE id = ?', [req.user.id]);
            const u = cur[0];
            if (!u) return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
            const allowed = u.role === 'admin' || (u.role === 'seller' && u.seller_status === 'approved');
            if (!allowed) {
                return res.status(403).json({ message: 'Do\'kon nomini faqat tasdiqlangan sotuvchi o\'zgartira oladi' });
            }
            const { error, value } = parseShopName(body.shop_name);
            if (error) return res.status(400).json({ message: error });
            sets.push('shop_name = ?');
            params.push(value);
        }
        params.push(req.user.id);
        await execute(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
        const rows = await execute(
            'SELECT id, full_name, email, role, seller_status, shop_name FROM users WHERE id = ?',
            [req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        res.json({ message: hasName ? 'Ism yangilandi' : 'Do\'kon nomi yangilandi', user: publicUser(rows[0]) });
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/password - parolni o'zgartirish (eski parol tekshiriladi)
async function changePassword(req, res, next) {
    try {
        const { old_password, new_password } = req.body;
        if (typeof old_password !== 'string' || typeof new_password !== 'string' || !old_password || !new_password) {
            return res.status(400).json({ message: 'Eski va yangi parolni kiriting' });
        }
        if (new_password.length < MIN_PASSWORD_LENGTH) {
            return res.status(400).json({ message: `Yangi parol kamida ${MIN_PASSWORD_LENGTH} belgidan iborat bo'lsin` });
        }
        // bcrypt 72 baytdan keyingisini e'tiborsiz qoldiradi
        if (Buffer.byteLength(new_password, 'utf8') > MAX_PASSWORD_BYTES) {
            return res.status(400).json({ message: 'Yangi parol 72 baytdan oshmasligi kerak' });
        }
        if (new_password === old_password) {
            return res.status(400).json({ message: 'Yangi parol eski paroldan farq qilishi kerak' });
        }
        const rows = await execute(
            'SELECT id, role, password_hash FROM users WHERE id = ?',
            [req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        const match = await bcrypt.compare(old_password, rows[0].password_hash);
        if (!match) {
            // 400 (401 emas): frontend 401 da avtomatik logout qiladi
            return res.status(400).json({ message: 'Eski parol noto\'g\'ri' });
        }
        const hash = await bcrypt.hash(new_password, 10);
        // Vaqtinchalik parol bo'lsa ham shu yerda bekor qilinadi (bitta UPDATE)
        // Muddat ham tozalanadi (NULL: vaqtinchalik parol yo'q)
        await execute(
            'UPDATE users SET password_hash = ?, must_change_password = 0, temp_password_expires_at = NULL WHERE id = ?',
            [hash, req.user.id]
        );
        // Eski tokenlar bekor bo'ldi; joriy sessiya uchun yangi token beramiz
        const token = generateToken({ id: rows[0].id, role: rows[0].role, password_hash: hash });
        res.json({ message: 'Parol o\'zgartirildi', token });
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/become-seller - sotuvchilikka ariza (rol O'ZGARMAYDI, admin tasdiqlashi kerak)
async function becomeSeller(req, res, next) {
    try {
        const rows = await execute(
            'SELECT id, full_name, email, role, seller_status FROM users WHERE id = ?',
            [req.user.id]
        );
        const user = rows[0];
        if (!user) {
            return res.status(404).json({ message: 'Foydalanuvchi topilmadi' });
        }
        if (user.role !== 'customer') {
            return res.status(400).json({ message: 'Siz allaqachon sotuvchi yoki adminsiz' });
        }
        if (user.seller_status === 'pending') {
            return res.status(400).json({ message: 'Arizangiz yuborilgan va ko\'rib chiqilmoqda' });
        }
        if (user.seller_status === 'rejected') {
            return res.status(400).json({ message: 'Arizangiz rad etilgan. Admin bilan bog\'laning' });
        }
        await execute("UPDATE users SET seller_status = 'pending' WHERE id = ?", [user.id]);
        user.seller_status = 'pending';
        res.json({
            message: 'Ariza yuborildi. Admin tasdiqlagach mahsulot qo\'sha olasiz.',
            user: publicUser(user)
        });
    } catch (err) {
        next(err);
    }
}

// GET /api/auth/seller-requests (faqat admin)
async function listSellerRequests(req, res, next) {
    try {
        const rows = await execute(
            "SELECT id, full_name, email, created_at FROM users WHERE seller_status = 'pending' ORDER BY created_at"
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/seller-requests/:id/approve va /reject (faqat admin)
function decideSeller(approve) {
    return async (req, res, next) => {
        try {
            const sql = approve
                ? "UPDATE users SET role = 'seller', seller_status = 'approved' WHERE id = ? AND role = 'customer' AND seller_status = 'pending'"
                : "UPDATE users SET seller_status = 'rejected' WHERE id = ? AND role = 'customer' AND seller_status = 'pending'";
            const result = await execute(sql, [req.params.id]);
            if (result.affectedRows === 0) {
                return res.status(404).json({ message: 'Ariza topilmadi yoki allaqachon ko\'rib chiqilgan' });
            }
            res.json({ message: approve ? 'Sotuvchi tasdiqlandi' : 'Ariza rad etildi' });
        } catch (err) {
            next(err);
        }
    };
}

// Parol tiklash so'rovi uchun oddiy email tekshiruvi
const RESET_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FORGOT_MESSAGE = "So'rov qabul qilindi. Admin siz bilan bog'lanadi.";

// POST /api/auth/forgot-request { email } (ommaviy, rate limit bilan)
// Foydalanuvchi bor-yo'qligidan qat'i nazar bir xil javob (202). Admin akkauntlar uchun so'rov yozilmaydi.
// Bir email uchun ochiq so'rov bo'lsa yangisi yaratilmaydi.
async function forgotRequest(req, res, next) {
    try {
        const email = req.body && req.body.email;
        if (typeof email !== 'string' || email.length === 0 || email.length > 190 || !RESET_EMAIL_RE.test(email)) {
            return res.status(400).json({ message: "Email noto'g'ri" });
        }
        const users = await execute('SELECT id, role FROM users WHERE email = ?', [email]);
        const user = users[0];
        if (!user || user.role !== 'admin') {
            const open = await execute(
                "SELECT id FROM password_reset_requests WHERE email = ? AND status = 'open' LIMIT 1",
                [email]
            );
            if (open.length === 0) {
                await execute(
                    'INSERT INTO password_reset_requests (email, user_id) VALUES (?, ?)',
                    [email, user ? user.id : null]
                );
            }
        } else {
            // Vaqt farqi bilan admin akkauntni aniqlab bo'lmasligi uchun xuddi shu miqdorda so'rov bajariladi
            await execute(
                "SELECT id FROM password_reset_requests WHERE email = ? AND status = 'open' LIMIT 1",
                [email]
            );
        }
        res.status(202).json({ message: FORGOT_MESSAGE });
    } catch (err) {
        next(err);
    }
}

// GET /api/auth/reset-requests (faqat admin): ochiq so'rovlar, eng yangisi birinchi
async function listResetRequests(req, res, next) {
    try {
        const rows = await execute(
            `SELECT r.id, r.email, u.full_name, r.user_id, r.created_at
             FROM password_reset_requests r LEFT JOIN users u ON u.id = r.user_id
             WHERE r.status = 'open'
             ORDER BY r.created_at DESC, r.id DESC
             LIMIT 100`
        );
        res.json(rows.map((r) => ({ ...r, full_name: r.full_name || null })));
    } catch (err) {
        next(err);
    }
}

// PUT /api/auth/reset-requests/:id/done (faqat admin)
async function markResetDone(req, res, next) {
    try {
        const raw = String(req.params.id);
        const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : 0;
        if (id < 1) return res.status(400).json({ message: "Noto'g'ri so'rov ID" });
        const result = await execute(
            "UPDATE password_reset_requests SET status = 'done', handled_at = NOW() WHERE id = ? AND status = 'open'",
            [id]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "So'rov topilmadi yoki allaqachon yopilgan" });
        }
        res.json({ message: "So'rov yopildi" });
    } catch (err) {
        next(err);
    }
}

module.exports = {
    forgotRequest, listResetRequests, markResetDone,
    register, login, me, updateProfile, changePassword, becomeSeller, listSellerRequests,
    approveSeller: decideSeller(true),
    rejectSeller: decideSeller(false)
};
