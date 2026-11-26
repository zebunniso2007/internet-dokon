// Auth: register, login, me, become-seller, seller-requests, profile, password
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, PASSWORD, rnd } = require('./helpers');

const ctx = createContext();
before(() => ctx.start());
after(() => ctx.stop());

const newEmail = () => `${PREFIX}${rnd()}@example.test`;

test('register: muvaffaqiyatli, customer roli va token qaytadi', async () => {
    const email = newEmail();
    const r = await ctx.api('POST', '/api/auth/register', {
        body: { full_name: `${PREFIX}ali`, email, password: PASSWORD }
    });
    assert.equal(r.status, 201);
    assert.ok(r.body.token);
    assert.equal(r.body.user.email, email);
    assert.equal(r.body.user.role, 'customer');
    assert.equal(r.body.user.seller_status, 'none');
    assert.equal(r.body.user.password_hash, undefined);
});

test('register: takroriy email 400', async () => {
    const email = newEmail();
    const body = { full_name: `${PREFIX}ali`, email, password: PASSWORD };
    assert.equal((await ctx.api('POST', '/api/auth/register', { body })).status, 201);
    const r = await ctx.api('POST', '/api/auth/register', { body });
    assert.equal(r.status, 400);
});

test('register: maydonlar yetishmasa 400', async () => {
    for (const body of [
        {}, { email: newEmail(), password: PASSWORD }, { full_name: 'x', password: PASSWORD },
        { full_name: 'x', email: newEmail() }
    ]) {
        const r = await ctx.api('POST', '/api/auth/register', { body });
        assert.equal(r.status, 400);
    }
});

test('login: to\'g\'ri parol 200 va token', async () => {
    const u = await ctx.makeUser();
    const r = await ctx.api('POST', '/api/auth/login', { body: { email: u.email, password: u.password } });
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.equal(r.body.user.id, u.id);
});

test('login: noto\'g\'ri parol va yo\'q email 401', async () => {
    const u = await ctx.makeUser();
    const bad = await ctx.api('POST', '/api/auth/login', { body: { email: u.email, password: 'xato_parol' } });
    assert.equal(bad.status, 401);
    const none = await ctx.api('POST', '/api/auth/login', { body: { email: newEmail(), password: 'x' } });
    assert.equal(none.status, 401);
});

test('login: email/parol yuborilmasa yoki matn bo\'lmasa 400', async () => {
    for (const body of [
        {}, { email: newEmail() }, { password: 'x' },
        { email: ['a@b.c'], password: 'x' }, { email: newEmail(), password: 12345 },
        { email: { $ne: '' }, password: { $ne: '' } }
    ]) {
        const r = await ctx.api('POST', '/api/auth/login', { body });
        assert.equal(r.status, 400, JSON.stringify(body));
    }
});

test('register: parol 72 baytdan oshsa yoki email matn bo\'lmasa 400', async () => {
    const long = await ctx.api('POST', '/api/auth/register', {
        body: { full_name: `${PREFIX}ali`, email: newEmail(), password: 'я'.repeat(40) }
    });
    assert.equal(long.status, 400);
    const arr = await ctx.api('POST', '/api/auth/register', {
        body: { full_name: `${PREFIX}ali`, email: [newEmail()], password: PASSWORD }
    });
    assert.equal(arr.status, 400);
});

test('GET /auth/me: token, user va orders_count', async () => {
    const u = await ctx.makeUser();
    const r = await ctx.api('GET', '/api/auth/me', { token: u.token });
    assert.equal(r.status, 200);
    assert.ok(r.body.token);
    assert.equal(r.body.user.email, u.email);
    assert.equal(r.body.orders_count, 0);

    const seller = await ctx.makeUser({ role: 'seller' });
    const p = await ctx.makeProduct(seller);
    await ctx.makeOrder(u, [{ productId: p.id, quantity: 1 }]);
    const r2 = await ctx.api('GET', '/api/auth/me', { token: u.token });
    assert.equal(r2.body.orders_count, 1);
});

test('GET /auth/me: tokensiz 401, yaroqsiz token 401', async () => {
    assert.equal((await ctx.api('GET', '/api/auth/me')).status, 401);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: 'yaroqsiz.token.bor' })).status, 401);
});

test('become-seller: ariza pending bo\'ladi, qayta yuborib bo\'lmaydi', async () => {
    const u = await ctx.makeUser();
    const r = await ctx.api('PUT', '/api/auth/become-seller', { token: u.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.seller_status, 'pending');
    assert.equal(r.body.user.role, 'customer');
    const again = await ctx.api('PUT', '/api/auth/become-seller', { token: u.token });
    assert.equal(again.status, 400);
});

test('become-seller: sotuvchi/admin 400, rad etilgan 400, tokensiz 401', async () => {
    const s = await ctx.makeUser({ role: 'seller' });
    assert.equal((await ctx.api('PUT', '/api/auth/become-seller', { token: s.token })).status, 400);
    const a = await ctx.makeUser({ role: 'admin' });
    assert.equal((await ctx.api('PUT', '/api/auth/become-seller', { token: a.token })).status, 400);
    const rej = await ctx.makeUser({ sellerStatus: 'rejected' });
    assert.equal((await ctx.api('PUT', '/api/auth/become-seller', { token: rej.token })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/become-seller')).status, 401);
});

test('seller-requests: admin ro\'yxatni ko\'radi, approve rol beradi', async () => {
    const admin = await ctx.makeUser({ role: 'admin' });
    const u = await ctx.makeUser({ sellerStatus: 'pending' });
    const list = await ctx.api('GET', '/api/auth/seller-requests', { token: admin.token });
    assert.equal(list.status, 200);
    assert.ok(list.body.some((x) => x.id === u.id));

    const ok = await ctx.api('PUT', `/api/auth/seller-requests/${u.id}/approve`, { token: admin.token });
    assert.equal(ok.status, 200);
    const me = await ctx.api('GET', '/api/auth/me', { token: u.token });
    assert.equal(me.body.user.role, 'seller');
    assert.equal(me.body.user.seller_status, 'approved');
    // yangi token sotuvchi roliga ega: /products/mine ishlaydi
    const mine = await ctx.api('GET', '/api/products/mine', { token: me.body.token });
    assert.equal(mine.status, 200);
    // qayta tasdiqlab bo'lmaydi
    const again = await ctx.api('PUT', `/api/auth/seller-requests/${u.id}/approve`, { token: admin.token });
    assert.equal(again.status, 404);
});

test('seller-requests: reject holatni rejected qiladi, rol o\'zgarmaydi', async () => {
    const admin = await ctx.makeUser({ role: 'admin' });
    const u = await ctx.makeUser({ sellerStatus: 'pending' });
    const r = await ctx.api('PUT', `/api/auth/seller-requests/${u.id}/reject`, { token: admin.token });
    assert.equal(r.status, 200);
    const me = await ctx.api('GET', '/api/auth/me', { token: u.token });
    assert.equal(me.body.user.role, 'customer');
    assert.equal(me.body.user.seller_status, 'rejected');
    const list = await ctx.api('GET', '/api/auth/seller-requests', { token: admin.token });
    assert.ok(!list.body.some((x) => x.id === u.id));
});

test('seller-requests: yo\'q ariza 404', async () => {
    const admin = await ctx.makeUser({ role: 'admin' });
    const r = await ctx.api('PUT', '/api/auth/seller-requests/999999999/approve', { token: admin.token });
    assert.equal(r.status, 404);
});

test('seller-requests: admin bo\'lmaganlarga 403, tokensiz 401', async () => {
    const cust = await ctx.makeUser();
    const seller = await ctx.makeUser({ role: 'seller' });
    const target = await ctx.makeUser({ sellerStatus: 'pending' });
    for (const u of [cust, seller]) {
        assert.equal((await ctx.api('GET', '/api/auth/seller-requests', { token: u.token })).status, 403);
        assert.equal((await ctx.api('PUT', `/api/auth/seller-requests/${target.id}/approve`, { token: u.token })).status, 403);
        assert.equal((await ctx.api('PUT', `/api/auth/seller-requests/${target.id}/reject`, { token: u.token })).status, 403);
    }
    assert.equal((await ctx.api('GET', '/api/auth/seller-requests')).status, 401);
});

test('PUT /auth/profile: ism yangilanadi, bo\'sh va uzun ism 400', async () => {
    const u = await ctx.makeUser();
    const newName = `${PREFIX}yangi_ism`;
    const r = await ctx.api('PUT', '/api/auth/profile', { token: u.token, body: { full_name: `  ${newName}  ` } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.full_name, newName);
    const me = await ctx.api('GET', '/api/auth/me', { token: u.token });
    assert.equal(me.body.user.full_name, newName);

    assert.equal((await ctx.api('PUT', '/api/auth/profile', { token: u.token, body: { full_name: '   ' } })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/profile', { token: u.token, body: {} })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/profile', { token: u.token, body: { full_name: 'a'.repeat(101) } })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/profile', { body: { full_name: 'x' } })).status, 401);
});

test('PUT /auth/password: to\'g\'ri eski parol bilan o\'zgaradi', async () => {
    const u = await ctx.makeUser();
    const r = await ctx.api('PUT', '/api/auth/password', {
        token: u.token, body: { old_password: u.password, new_password: 'wave_test_yangi1' }
    });
    assert.equal(r.status, 200);
    // T6: parol o'zgargach yangi token qaytadi, eski token bekor bo'ladi
    assert.ok(r.body.token);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: r.body.token })).status, 200);
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: u.token })).status, 401);
    const old = await ctx.api('POST', '/api/auth/login', { body: { email: u.email, password: u.password } });
    assert.equal(old.status, 401);
    const nw = await ctx.api('POST', '/api/auth/login', { body: { email: u.email, password: 'wave_test_yangi1' } });
    assert.equal(nw.status, 200);
});

test('PUT /auth/password: noto\'g\'ri eski parol 400, qisqa yangi parol 400, bo\'sh 400', async () => {
    const u = await ctx.makeUser();
    const put = (body) => ctx.api('PUT', '/api/auth/password', { token: u.token, body });
    assert.equal((await put({ old_password: 'xato', new_password: 'wave_test_yangi1' })).status, 400);
    assert.equal((await put({ old_password: u.password, new_password: '12345' })).status, 400);
    assert.equal((await put({})).status, 400);
    assert.equal((await put({ old_password: u.password, new_password: 123456 })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/password', { body: {} })).status, 401);
});

test('PUT /auth/password: 72 bayt chegarasi (40 kirill harfi 400, 30 tasi 200)', async () => {
    const u = await ctx.makeUser();
    const put = (np) => ctx.api('PUT', '/api/auth/password', {
        token: u.token, body: { old_password: u.password, new_password: np }
    });
    const long = 'я'.repeat(40); // 80 bayt
    assert.equal(Buffer.byteLength(long, 'utf8'), 80);
    assert.equal((await put(long)).status, 400);
    const ok = 'я'.repeat(30); // 60 bayt
    assert.equal((await put(ok)).status, 200);
    const login = await ctx.api('POST', '/api/auth/login', { body: { email: u.email, password: ok } });
    assert.equal(login.status, 200);
});
