// WP-5: admin vaqtinchalik parol beradi, foydalanuvchi keyingi kirishda almashtiradi
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createContext, PASSWORD } = require('./helpers');
const { execute } = require('../src/config/db');
const { tempPasswordLimit, resetAllRateLimits } = require('../src/middleware/rateLimit');

const ctx = createContext();
let admin, admin2;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    admin2 = await ctx.makeUser({ role: 'admin' });
});
after(() => ctx.stop());

// Admin nomidan foydalanuvchiga vaqtinchalik parol berish
function issue(actor, target) {
    return ctx.api('POST', `/api/auth/users/${target.id}/temp-password`, { token: actor.token });
}

function login(u, password) {
    return ctx.api('POST', '/api/auth/login', { body: { email: u.email, password } });
}

// Bazadagi parol holati (test uchun to'g'ridan-to'g'ri o'qiladi)
async function dbState(id) {
    const [row] = await execute('SELECT password_hash, must_change_password FROM users WHERE id = ?', [id]);
    return row;
}

const TEMP_ALPHABET_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789]{10}$/;

test('admin vaqtinchalik parol beradi: 10 belgi, faqat hash saqlanadi, flag o\'rnatiladi, audit qatori', async () => {
    const u = await ctx.makeUser();
    const logs = [];
    const orig = console.log;
    console.log = (...args) => logs.push(args.join(' '));
    let r;
    try {
        r = await issue(admin, u);
    } finally {
        console.log = orig;
    }
    assert.equal(r.status, 200);
    assert.equal(typeof r.body.message, 'string');
    const temp = r.body.temp_password;
    assert.match(temp, TEMP_ALPHABET_RE);

    const row = await dbState(u.id);
    assert.equal(row.must_change_password, 1);
    assert.notEqual(row.password_hash, temp);
    assert.ok(row.password_hash.startsWith('$2'));
    assert.ok(await bcrypt.compare(temp, row.password_hash));

    // Audit: admin ID va maqsad ID bor; parol ham, email ham yo'q
    const audit = logs.filter((l) => l.includes('[AUDIT]'));
    assert.equal(audit.length, 1);
    assert.ok(audit[0].includes(`admin_id=${admin.id}`));
    assert.ok(audit[0].includes(`user_id=${u.id}`));
    assert.ok(!logs.some((l) => l.includes(temp)));
    assert.ok(!logs.some((l) => l.includes(u.email)));
});

test('vaqtinchalik parol bilan kirish: must_change_password=true; eski parol va eski tokenlar ishlamaydi', async () => {
    const u = await ctx.makeUser();
    const oldToken = u.token;
    const temp = (await issue(admin, u)).body.temp_password;

    const r = await login(u, temp);
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.equal(r.body.user.must_change_password, true);

    assert.equal((await login(u, PASSWORD)).status, 401);
    assert.equal((await ctx.api('GET', '/api/cart', { token: oldToken })).status, 401);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: oldToken })).status, 401);
});

test('majburiy almashtirish: himoyalangan yo\'llar 403 (code bilan), /me va /password ochiq', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    const { token } = (await login(u, temp)).body;

    const cart = await ctx.api('GET', '/api/cart', { token });
    assert.equal(cart.status, 403);
    assert.equal(cart.body.code, 'PASSWORD_CHANGE_REQUIRED');
    assert.equal(cart.body.message, "Avval yangi parol o'rnating");

    const orders = await ctx.api('GET', '/api/orders/my', { token });
    assert.equal(orders.status, 403);
    assert.equal(orders.body.code, 'PASSWORD_CHANGE_REQUIRED');

    const me = await ctx.api('GET', '/api/auth/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.must_change_password, true);

    // Yangi parol eski (vaqtinchalik) bilan bir xil bo'lsa rad etiladi
    const same = await ctx.api('PUT', '/api/auth/password', { token, body: { old_password: temp, new_password: temp } });
    assert.equal(same.status, 400);
    assert.equal((await dbState(u.id)).must_change_password, 1);
});

test('parol almashtirilgach: flag 0, himoyalangan yo\'llar ochiladi, yangi parol ishlaydi', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    const { token } = (await login(u, temp)).body;

    const newPassword = 'wave_test_Yangi123';
    const change = await ctx.api('PUT', '/api/auth/password', {
        token, body: { old_password: temp, new_password: newPassword }
    });
    assert.equal(change.status, 200);
    assert.ok(change.body.token);
    assert.equal((await dbState(u.id)).must_change_password, 0);

    // Yangi token bilan himoyalangan yo'l ochiq
    const cart = await ctx.api('GET', '/api/cart', { token: change.body.token });
    assert.equal(cart.status, 200);
    const me = await ctx.api('GET', '/api/auth/me', { token: change.body.token });
    assert.equal(me.body.user.must_change_password, false);

    // Almashtirishdan oldingi (vaqtinchalik) token bekor
    assert.equal((await ctx.api('GET', '/api/cart', { token })).status, 401);

    assert.equal((await login(u, newPassword)).body.user.must_change_password, false);
    assert.equal((await login(u, temp)).status, 401);
});

test('oddiy foydalanuvchi: yangi parol eski bilan bir xil bo\'lsa 400', async () => {
    const u = await ctx.makeUser();
    const r = await ctx.api('PUT', '/api/auth/password', {
        token: u.token, body: { old_password: PASSWORD, new_password: PASSWORD }
    });
    assert.equal(r.status, 400);
    assert.equal((await dbState(u.id)).must_change_password, 0);
});

test('admin o\'ziga yoki boshqa adminga berolmaydi; noto\'g\'ri ID 400; yo\'q foydalanuvchi 404', async () => {
    assert.equal((await issue(admin, admin)).status, 400);
    assert.equal((await issue(admin, admin2)).status, 400);
    assert.equal((await dbState(admin2.id)).must_change_password, 0);

    for (const bad of ['abc', '0', '1.5', '-3']) {
        const r = await ctx.api('POST', `/api/auth/users/${bad}/temp-password`, { token: admin.token });
        assert.equal(r.status, 400, `id=${bad}`);
    }
    const missing = await ctx.api('POST', '/api/auth/users/999999999/temp-password', { token: admin.token });
    assert.equal(missing.status, 404);
});

test('tokensiz 401; mijoz va sotuvchi 403, maqsad foydalanuvchi o\'zgarmaydi', async () => {
    const target = await ctx.makeUser();
    const customer = await ctx.makeUser();
    const seller = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    const url = `/api/auth/users/${target.id}/temp-password`;

    assert.equal((await ctx.api('POST', url)).status, 401);
    assert.equal((await ctx.api('POST', url, { token: customer.token })).status, 403);
    assert.equal((await ctx.api('POST', url, { token: seller.token })).status, 403);
    assert.equal((await dbState(target.id)).must_change_password, 0);
});

test('limit: admin bo\'yicha chegaradan keyin 429', async () => {
    resetAllRateLimits();
    const a = await ctx.makeUser({ role: 'admin' });
    const target = await ctx.makeUser();
    const old = tempPasswordLimit.settings.max;
    tempPasswordLimit.settings.max = 2;
    try {
        const codes = [];
        for (let i = 0; i < 3; i++) codes.push((await issue(a, target)).status);
        assert.deepEqual(codes, [200, 200, 429]);
    } finally {
        tempPasswordLimit.settings.max = old;
        resetAllRateLimits();
    }
});

// Muddat (temp_password_expires_at) ustidagi testlar. Muddatni DB vaqti bilan o'tkazamiz.
async function setExpiry(id, sqlExpr) {
    await execute(`UPDATE users SET temp_password_expires_at = ${sqlExpr} WHERE id = ?`, [id]);
}

async function expiryRow(id) {
    const [row] = await execute(
        'SELECT temp_password_expires_at, TIMESTAMPDIFF(MINUTE, NOW(), temp_password_expires_at) AS mins FROM users WHERE id = ?',
        [id]
    );
    return row;
}

test('admin berganda parol: muddat standart 24 soat (env bo\'sh yoki noto\'g\'ri bo\'lsa)', async () => {
    const old = process.env.TEMP_PASSWORD_TTL_HOURS;
    try {
        for (const bad of [undefined, '', 'abc', '0', '-5', '1.5', '999999']) {
            if (bad === undefined) delete process.env.TEMP_PASSWORD_TTL_HOURS;
            else process.env.TEMP_PASSWORD_TTL_HOURS = bad;
            const u = await ctx.makeUser();
            assert.equal((await issue(admin, u)).status, 200, `env=${bad}`);
            const row = await expiryRow(u.id);
            // 24 soat = 1440 daqiqa; testdan o'tish vaqti uchun 1 daqiqa tolerans
            assert.ok(row.mins >= 1439 && row.mins <= 1440, `env=${bad} mins=${row.mins}`);
        }
    } finally {
        if (old === undefined) delete process.env.TEMP_PASSWORD_TTL_HOURS;
        else process.env.TEMP_PASSWORD_TTL_HOURS = old;
    }
});

test('TEMP_PASSWORD_TTL_HOURS=2 bo\'lsa muddat 2 soat', async () => {
    const old = process.env.TEMP_PASSWORD_TTL_HOURS;
    process.env.TEMP_PASSWORD_TTL_HOURS = '2';
    try {
        const u = await ctx.makeUser();
        assert.equal((await issue(admin, u)).status, 200);
        const row = await expiryRow(u.id);
        assert.ok(row.mins >= 119 && row.mins <= 120, `mins=${row.mins}`);
    } finally {
        if (old === undefined) delete process.env.TEMP_PASSWORD_TTL_HOURS;
        else process.env.TEMP_PASSWORD_TTL_HOURS = old;
    }
});

test('muddati o\'tgan vaqtinchalik parol: login 401 (token yo\'q), eski token ham 401', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    const { token } = (await login(u, temp)).body;
    assert.ok(token);

    await setExpiry(u.id, 'NOW() - INTERVAL 1 MINUTE');

    const r = await login(u, temp);
    assert.equal(r.status, 401);
    assert.equal(r.body.message, 'Email yoki parol noto\'g\'ri');
    assert.equal(r.body.token, undefined);

    // Muddatdan oldin olingan token ham endi ishlamaydi
    assert.equal((await ctx.api('GET', '/api/cart', { token })).status, 401);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token })).status, 401);
    // Parol almashtirish ham o'tmaydi (token middleware'da rad etiladi)
    const change = await ctx.api('PUT', '/api/auth/password', {
        token, body: { old_password: temp, new_password: 'wave_test_Yangi456' }
    });
    assert.equal(change.status, 401);
    assert.equal((await dbState(u.id)).must_change_password, 1);
});

test('muddat yozilmagan (NULL) vaqtinchalik parol ham rad etiladi (xavfsiz tomon)', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    await setExpiry(u.id, 'NULL');
    assert.equal((await login(u, temp)).status, 401);
});

test('muddat ichidagi vaqtinchalik parol: login va token ishlaydi', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    await setExpiry(u.id, 'NOW() + INTERVAL 1 HOUR');
    const r = await login(u, temp);
    assert.equal(r.status, 200);
    assert.equal((await ctx.api('GET', '/api/cart', { token: r.body.token })).status, 403);
});

test('parol almashtirilgach muddat NULL ga tushadi', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    const { token } = (await login(u, temp)).body;
    const change = await ctx.api('PUT', '/api/auth/password', {
        token, body: { old_password: temp, new_password: 'wave_test_Yangi789' }
    });
    assert.equal(change.status, 200);
    const row = await expiryRow(u.id);
    assert.equal(row.temp_password_expires_at, null);
    assert.equal((await dbState(u.id)).must_change_password, 0);
});

test('gate: /api/cart/ (oxirgi /), HEAD /api/cart, HEAD /api/orders/my ham 403 PASSWORD_CHANGE_REQUIRED', async () => {
    const u = await ctx.makeUser();
    const temp = (await issue(admin, u)).body.temp_password;
    const { token } = (await login(u, temp)).body;

    const slash = await ctx.api('GET', '/api/cart/', { token });
    assert.equal(slash.status, 403);
    assert.equal(slash.body.code, 'PASSWORD_CHANGE_REQUIRED');

    // HEAD: javob tanasi yo'q, faqat status tekshiriladi
    for (const path of ['/api/cart', '/api/orders/my']) {
        const base = `http://127.0.0.1:${ctx.server.address().port}`;
        const head = await fetch(base + path, { method: 'HEAD', headers: { Authorization: `Bearer ${token}` } });
        assert.equal(head.status, 403, `HEAD ${path}`);
    }
});
