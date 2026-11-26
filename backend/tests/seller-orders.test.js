// GET /api/orders/seller: sotuvchining o'z buyurtma qatorlari
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext } = require('./helpers');

const ctx = createContext();
let admin, sellerA, sellerB, customer, pA, pB, orderId;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    sellerA = await ctx.makeUser({ role: 'seller' });
    sellerB = await ctx.makeUser({ role: 'seller' });
    customer = await ctx.makeUser();
    pA = await ctx.makeProduct(sellerA, { price: 4 });
    pB = await ctx.makeProduct(sellerB, { price: 6 });
    orderId = await ctx.makeOrder(customer, [
        { productId: pA.id, quantity: 2 }, { productId: pB.id, quantity: 1 }
    ]);
});
after(() => ctx.stop());

test('sotuvchi faqat o\'z mahsulot qatorlarini ko\'radi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerA.token });
    assert.equal(r.status, 200);
    const rows = r.body.filter((x) => x.order_id === orderId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].product_id, pA.id);
    assert.equal(rows[0].product_name, pA.name);
    assert.equal(rows[0].quantity, 2);
    assert.equal(Number(rows[0].price), 4);
    assert.ok(!r.body.some((x) => x.product_id === pB.id));
});

test('mijoz ma\'lumoti: faqat ism, email YO\'Q', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerA.token });
    const row = r.body.find((x) => x.order_id === orderId);
    assert.equal(row.customer_name, customer.fullName);
    assert.equal(row.email, undefined);
    assert.equal(row.customer_email, undefined);
    assert.equal(row.user_id, undefined);
    assert.ok(!JSON.stringify(r.body).includes(customer.email));
});

test('boshqa sotuvchi o\'z qatorini ko\'radi, A ning qatorini emas', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerB.token });
    const rows = r.body.filter((x) => x.order_id === orderId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].product_id, pB.id);
});

test('admin hamma qatorlarni ko\'radi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: admin.token });
    assert.equal(r.status, 200);
    const ids = r.body.filter((x) => x.order_id === orderId).map((x) => x.product_id).sort();
    assert.deepEqual(ids, [pA.id, pB.id].sort());
});

test('buyurtmasi yo\'q sotuvchi bo\'sh massiv oladi', async () => {
    const s = await ctx.makeUser({ role: 'seller' });
    const r = await ctx.api('GET', '/api/orders/seller', { token: s.token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, []);
});

test('mijoz 403, tokensiz 401', async () => {
    assert.equal((await ctx.api('GET', '/api/orders/seller', { token: customer.token })).status, 403);
    assert.equal((await ctx.api('GET', '/api/orders/seller')).status, 401);
});
