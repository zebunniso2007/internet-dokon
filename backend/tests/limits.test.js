// Savat UNIQUE/upsert, register va parol limiteri, /me sessiya muddati
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createContext, PREFIX, rnd } = require('./helpers');
const { execute } = require('../src/config/db');
const { registerLimit, passwordLimit, resetAllRateLimits } = require('../src/middleware/rateLimit');

const ctx = createContext();
before(() => ctx.start());
after(() => ctx.stop());

test('savat: parallel qo\'shishda ham bitta qator, miqdor ombordan oshmaydi', async () => {
    const seller = await ctx.makeUser({ role: 'seller' });
    const buyer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 5 });
    await Promise.all(Array.from({ length: 6 }, () =>
        ctx.api('POST', '/api/cart', { token: buyer.token, body: { product_id: p.id, quantity: 1 } })));
    const rows = await execute('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?', [buyer.id, p.id]);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].quantity <= 5);
    await execute('DELETE FROM cart_items WHERE user_id = ?', [buyer.id]);
});

test('savat: bazada takroriy (user, mahsulot) qator qo\'shib bo\'lmaydi', async () => {
    const seller = await ctx.makeUser({ role: 'seller' });
    const buyer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller);
    await execute('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, 1)', [buyer.id, p.id]);
    await assert.rejects(execute('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, 1)', [buyer.id, p.id]));
    await execute('DELETE FROM cart_items WHERE user_id = ?', [buyer.id]);
});

test('register limiti: chegaradan keyin 429', async () => {
    resetAllRateLimits();
    const emails = [];
    const old = registerLimit.settings.max;
    registerLimit.settings.max = 2;
    try {
        const codes = [];
        for (let i = 0; i < 3; i++) {
            const email = `${PREFIX}${rnd()}@example.test`;
            emails.push(email);
            const r = await ctx.api('POST', '/api/auth/register', { body: {
                full_name: `${PREFIX}lim`, email, password: 'wave_test_Parol123' } });
            codes.push(r.status);
        }
        assert.deepEqual(codes, [201, 201, 429]);
    } finally {
        registerLimit.settings.max = old;
        resetAllRateLimits();
        for (const e of emails) await execute('DELETE FROM users WHERE email = ?', [e]);
    }
});

test('parol almashtirish limiti: chegaradan keyin 429', async () => {
    resetAllRateLimits();
    const u = await ctx.makeUser();
    const old = passwordLimit.settings.max;
    passwordLimit.settings.max = 2;
    try {
        const codes = [];
        for (let i = 0; i < 3; i++) {
            const r = await ctx.api('PUT', '/api/auth/password', { token: u.token, body: { old_password: 'xato_parol', new_password: 'yangi_parol_1' } });
            codes.push(r.status);
        }
        assert.equal(codes[2], 429);
        assert.notEqual(codes[0], 429);
    } finally {
        passwordLimit.settings.max = old;
        resetAllRateLimits();
    }
});

test('/me: sessiya 30 kundan oshsa yangi token berilmaydi, yangi bo\'lsa beriladi va "at" saqlanadi', async () => {
    const u = await ctx.makeUser();
    const fresh = await ctx.api('GET', '/api/auth/me', { token: u.token });
    assert.ok(fresh.body.token);
    const at0 = jwt.decode(u.token).at;
    assert.equal(jwt.decode(fresh.body.token).at, at0);

    const { id, role, pv } = jwt.decode(u.token);
    const old = jwt.sign({ id, role, pv, at: at0 - 31 * 24 * 3600 },
        process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const r = await ctx.api('GET', '/api/auth/me', { token: old });
    assert.equal(r.status, 200);
    assert.equal(r.body.token, undefined);
    assert.ok(r.body.user);
});

test('login limiti: IPv6 manzillar /64 bo\'yicha guruhlanadi', () => {
    const { normalizeIp } = require('../src/middleware/loginRateLimit');
    assert.equal(normalizeIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), normalizeIp('2001:DB8:1:2::1'));
    assert.notEqual(normalizeIp('2001:db8:1:2::1'), normalizeIp('2001:db8:1:3::1'));
    assert.equal(normalizeIp('127.0.0.1'), '127.0.0.1');
    assert.equal(normalizeIp('::ffff:1.2.3.4'), '::ffff:1.2.3.4');
});

test('login limiti: bitta IP dan har xil emailga urinishlar umumiy chegaradan keyin 429', async () => {
    const { resetLoginAttempts, settings } = require('../src/middleware/loginRateLimit');
    resetLoginAttempts();
    const old = settings.ipMaxFailures;
    settings.ipMaxFailures = 3;
    try {
        const codes = [];
        for (let i = 0; i < 4; i++) {
            const r = await ctx.api('POST', '/api/auth/login', { body: { email: `${PREFIX}yoq${i}@example.test`, password: 'xato_parol' } });
            codes.push(r.status);
        }
        assert.deepEqual(codes, [401, 401, 401, 429]);
    } finally {
        settings.ipMaxFailures = old;
        resetLoginAttempts();
    }
});

test('GET /products (massiv shakli) 500 qatordan oshmaydi', async () => {
    const r = await ctx.api('GET', '/api/products');
    assert.ok(Array.isArray(r.body));
    assert.ok(r.body.length <= 500);
});
