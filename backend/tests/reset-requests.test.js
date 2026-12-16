// Parol tiklash so'rovlari, parol uzunligi (kamida 8) va admin buyurtmalaridagi items
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createContext, PREFIX, PASSWORD, rnd } = require('./helpers');
const { execute, withTransaction } = require('../src/config/db');
const { resetAllRateLimits } = require('../src/middleware/rateLimit');

const ctx = createContext();
let admin, customer, seller;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    customer = await ctx.makeUser();
    seller = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
});
after(() => ctx.stop());
beforeEach(() => resetAllRateLimits());

const forgot = (email) => ctx.api('POST', '/api/auth/forgot-request', { body: { email } });
const ghostEmail = () => `${PREFIX}${rnd()}@example.test`;
const dbRequests = (email) => execute('SELECT * FROM password_reset_requests WHERE email = ?', [email]);

// ---------- Parol uzunligi ----------

test('register: 7 belgili parol 400 (o\'zbekcha xabar), 8 belgili 201', async () => {
    const email = ghostEmail();
    const bad = await ctx.api('POST', '/api/auth/register', { body: { full_name: `${PREFIX}a`, email, password: '1234567' } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.message, /kamida 8 belgi/);
    const ok = await ctx.api('POST', '/api/auth/register', { body: { full_name: `${PREFIX}a`, email, password: '12345678' } });
    assert.equal(ok.status, 201);
    const [u] = await execute('SELECT id FROM users WHERE email = ?', [email]);
    ctx.userIds.push(u.id);
});

test('PUT /auth/password: yangi parol 7 belgi 400, 8 belgi 200', async () => {
    const u = await ctx.makeUser();
    const put = (np) => ctx.api('PUT', '/api/auth/password', { token: u.token, body: { old_password: u.password, new_password: np } });
    const bad = await put('abcdefg');
    assert.equal(bad.status, 400);
    assert.match(bad.body.message, /kamida 8 belgi/);
    assert.equal((await put('abcdefgh')).status, 200);
});

test('login: eski 6-7 belgili parol bilan kirish ishlaydi', async () => {
    const email = ghostEmail();
    const hash = await bcrypt.hash('abc123', 4);
    const r = await execute('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)', [`${PREFIX}eski`, email, hash]);
    ctx.userIds.push(r.insertId);
    const l = await ctx.api('POST', '/api/auth/login', { body: { email, password: 'abc123' } });
    assert.equal(l.status, 200);
    assert.ok(l.body.token);
});

// ---------- forgot-request ----------

test('forgot-request: mavjud, mavjud emas va admin emaili uchun bir xil 202 javob', async () => {
    const a = await forgot(customer.email);
    const b = await forgot(ghostEmail());
    const c = await forgot(admin.email);
    for (const r of [a, b, c]) {
        assert.equal(r.status, 202);
        assert.deepEqual(r.body, { message: "So'rov qabul qilindi. Admin siz bilan bog'lanadi." });
    }
    // Mavjud foydalanuvchi: user_id yoziladi; admin: so'rov yozilmaydi
    const rows = await dbRequests(customer.email);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].user_id, customer.id);
    assert.equal(rows[0].status, 'open');
    assert.equal((await dbRequests(admin.email)).length, 0);
});

test('forgot-request: mavjud bo\'lmagan email uchun user_id NULL bilan yoziladi', async () => {
    const e = ghostEmail();
    assert.equal((await forgot(e)).status, 202);
    const rows = await dbRequests(e);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].user_id, null);
});

test('forgot-request: ochiq so\'rov bor bo\'lsa dublikat yaratilmaydi', async () => {
    const u = await ctx.makeUser();
    assert.equal((await forgot(u.email)).status, 202);
    assert.equal((await forgot(u.email)).status, 202);
    assert.equal((await dbRequests(u.email)).length, 1);
});

test('forgot-request: noto\'g\'ri email, massiv, obyekt, injection 400', async () => {
    const bad = [
        undefined, null, '', 'abc', 'a@b', 'a b@c.d', 123, true, ['a@b.c'], { email: 'a@b.c' },
        { $ne: 1 }, `${'a'.repeat(186)}@b.cd`, "x' OR '1'='1@a.b' --"
    ];
    for (const email of bad) {
        resetAllRateLimits(); // IP limiti (5/soat) sinovga xalaqit bermasin
        const r = await ctx.api('POST', '/api/auth/forgot-request', { body: { email } });
        assert.equal(r.status, 400, JSON.stringify(email));
    }
    resetAllRateLimits();
    const noBody = await ctx.api('POST', '/api/auth/forgot-request', { body: {} });
    assert.equal(noBody.status, 400);
    const [{ n }] = await execute("SELECT COUNT(*) AS n FROM password_reset_requests WHERE email LIKE ?", ["%' OR%"]);
    assert.equal(Number(n), 0);
});

test('forgot-request: bir email uchun soatiga 3 ta, keyin 429', async () => {
    const e = ghostEmail();
    for (let i = 0; i < 3; i++) assert.equal((await forgot(e)).status, 202);
    const r = await forgot(e);
    assert.equal(r.status, 429);
    assert.ok(r.body.message);
    // Boshqa email hali ishlaydi
    assert.equal((await forgot(ghostEmail())).status, 202);
});

test('forgot-request: IP bo\'yicha soatiga 5 ta, keyin 429', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await forgot(ghostEmail())).status, 202);
    assert.equal((await forgot(ghostEmail())).status, 429);
});

// ---------- admin navbati ----------

test('GET /auth/reset-requests: 401 / 403 / admin ko\'radi', async () => {
    assert.equal((await ctx.api('GET', '/api/auth/reset-requests')).status, 401);
    assert.equal((await ctx.api('GET', '/api/auth/reset-requests', { token: customer.token })).status, 403);
    assert.equal((await ctx.api('GET', '/api/auth/reset-requests', { token: seller.token })).status, 403);
    assert.equal((await ctx.api('PUT', '/api/auth/reset-requests/1/done')).status, 401);
    assert.equal((await ctx.api('PUT', '/api/auth/reset-requests/1/done', { token: customer.token })).status, 403);
});

test('GET /auth/reset-requests: shakli, eng yangisi birinchi, maxfiy maydon yo\'q', async () => {
    const u = await ctx.makeUser({ fullName: `${PREFIX}Ali Valiyev` });
    const ghost = ghostEmail();
    await forgot(u.email);
    await forgot(ghost);
    await execute("UPDATE password_reset_requests SET created_at = created_at - INTERVAL 1 HOUR WHERE email = ?", [u.email]);
    const r = await ctx.api('GET', '/api/auth/reset-requests', { token: admin.token });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body) && r.body.length <= 100);
    const iu = r.body.findIndex((x) => x.email === u.email);
    const ig = r.body.findIndex((x) => x.email === ghost);
    assert.ok(iu >= 0 && ig >= 0);
    assert.ok(ig < iu, 'eng yangisi birinchi');
    assert.deepEqual(Object.keys(r.body[iu]).sort(), ['created_at', 'email', 'full_name', 'id', 'user_id']);
    assert.equal(r.body[iu].full_name, `${PREFIX}Ali Valiyev`);
    assert.equal(r.body[iu].user_id, u.id);
    assert.equal(r.body[ig].full_name, null);
    assert.equal(r.body[ig].user_id, null);
    assert.ok(!JSON.stringify(r.body).includes('password_hash'));
});

test('PUT /auth/reset-requests/:id/done: yopadi; qayta 404; noto\'g\'ri id 400/404', async () => {
    const e = ghostEmail();
    await forgot(e);
    const [row] = await dbRequests(e);
    const d = await ctx.api('PUT', `/api/auth/reset-requests/${row.id}/done`, { token: admin.token });
    assert.equal(d.status, 200);
    const [after1] = await dbRequests(e);
    assert.equal(after1.status, 'done');
    assert.ok(after1.handled_at);
    assert.equal((await ctx.api('PUT', `/api/auth/reset-requests/${row.id}/done`, { token: admin.token })).status, 404);
    const list = await ctx.api('GET', '/api/auth/reset-requests', { token: admin.token });
    assert.ok(!list.body.some((x) => x.id === row.id));
    for (const bad of ['abc', '1%20OR%201=1', '0', '-1', '1.5']) {
        const r = await ctx.api('PUT', `/api/auth/reset-requests/${bad}/done`, { token: admin.token });
        assert.ok([400, 404].includes(r.status), `${bad} -> ${r.status}`);
    }
    // Yopilgach shu email uchun yangi so'rov ochish mumkin
    assert.equal((await forgot(e)).status, 202);
    assert.equal((await dbRequests(e)).filter((x) => x.status === 'open').length, 1);
});

test('temp-password berilganda shu foydalanuvchining ochiq so\'rovlari avtomatik yopiladi', async () => {
    const u = await ctx.makeUser();
    const other = await ctx.makeUser();
    await forgot(u.email);
    await forgot(other.email);
    const t = await ctx.api('POST', `/api/auth/users/${u.id}/temp-password`, { token: admin.token });
    assert.equal(t.status, 200);
    assert.equal((await dbRequests(u.email))[0].status, 'done');
    assert.equal((await dbRequests(other.email))[0].status, 'open');
});

test('forgot-request ommaviy: must_change_password gate ta\'sir qilmaydi (tokensiz ishlaydi)', async () => {
    const r = await forgot(ghostEmail());
    assert.equal(r.status, 202);
});

// ---------- Admin buyurtmalari: items ----------

test('GET /orders (admin): har buyurtmada items [{product_id,name,quantity,price}]', async () => {
    const s = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    const c = await ctx.makeUser();
    const p1 = await ctx.makeProduct(s, { price: 12.5, stock: 10 });
    const p2 = await ctx.makeProduct(s, { price: 3, stock: 10 });
    const orderId = await ctx.makeOrder(c, [{ productId: p1.id, quantity: 2 }, { productId: p2.id, quantity: 1 }]);

    const list = await ctx.api('GET', '/api/orders', { token: admin.token });
    assert.equal(list.status, 200);
    const o = list.body.find((x) => x.id === orderId);
    assert.ok(o);
    assert.equal(o.items.length, 2);
    assert.deepEqual(Object.keys(o.items[0]).sort(), ['name', 'price', 'product_id', 'quantity']);
    const i1 = o.items.find((i) => i.product_id === p1.id);
    assert.equal(i1.name, p1.name);
    assert.equal(i1.quantity, 2);
    assert.equal(Number(i1.price), 12.5);

    // Mijoz o'z buyurtmalarida items ko'radi
    const my = await ctx.api('GET', '/api/orders/my', { token: c.token });
    assert.equal(my.body.find((x) => x.id === orderId).items.length, 2);

    // Sotuvchi ko'rinishi: faqat o'z qatorlari, mijoz emaili yo'q (maxfiylik buzilmagan)
    const other = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    const sl = await ctx.api('GET', '/api/orders/seller', { token: other.token });
    assert.equal(sl.body.filter((r) => r.order_id === orderId).length, 0);
    const own = await ctx.api('GET', '/api/orders/seller', { token: s.token });
    const rows = own.body.filter((r) => r.order_id === orderId);
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => !('email' in r) && r.product_name));
});

test('GET /orders (admin): o\'chirilgan mahsulot nomi o\'rniga "(o\'chirilgan mahsulot)"', async () => {
    const s = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    const c = await ctx.makeUser();
    const p = await ctx.makeProduct(s, { stock: 5 });
    const orderId = await ctx.makeOrder(c, [{ productId: p.id, quantity: 1 }]);
    // FK vaqtincha o'chirilib mahsulot o'chiriladi (haqiqiy hayotda FK buni to'sadi; himoya tekshiruvi)
    await withTransaction(async (conn) => {
        await conn.query('SET FOREIGN_KEY_CHECKS = 0');
        await conn.query('DELETE FROM products WHERE id = ?', [p.id]);
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    });
    const list = await ctx.api('GET', '/api/orders', { token: admin.token });
    const o = list.body.find((x) => x.id === orderId);
    assert.equal(o.items[0].name, "(o'chirilgan mahsulot)");
});
