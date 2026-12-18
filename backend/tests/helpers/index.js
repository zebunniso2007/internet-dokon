// Testlar uchun umumiy yordamchilar.
// Hamma yaratilgan ma'lumot "wave_test_" bilan boshlanadi va fayl oxirida o'chiriladi.

// XAVFSIZLIK: testlar haqiqiy (production yoki asosiy) bazaga tegmasligi kerak.
// Shart bajarilmasa, hech qanday so'rov yuborilmasdan jarayon to'xtaydi.
const dbNameRaw = process.env.DB_NAME || '';
if (process.env.NODE_ENV === 'production' || !dbNameRaw.endsWith('_test')) {
    if (process.env.NODE_ENV === 'production') {
        console.error("XATO: testlar NODE_ENV=production muhitida ishga tushirilmaydi.");
    }
    console.error(`XATO: testlar faqat nomi '_test' bilan tugaydigan baza bilan ishlaydi. Hozirgi DB_NAME: ${dbNameRaw || "(o'rnatilmagan)"}`);
    process.exit(1);
}

// So'rovlar logi testlarda o'chiq (chiqish toza bo'lsin)
process.env.REQUEST_LOG = '0';

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { initDB, execute } = require('../../src/config/db');
const app = require('../../src/app');

function rnd() {
    return crypto.randomBytes(6).toString('hex');
}

// Har test fayli alohida jarayonda ishlaydi va o'z noyob prefiksiga ega:
// "wave_test_<tasodifiy>_". Shunda parallel fayllar bir-birining ma'lumotini o'chirmaydi.
const PREFIX = `wave_test_${rnd()}_`;
const PASSWORD = 'wave_test_Parol123';
// Buyurtma uchun majburiy yetkazib berish ma'lumoti (POST /api/orders)
const CONTACT = { phone: '+998901234567', address: 'Toshkent, Chilonzor 1-uy' };
// Mahsulot yaratish/yangilash uchun to'g'ri (majburiy qoidalarga mos) ma'lumot:
// tavsif 10+ belgi, rasm manzili bor, narx butun va 1000 dan kam emas.
// category_id har testda o'z kategoriyasidan qo'shiladi.
const PRODUCT_DEFAULTS = {
    description: 'Sinov uchun mahsulot tavsifi',
    price: 1500,
    image_url: 'https://example.test/rasm.png'
};
// SQL LIKE uchun: "_" belgisi maxsus, shuning uchun qochiriladi
const LIKE = PREFIX.replace(/_/g, '\\_') + '%';

// Haqiqiy app'ni tasodifiy portda ishga tushiradi
async function startServer() {
    await initDB();
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${server.address().port}`;

    // HTTP so'rov: { status, body }
    async function api(method, path, { token, body } = {}) {
        const headers = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const res = await fetch(base + path, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined
        });
        let data = null;
        try { data = await res.json(); } catch { data = null; }
        return { status: res.status, body: data };
    }

    return { server, base, api };
}

// Test fayli uchun kontekst: yaratgan narsalarni tozalaydi
function createContext() {
    const ctx = { api: null, server: null, userIds: [] };

    ctx.start = async () => {
        const s = await startServer();
        ctx.server = s.server;
        ctx.api = s.api;
    };

    // Foydalanuvchini to'g'ridan-to'g'ri bazaga yozadi (rol berish uchun), keyin login qiladi
    ctx.makeUser = async ({ role = 'customer', sellerStatus = 'none', password = PASSWORD, fullName } = {}) => {
        const email = `${PREFIX}${rnd()}@example.test`;
        const name = fullName || `${PREFIX}${rnd()}`;
        const hash = await bcrypt.hash(password, 4);
        const r = await execute(
            'INSERT INTO users (full_name, email, password_hash, role, seller_status) VALUES (?, ?, ?, ?, ?)',
            [name, email, hash, role, sellerStatus]
        );
        ctx.userIds.push(r.insertId);
        const login = await ctx.api('POST', '/api/auth/login', { body: { email, password } });
        if (login.status !== 200) throw new Error('makeUser: login ishlamadi: ' + login.status);
        return { id: r.insertId, email, password, fullName: name, token: login.body.token };
    };

    ctx.makeCategory = async () => {
        const name = `${PREFIX}kat_${rnd()}`;
        const r = await execute('INSERT INTO categories (name) VALUES (?)', [name]);
        return { id: r.insertId, name };
    };

    // Mahsulotni bazaga to'g'ridan-to'g'ri yozadi
    ctx.makeProduct = async (seller, { price = 10, stock = 5, categoryId = null } = {}) => {
        const name = `${PREFIX}mahsulot_${rnd()}`;
        const r = await execute(
            'INSERT INTO products (name, description, price, stock_qty, category_id, image_url, seller_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [name, PRODUCT_DEFAULTS.description, price, stock, categoryId, PRODUCT_DEFAULTS.image_url, seller.id]
        );
        return { id: r.insertId, name, price, stock };
    };

    // Mijoz savatiga qo'shib buyurtma beradi, order_id qaytaradi
    ctx.makeOrder = async (customer, items) => {
        for (const it of items) {
            const a = await ctx.api('POST', '/api/cart', {
                token: customer.token, body: { product_id: it.productId, quantity: it.quantity }
            });
            if (a.status !== 201) throw new Error('makeOrder: savatga qo\'shilmadi: ' + a.status);
        }
        const o = await ctx.api('POST', '/api/orders', { token: customer.token, body: CONTACT });
        if (o.status !== 201) throw new Error('makeOrder: buyurtma yaratilmadi: ' + o.status);
        return o.body.order_id;
    };

    // FK tartibida tozalash: faqat wave_test_ ma'lumoti (parametrli SQL)
    const cleanupOnce = async () => {
        await execute('DELETE FROM password_reset_requests WHERE email LIKE ?', [LIKE]);
        await execute(
            `DELETE oi FROM order_items oi
             JOIN orders o ON o.id = oi.order_id
             JOIN users u ON u.id = o.user_id
             WHERE u.email LIKE ?`, [LIKE]
        );
        await execute(
            `DELETE oi FROM order_items oi
             JOIN products p ON p.id = oi.product_id
             WHERE p.name LIKE ?`, [LIKE]
        );
        await execute(
            'DELETE o FROM orders o JOIN users u ON u.id = o.user_id WHERE u.email LIKE ?', [LIKE]
        );
        await execute(
            'DELETE c FROM cart_items c JOIN users u ON u.id = c.user_id WHERE u.email LIKE ?', [LIKE]
        );
        await execute(
            'DELETE c FROM cart_items c JOIN products p ON p.id = c.product_id WHERE p.name LIKE ?', [LIKE]
        );
        await execute('DELETE FROM products WHERE name LIKE ?', [LIKE]);
        await execute('DELETE FROM users WHERE email LIKE ?', [LIKE]);
        await execute('DELETE FROM categories WHERE name LIKE ?', [LIKE]);
    };
    // Parallel test fayllari bir vaqtda tozalaganda deadlock bo'lishi mumkin: qayta uriniladi
    ctx.cleanup = async () => {
        for (let attempt = 1; ; attempt++) {
            try { return await cleanupOnce(); } catch (err) {
                if (err.code !== 'ER_LOCK_DEADLOCK' || attempt >= 5) throw err;
                await new Promise((r) => setTimeout(r, 50 * attempt));
            }
        }
    };

    ctx.stop = async () => {
        try {
            await ctx.cleanup();
        } finally {
            if (ctx.server) await new Promise((r) => ctx.server.close(r));
        }
    };

    return ctx;
}

module.exports = { PREFIX, PASSWORD, CONTACT, PRODUCT_DEFAULTS, rnd, createContext };
