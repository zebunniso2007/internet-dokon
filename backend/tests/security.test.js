// T6: xavfsizlik - rate limit, requireAuth (rol va parol izi), validatsiya, errorHandler, JSON limit
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createContext, PREFIX, PRODUCT_DEFAULTS, rnd } = require('./helpers');
const { execute } = require('../src/config/db');
const errorHandler = require('../src/middleware/errorHandler');
const { resetLoginAttempts, settings } = require('../src/middleware/loginRateLimit');

const ctx = createContext();
let seller;
let cat;
let base;

before(async () => {
    await ctx.start();
    base = `http://127.0.0.1:${ctx.server.address().port}`;
    resetLoginAttempts();
    seller = await ctx.makeUser({ role: 'seller' });
    cat = await ctx.makeCategory();
});
after(() => ctx.stop());

const pname = () => `${PREFIX}mahsulot_${rnd()}`;
const login = (email, password) => fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
});

// --- Login rate limit ---

test('rate limit: chegaradan keyin 429 va Retry-After, to\'g\'ri parol ham bloklanadi', async () => {
    const u = await ctx.makeUser();
    for (let i = 0; i < settings.maxFailures; i++) {
        const r = await login(u.email, 'xato_parol');
        assert.equal(r.status, 401, `urinish ${i + 1}`);
    }
    const blocked = await login(u.email, 'xato_parol');
    assert.equal(blocked.status, 429);
    const retry = Number(blocked.headers.get('retry-after'));
    assert.ok(retry > 0 && retry <= settings.windowMs / 1000);
    assert.match((await blocked.json()).message, /urinish/);
    // email katta harfda yozilsa ham o'sha hisob
    assert.equal((await login(u.email.toUpperCase(), 'xato_parol')).status, 429);
    // bloklangan paytda to'g'ri parol ham 429
    assert.equal((await login(u.email, u.password)).status, 429);
    // boshqa email bunga ta'sir qilmaydi
    const other = await ctx.makeUser();
    assert.equal((await login(other.email, other.password)).status, 200);
});

test('rate limit: muvaffaqiyatli kirish hisobni tozalaydi', async () => {
    const u = await ctx.makeUser();
    for (let i = 0; i < settings.maxFailures - 1; i++) {
        assert.equal((await login(u.email, 'xato_parol')).status, 401);
    }
    assert.equal((await login(u.email, u.password)).status, 200);
    // hisob nolga tushdi: yana (max - 1) ta xato urinish 401, 429 emas
    for (let i = 0; i < settings.maxFailures - 1; i++) {
        assert.equal((await login(u.email, 'xato_parol')).status, 401);
    }
    assert.equal((await login(u.email, u.password)).status, 200);
});

test('rate limit: parallel so\'rovlar bilan aylanib o\'tib bo\'lmaydi (aynan max ta 401, qolgani 429)', async () => {
    const u = await ctx.makeUser();
    const N = settings.maxFailures + 8;
    const results = await Promise.all(Array.from({ length: N }, () => login(u.email, 'xato_parol')));
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((c) => c === 401).length, settings.maxFailures);
    assert.equal(statuses.filter((c) => c === 429).length, N - settings.maxFailures);
});

test('rate limit: juda uzun email xotirani to\'ldirmaydi va ishlayveradi (kalit qisqa)', async () => {
    const r = await login('a'.repeat(90000) + '@example.test', 'xato_parol');
    assert.equal(r.status, 401);
});

test('rate limit: 400 (parol berilmagan) urinish hisobiga kirmaydi', async () => {
    const u = await ctx.makeUser();
    for (let i = 0; i < settings.maxFailures + 3; i++) {
        const r = await fetch(`${base}/api/auth/login`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email })
        });
        assert.equal(r.status, 400);
    }
    assert.equal((await login(u.email, u.password)).status, 200);
});

// --- requireAuth ---

test('requireAuth: roli bekor qilingan sotuvchi darhol 403 oladi (token eski bo\'lsa ham)', async () => {
    const s = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    assert.equal((await ctx.api('GET', '/api/products/mine', { token: s.token })).status, 200);
    await execute("UPDATE users SET role = 'customer', seller_status = 'none' WHERE id = ?", [s.id]);
    assert.equal((await ctx.api('GET', '/api/products/mine', { token: s.token })).status, 403);
    const create = await ctx.api('POST', '/api/products', { token: s.token, body: { name: pname(), price: 5 } });
    assert.equal(create.status, 403);
});

test('requireAuth: o\'chirilgan foydalanuvchi tokeni 401', async () => {
    const u = await ctx.makeUser();
    await execute('DELETE FROM users WHERE id = ?', [u.id]);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: u.token })).status, 401);
    assert.equal((await ctx.api('GET', '/api/cart', { token: u.token })).status, 401);
});

test('requireAuth: parol almashgach eski token 401, yangi token ishlaydi', async () => {
    const u = await ctx.makeUser();
    const r = await ctx.api('PUT', '/api/auth/password', {
        token: u.token, body: { old_password: u.password, new_password: 'wave_test_yangi_parol' }
    });
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.notEqual(r.body.token, u.token);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: u.token })).status, 401);
    const me = await ctx.api('GET', '/api/auth/me', { token: r.body.token });
    assert.equal(me.status, 200);
    // /me bergan token ham to'g'ri pv bilan ishlaydi
    assert.equal((await ctx.api('GET', '/api/cart', { token: me.body.token })).status, 200);
});

test('requireAuth: pv siz (eski) token va soxta pv 401', async () => {
    const u = await ctx.makeUser();
    const secret = process.env.JWT_SECRET;
    const noPv = jwt.sign({ id: u.id, role: 'admin' }, secret, { expiresIn: '1h' });
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: noPv })).status, 401);
    const fakePv = jwt.sign({ id: u.id, role: 'admin', pv: '0000000000000000' }, secret, { expiresIn: '1h' });
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: fakePv })).status, 401);
});

test('requireAuth: token ichidagi rol emas, bazadagi rol ishlatiladi', async () => {
    const u = await ctx.makeUser();
    const payload = jwt.decode(u.token);
    assert.equal(payload.password_hash, undefined);
    assert.match(payload.pv, /^[0-9a-f]{16}$/);
    // to'g'ri pv, lekin rol "admin" deb yozilgan token: baza customer deydi -> 403
    const forged = jwt.sign({ id: u.id, role: 'admin', pv: payload.pv }, process.env.JWT_SECRET, { expiresIn: '1h' });
    assert.equal((await ctx.api('GET', '/api/orders', { token: forged })).status, 403);
});

// --- Mahsulot validatsiyasi ---

test('mahsulot yaratish: noto\'g\'ri qiymatlar 400', async () => {
    // Boshqa maydonlar to'g'ri, faqat bittasi noto'g'ri: shunda 400 aynan shu sababdan bo'ladi
    const valid = () => ({ ...PRODUCT_DEFAULTS, name: pname(), category_id: cat.id });
    const bad = [
        { ...valid(), price: -5 },
        { ...valid(), price: 0 },
        { ...valid(), price: 'abc' },
        { ...valid(), name: 'a'.repeat(201) },
        { ...valid(), name: '   ' },
        { ...valid(), image_url: 'javascript:alert(1)' },
        { ...valid(), image_url: 'ftp://x.uz/a.png' },
        { ...valid(), stock_qty: -1 },
        { ...valid(), stock_qty: 1.5 },
        { ...valid(), stock_qty: 'ko\'p' }
    ];
    for (const body of bad) {
        const r = await ctx.api('POST', '/api/products', { token: seller.token, body });
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.ok(r.body.message);
    }
    const ok = await ctx.api('POST', '/api/products', {
        token: seller.token, body: { ...valid(), price: '12500', stock_qty: '3', image_url: 'https://example.test/a.png' }
    });
    assert.equal(ok.status, 201);
});

test('mahsulot yangilash: maydon yetishmasa 400 (500 emas), noto\'g\'ri qiymat 400', async () => {
    const p = await ctx.makeProduct(seller, { price: 1000, stock: 7, categoryId: cat.id });
    const put = (body) => ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body });
    assert.equal((await put({})).status, 400);
    assert.equal((await put({ name: p.name })).status, 400);
    assert.equal((await put({ name: p.name, price: -1 })).status, 400);
    assert.equal((await put({ name: p.name, price: 1500, image_url: 'javascript:alert(1)' })).status, 400);
    assert.equal((await put({ name: p.name, price: 1500, stock_qty: -3 })).status, 400);
    // faqat name va price: boshqa maydonlar o'zgarmaydi (eski tavsif, kategoriya, rasm saqlanadi)
    const r = await put({ name: p.name, price: 1500 });
    assert.equal(r.status, 200);
    const got = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(Number(got.body.price), 1500);
    assert.equal(got.body.stock_qty, 7);
});

// --- errorHandler ---

test('register: ism, email va parol validatsiyasi (500 emas, 400)', async () => {
    const ok = { full_name: 'Sinov', email: `${PREFIX}${rnd()}@example.test`, password: 'wave_test_Parol123' };
    const cases = [
        ['uzun ism', { ...ok, full_name: 'a'.repeat(300) }],
        ['ism obyekt', { ...ok, full_name: { a: 1 } }],
        ['uzun email', { ...ok, email: 'a'.repeat(200) + '@example.test' }],
        ['email formati', { ...ok, email: 'emailemas' }],
        ['qisqa parol', { ...ok, password: '12345' }],
        ['72 baytdan uzun parol', { ...ok, password: 'ж'.repeat(40) }]
    ];
    for (const [nom, body] of cases) {
        const r = await ctx.api('POST', '/api/auth/register', { body });
        assert.equal(r.status, 400, nom);
        assert.doesNotMatch(JSON.stringify(r.body), /Data too long|INSERT/i, nom);
    }
    // to'g'ri ma'lumot o'tadi
    assert.equal((await ctx.api('POST', '/api/auth/register', { body: ok })).status, 201);
});

test('errorHandler: status yo\'q xatoda umumiy xabar, 4xx da o\'z xabari', () => {
    const fakeRes = () => {
        const res = { code: null, body: null };
        res.status = (c) => { res.code = c; return res; };
        res.json = (b) => { res.body = b; return res; };
        return res;
    };
    const origError = console.error;
    console.error = () => {};
    try {
        const r1 = fakeRes();
        errorHandler(new Error("ER_PARSE_ERROR: SELECT * FROM users WHERE password_hash = 'x'"), {}, r1, () => {});
        assert.equal(r1.code, 500);
        assert.equal(r1.body.message, 'Serverda kutilmagan xatolik yuz berdi');

        const r2 = fakeRes();
        errorHandler(Object.assign(new Error('Ichki tafsilot'), { status: 503 }), {}, r2, () => {});
        assert.equal(r2.code, 503);
        assert.equal(r2.body.message, 'Serverda kutilmagan xatolik yuz berdi');

        const r3 = fakeRes();
        errorHandler(Object.assign(new Error('Mahsulot topilmadi'), { status: 404 }), {}, r3, () => {});
        assert.equal(r3.code, 404);
        assert.equal(r3.body.message, 'Mahsulot topilmadi');
    } finally {
        console.error = origError;
    }
});

// --- JSON limit ---

test('JSON limit: 100kb dan katta tana 413, buzuq JSON 400', async () => {
    const big = JSON.stringify({ email: 'x@y.z', password: 'a'.repeat(110 * 1024) });
    const r = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: big
    });
    assert.equal(r.status, 413);
    assert.equal((await r.json()).message, 'So\'rov hajmi juda katta');

    const broken = await fetch(`${base}/api/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":'
    });
    assert.equal(broken.status, 400);
});

test('mahsulot: narx 1000 dan kam yoki kasr bo\'lsa 400 bo\'ladi', async () => {
    for (const price of [0.004, 0.01, 999, 999.99, 1000.5]) {
        const r = await ctx.api('POST', '/api/products', {
            token: seller.token,
            body: { ...PRODUCT_DEFAULTS, name: pname(), price, stock_qty: 1, category_id: cat.id }
        });
        assert.equal(r.status, 400, String(price));
    }
});
