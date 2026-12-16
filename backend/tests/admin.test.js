// T3: admin sotuvchilarni boshqarish va mahsulotlar ro'yxati
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext } = require('./helpers');

const ctx = createContext();
let admin, admin2, seller, rejected, pending, customer;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    admin2 = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    rejected = await ctx.makeUser({ sellerStatus: 'rejected' });
    pending = await ctx.makeUser({ sellerStatus: 'pending' });
    customer = await ctx.makeUser();
});
after(() => ctx.stop());

test('sellers ro\'yxati: tokensiz 401, mijoz va sotuvchi 403', async () => {
    assert.equal((await ctx.api('GET', '/api/auth/sellers')).status, 401);
    assert.equal((await ctx.api('GET', '/api/auth/sellers', { token: customer.token })).status, 403);
    assert.equal((await ctx.api('GET', '/api/auth/sellers', { token: seller.token })).status, 403);
});

test('sellers ro\'yxati: sotuvchi va rad etilgan bor, parol hash yo\'q', async () => {
    const r = await ctx.api('GET', '/api/auth/sellers', { token: admin.token });
    assert.equal(r.status, 200);
    const ids = r.body.map((u) => u.id);
    assert.ok(ids.includes(seller.id));
    assert.ok(ids.includes(rejected.id));
    assert.ok(!ids.includes(pending.id));
    assert.ok(!ids.includes(customer.id));
    for (const u of r.body) {
        assert.equal(u.password_hash, undefined);
        assert.equal(u.password, undefined);
    }
    const s = r.body.find((u) => u.id === seller.id);
    assert.deepEqual(Object.keys(s).sort(), ['email', 'full_name', 'id', 'role', 'seller_status']);
});

test('revoke: faqat admin', async () => {
    assert.equal((await ctx.api('PUT', `/api/auth/sellers/${seller.id}/revoke`)).status, 401);
    assert.equal((await ctx.api('PUT', `/api/auth/sellers/${seller.id}/revoke`, { token: customer.token })).status, 403);
});

test('revoke: admin o\'zini va boshqa adminni revoke qila olmaydi', async () => {
    assert.equal((await ctx.api('PUT', `/api/auth/sellers/${admin.id}/revoke`, { token: admin.token })).status, 400);
    assert.equal((await ctx.api('PUT', `/api/auth/sellers/${admin2.id}/revoke`, { token: admin.token })).status, 400);
});

test('revoke: sotuvchi bo\'lmagan 400, yo\'q foydalanuvchi 404', async () => {
    assert.equal((await ctx.api('PUT', `/api/auth/sellers/${customer.id}/revoke`, { token: admin.token })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/sellers/999999999/revoke', { token: admin.token })).status, 404);
});

test('revoke: rol customer + status none, mahsulotlar saqlanadi', async () => {
    const p = await ctx.makeProduct(seller);
    const r = await ctx.api('PUT', `/api/auth/sellers/${seller.id}/revoke`, { token: admin.token });
    assert.equal(r.status, 200);
    const me = await ctx.api('POST', '/api/auth/login', { body: { email: seller.email, password: seller.password } });
    assert.equal(me.body.user.role, 'customer');
    assert.equal(me.body.user.seller_status, 'none');
    const g = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(g.status, 200);
    assert.equal(g.body.name, p.name);
    // endi sotuvchilar ro'yxatida yo'q
    const list = await ctx.api('GET', '/api/auth/sellers', { token: admin.token });
    assert.ok(!list.body.some((u) => u.id === seller.id));
});

test('reconsider: rejected -> pending, boshqa holat 400', async () => {
    const bad = await ctx.api('PUT', `/api/auth/sellers/${pending.id}/reconsider`, { token: admin.token });
    assert.equal(bad.status, 400);
    const bad2 = await ctx.api('PUT', `/api/auth/sellers/${customer.id}/reconsider`, { token: admin.token });
    assert.equal(bad2.status, 400);
    assert.equal((await ctx.api('PUT', '/api/auth/sellers/999999999/reconsider', { token: admin.token })).status, 404);
    assert.equal((await ctx.api('PUT', `/api/auth/sellers/${rejected.id}/reconsider`, { token: customer.token })).status, 403);

    const ok = await ctx.api('PUT', `/api/auth/sellers/${rejected.id}/reconsider`, { token: admin.token });
    assert.equal(ok.status, 200);
    const reqs = await ctx.api('GET', '/api/auth/seller-requests', { token: admin.token });
    assert.ok(reqs.body.some((u) => u.id === rejected.id));
    // ikkinchi marta: endi pending, 400
    const again = await ctx.api('PUT', `/api/auth/sellers/${rejected.id}/reconsider`, { token: admin.token });
    assert.equal(again.status, 400);
});

test('admin/list: do\'kon nomi bilan (ism chiqmaydi), faqat admin', async () => {
    const owner = await ctx.makeUser({ role: 'seller' });
    const p = await ctx.makeProduct(owner, { price: 7, stock: 3 });
    assert.equal((await ctx.api('GET', '/api/products/admin/list')).status, 401);
    assert.equal((await ctx.api('GET', '/api/products/admin/list', { token: owner.token })).status, 403);
    const r = await ctx.api('GET', '/api/products/admin/list', { token: admin.token });
    assert.equal(r.status, 200);
    const row = r.body.find((x) => x.id === p.id);
    // WP-9: seller_name = do'kon nomi, yo'q bo'lsa 'Sakuramori' (to'liq ism emas)
    assert.equal(row.seller_name, 'Sakuramori');
    assert.equal(row.seller_id, owner.id);
    assert.equal(row.stock_qty, 3);
    assert.equal(Number(row.price), 7);
});
