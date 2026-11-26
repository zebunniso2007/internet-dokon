// Mahsulotlar: GET, CRUD, ruxsatlar, /mine, o'chirish qoidalari
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, rnd } = require('./helpers');

const ctx = createContext();
let admin, seller, other, customer, cat;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller' });
    other = await ctx.makeUser({ role: 'seller' });
    customer = await ctx.makeUser();
    cat = await ctx.makeCategory();
});
after(() => ctx.stop());

const pname = () => `${PREFIX}mahsulot_${rnd()}`;

async function createViaApi(user, extra = {}) {
    const name = pname();
    const r = await ctx.api('POST', '/api/products', {
        token: user.token, body: { name, price: 25.5, stock_qty: 7, category_id: cat.id, ...extra }
    });
    assert.equal(r.status, 201);
    const mine = await ctx.api('GET', '/api/products/mine', { token: user.token });
    return mine.body.find((p) => p.name === name);
}

test('POST /products: sotuvchi yaratadi, seller_id o\'ziniki', async () => {
    const p = await createViaApi(seller);
    assert.ok(p);
    assert.equal(p.seller_id, seller.id);
    assert.equal(Number(p.price), 25.5);
    assert.equal(p.stock_qty, 7);
});

test('POST /products: name/price yo\'q 400, mijoz 403, tokensiz 401', async () => {
    assert.equal((await ctx.api('POST', '/api/products', { token: seller.token, body: { price: 5 } })).status, 400);
    assert.equal((await ctx.api('POST', '/api/products', { token: seller.token, body: { name: pname() } })).status, 400);
    assert.equal((await ctx.api('POST', '/api/products', { token: customer.token, body: { name: pname(), price: 5 } })).status, 403);
    assert.equal((await ctx.api('POST', '/api/products', { body: { name: pname(), price: 5 } })).status, 401);
});

test('GET /products va /products/:id: ommaviy; yo\'q id 404', async () => {
    const p = await ctx.makeProduct(seller, { categoryId: cat.id });
    const list = await ctx.api('GET', '/api/products');
    assert.equal(list.status, 200);
    assert.ok(list.body.some((x) => x.id === p.id));
    const byCat = await ctx.api('GET', `/api/products?category_id=${cat.id}`);
    assert.ok(byCat.body.length >= 1);
    assert.ok(byCat.body.every((x) => x.category_id === cat.id));
    const one = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(one.status, 200);
    assert.equal(one.body.name, p.name);
    assert.equal((await ctx.api('GET', '/api/products/999999999')).status, 404);
});

test('GET /products/mine: sotuvchi faqat o\'zinikini, admin hammasini ko\'radi', async () => {
    const mineP = await ctx.makeProduct(seller);
    const otherP = await ctx.makeProduct(other);
    const s = await ctx.api('GET', '/api/products/mine', { token: seller.token });
    assert.equal(s.status, 200);
    assert.ok(s.body.some((x) => x.id === mineP.id));
    assert.ok(!s.body.some((x) => x.id === otherP.id));
    assert.ok(s.body.every((x) => x.seller_id === seller.id));
    const a = await ctx.api('GET', '/api/products/mine', { token: admin.token });
    assert.ok(a.body.some((x) => x.id === mineP.id) && a.body.some((x) => x.id === otherP.id));
});

test('GET /products/mine: mijoz 403, tokensiz 401', async () => {
    assert.equal((await ctx.api('GET', '/api/products/mine', { token: customer.token })).status, 403);
    assert.equal((await ctx.api('GET', '/api/products/mine')).status, 401);
});

test('PUT /products/:id: egasi va admin o\'zgartira oladi', async () => {
    const p = await ctx.makeProduct(seller);
    const body = { name: pname(), description: 'tavsif', price: 99, stock_qty: 3, category_id: cat.id, image_url: null };
    const own = await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body });
    assert.equal(own.status, 200);
    const got = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(got.body.name, body.name);
    assert.equal(Number(got.body.price), 99);
    const adm = await ctx.api('PUT', `/api/products/${p.id}`, { token: admin.token, body: { ...body, price: 100 } });
    assert.equal(adm.status, 200);
});

test('PUT /products/:id: begona sotuvchi 403, mijoz 403, yo\'q id 404', async () => {
    const p = await ctx.makeProduct(seller);
    const body = { name: pname(), description: null, price: 1, stock_qty: 1, category_id: null, image_url: null };
    assert.equal((await ctx.api('PUT', `/api/products/${p.id}`, { token: other.token, body })).status, 403);
    assert.equal((await ctx.api('PUT', `/api/products/${p.id}`, { token: customer.token, body })).status, 403);
    assert.equal((await ctx.api('PUT', '/api/products/999999999', { token: seller.token, body })).status, 404);
    assert.equal((await ctx.api('PUT', `/api/products/${p.id}`, { body })).status, 401);
});

test('DELETE /products/:id: egasi va admin o\'chiradi', async () => {
    const p1 = await ctx.makeProduct(seller);
    assert.equal((await ctx.api('DELETE', `/api/products/${p1.id}`, { token: seller.token })).status, 200);
    assert.equal((await ctx.api('GET', `/api/products/${p1.id}`)).status, 404);
    const p2 = await ctx.makeProduct(seller);
    assert.equal((await ctx.api('DELETE', `/api/products/${p2.id}`, { token: admin.token })).status, 200);
});

test('DELETE /products/:id: begona 403, mijoz 403, yo\'q id 404, tokensiz 401', async () => {
    const p = await ctx.makeProduct(seller);
    assert.equal((await ctx.api('DELETE', `/api/products/${p.id}`, { token: other.token })).status, 403);
    assert.equal((await ctx.api('DELETE', `/api/products/${p.id}`, { token: customer.token })).status, 403);
    assert.equal((await ctx.api('DELETE', '/api/products/999999999', { token: seller.token })).status, 404);
    assert.equal((await ctx.api('DELETE', `/api/products/${p.id}`)).status, 401);
});

test('DELETE /products/:id: buyurtmali mahsulot 409, mahsulot qoladi', async () => {
    const p = await ctx.makeProduct(seller);
    await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    const r = await ctx.api('DELETE', `/api/products/${p.id}`, { token: seller.token });
    assert.equal(r.status, 409);
    assert.equal((await ctx.api('GET', `/api/products/${p.id}`)).status, 200);
});

test('DELETE /products/:id: savatdagi mahsulot savat qatori bilan o\'chadi', async () => {
    const p = await ctx.makeProduct(seller);
    const add = await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id, quantity: 2 } });
    assert.equal(add.status, 201);
    const r = await ctx.api('DELETE', `/api/products/${p.id}`, { token: seller.token });
    assert.equal(r.status, 200);
    const cart = await ctx.api('GET', '/api/cart', { token: customer.token });
    assert.ok(!cart.body.some((x) => x.product_id === p.id));
});
