// Kategoriyalar va savat
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, rnd } = require('./helpers');

const ctx = createContext();
let admin, seller, customer, stranger;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller' });
    customer = await ctx.makeUser();
    stranger = await ctx.makeUser();
});
after(() => ctx.stop());

test('GET /categories: ommaviy, massiv qaytadi', async () => {
    const c = await ctx.makeCategory();
    const r = await ctx.api('GET', '/api/categories');
    assert.equal(r.status, 200);
    assert.ok(r.body.some((x) => x.id === c.id && x.name === c.name));
});

test('POST /categories: admin yaratadi', async () => {
    const name = `${PREFIX}kat_${rnd()}`;
    const r = await ctx.api('POST', '/api/categories', { token: admin.token, body: { name } });
    assert.equal(r.status, 201);
    const list = await ctx.api('GET', '/api/categories');
    assert.ok(list.body.some((x) => x.name === name));
});

test('POST /categories: nom yo\'q 400, mijoz va sotuvchi 403, tokensiz 401', async () => {
    assert.equal((await ctx.api('POST', '/api/categories', { token: admin.token, body: {} })).status, 400);
    const body = { name: `${PREFIX}kat_${rnd()}` };
    assert.equal((await ctx.api('POST', '/api/categories', { token: customer.token, body })).status, 403);
    assert.equal((await ctx.api('POST', '/api/categories', { token: seller.token, body })).status, 403);
    assert.equal((await ctx.api('POST', '/api/categories', { body })).status, 401);
});

test('POST /categories: takroriy nom 409', async () => {
    const name = `${PREFIX}kat_${rnd()}`;
    const first = await ctx.api('POST', '/api/categories', { token: admin.token, body: { name } });
    assert.equal(first.status, 201);
    const r = await ctx.api('POST', '/api/categories', { token: admin.token, body: { name } });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /allaqachon mavjud/);
});

test('cart: tokensiz 401', async () => {
    assert.equal((await ctx.api('GET', '/api/cart')).status, 401);
    assert.equal((await ctx.api('POST', '/api/cart', { body: { product_id: 1 } })).status, 401);
    assert.equal((await ctx.api('DELETE', '/api/cart/1')).status, 401);
});

test('cart: qo\'shish, ko\'rish (subtotal), qayta qo\'shsa miqdor oshadi', async () => {
    const p = await ctx.makeProduct(seller, { price: 12.5 });
    const add = await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id, quantity: 2 } });
    assert.equal(add.status, 201);
    await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id } }); // standart 1
    const cart = await ctx.api('GET', '/api/cart', { token: customer.token });
    assert.equal(cart.status, 200);
    const rows = cart.body.filter((x) => x.product_id === p.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].quantity, 3);
    assert.equal(Number(rows[0].subtotal), 37.5);
    assert.equal(rows[0].name, p.name);
});

test('cart: o\'z qatorini o\'chiradi', async () => {
    const p = await ctx.makeProduct(seller);
    await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id } });
    const row = (await ctx.api('GET', '/api/cart', { token: customer.token })).body.find((x) => x.product_id === p.id);
    const del = await ctx.api('DELETE', `/api/cart/${row.id}`, { token: customer.token });
    assert.equal(del.status, 200);
    const after = await ctx.api('GET', '/api/cart', { token: customer.token });
    assert.ok(!after.body.some((x) => x.id === row.id));
});

test('cart: begona savat qatorini o\'chira olmaydi, savatlar alohida', async () => {
    const p = await ctx.makeProduct(seller);
    await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id } });
    const row = (await ctx.api('GET', '/api/cart', { token: customer.token })).body.find((x) => x.product_id === p.id);
    assert.ok(!(await ctx.api('GET', '/api/cart', { token: stranger.token })).body.some((x) => x.id === row.id));
    await ctx.api('DELETE', `/api/cart/${row.id}`, { token: stranger.token });
    const still = await ctx.api('GET', '/api/cart', { token: customer.token });
    assert.ok(still.body.some((x) => x.id === row.id), 'begona o\'chira olmasligi kerak');
});

test('cart: manfiy, nol va kasr miqdor 400, savatga hech narsa qo\'shilmaydi', async () => {
    const p = await ctx.makeProduct(seller);
    for (const quantity of [-5, 0, 1.5, 'abc']) {
        const r = await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id, quantity } });
        assert.equal(r.status, 400, String(quantity));
    }
    const cart = await ctx.api('GET', '/api/cart', { token: customer.token });
    assert.ok(!cart.body.some((x) => x.product_id === p.id));
});

test('cart: yo\'q mahsulot 404', async () => {
    const r = await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: 999999999 } });
    assert.equal(r.status, 404);
});

test('cart: GET javobida stock_qty bor', async () => {
    const p = await ctx.makeProduct(seller, { stock: 4 });
    await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id, quantity: 1 } });
    const row = (await ctx.api('GET', '/api/cart', { token: customer.token })).body.find((x) => x.product_id === p.id);
    assert.equal(row.stock_qty, 4);
});
