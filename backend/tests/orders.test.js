// Buyurtmalar: yaratish, /my, cancel, admin, /:id
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, CONTACT } = require('./helpers');
const { execute } = require('../src/config/db');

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

test('orders: tokensiz 401', async () => {
    assert.equal((await ctx.api('POST', '/api/orders')).status, 401);
    assert.equal((await ctx.api('GET', '/api/orders/my')).status, 401);
    assert.equal((await ctx.api('GET', '/api/orders')).status, 401);
    assert.equal((await ctx.api('GET', '/api/orders/1')).status, 401);
    assert.equal((await ctx.api('PUT', '/api/orders/1/cancel')).status, 401);
    assert.equal((await ctx.api('PUT', '/api/orders/1/status', { body: { status: 'paid' } })).status, 401);
});

test('POST /orders: bo\'sh savat 400', async () => {
    const r = await ctx.api('POST', '/api/orders', { token: stranger.token, body: CONTACT });
    assert.equal(r.status, 400);
});

test('POST /orders: savatdan buyurtma, jami narx, savat tozalanadi', async () => {
    const p1 = await ctx.makeProduct(seller, { price: 10 });
    const p2 = await ctx.makeProduct(seller, { price: 2.5 });
    const id = await ctx.makeOrder(customer, [
        { productId: p1.id, quantity: 2 }, { productId: p2.id, quantity: 4 }
    ]);
    const my = await ctx.api('GET', '/api/orders/my', { token: customer.token });
    const o = my.body.find((x) => x.id === id);
    assert.ok(o);
    assert.equal(Number(o.total_price), 30);
    assert.equal(o.status, 'pending');
    const cart = await ctx.api('GET', '/api/cart', { token: customer.token });
    assert.equal(cart.body.length, 0);
    const items = await execute('SELECT product_id, quantity, price FROM order_items WHERE order_id = ?', [id]);
    assert.equal(items.length, 2);
});

test('POST /orders: ombor sonini kamaytiradi', async () => {
    const p = await ctx.makeProduct(seller, { stock: 5 });
    await ctx.makeOrder(customer, [{ productId: p.id, quantity: 2 }]);
    const got = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(got.body.stock_qty, 3);
});

test('POST /orders: ombordagidan ko\'p buyurtma 400, hech narsa yozilmaydi', async () => {
    const p = await ctx.makeProduct(seller, { stock: 3 });
    const add = await ctx.api('POST', '/api/cart', { token: stranger.token, body: { product_id: p.id, quantity: 3 } });
    assert.equal(add.status, 201);
    // Savatga qo'shilgandan keyin ombor kamaydi (masalan sotuvchi o'zgartirdi)
    await execute('UPDATE products SET stock_qty = 1 WHERE id = ?', [p.id]);
    const r = await ctx.api('POST', '/api/orders', { token: stranger.token, body: CONTACT });
    assert.equal(r.status, 400);
    assert.ok(r.body.message.includes(p.name), 'xabarda mahsulot nomi bo\'lishi kerak');
    const got = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(got.body.stock_qty, 1);
    const orders = await execute('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [stranger.id]);
    assert.equal(orders[0].n, 0);
    const cart = await ctx.api('GET', '/api/cart', { token: stranger.token });
    assert.equal(cart.body.length, 1, 'savat joyida qolishi kerak');
    await execute('DELETE FROM cart_items WHERE user_id = ?', [stranger.id]);
});

test('GET /orders/my: faqat o\'z buyurtmalari', async () => {
    const p = await ctx.makeProduct(seller);
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    const mine = await ctx.api('GET', '/api/orders/my', { token: customer.token });
    assert.ok(mine.body.some((x) => x.id === id));
    const theirs = await ctx.api('GET', '/api/orders/my', { token: stranger.token });
    assert.ok(!theirs.body.some((x) => x.id === id));
});

test('PUT /orders/:id/cancel: egasi pending buyurtmani bekor qiladi, qayta 400', async () => {
    const p = await ctx.makeProduct(seller);
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    const r = await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: customer.token });
    assert.equal(r.status, 200);
    const again = await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: customer.token });
    assert.equal(again.status, 400);
});

test('PUT /orders/:id/cancel: begona 404, pending bo\'lmasa 400', async () => {
    const p = await ctx.makeProduct(seller);
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    assert.equal((await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: stranger.token })).status, 404);
    assert.equal((await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: admin.token })).status, 404);
    await ctx.api('PUT', `/api/orders/${id}/status`, { token: admin.token, body: { status: 'paid' } });
    assert.equal((await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: customer.token })).status, 400);
    assert.equal((await ctx.api('PUT', '/api/orders/999999999/cancel', { token: customer.token })).status, 404);
});

test('admin: GET /orders ro\'yxat (email bilan), PUT status o\'zgartiradi', async () => {
    const p = await ctx.makeProduct(seller);
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    const list = await ctx.api('GET', '/api/orders', { token: admin.token });
    assert.equal(list.status, 200);
    const o = list.body.find((x) => x.id === id);
    assert.ok(o);
    assert.equal(o.email, customer.email);
    const st = await ctx.api('PUT', `/api/orders/${id}/status`, { token: admin.token, body: { status: 'shipped' } });
    assert.equal(st.status, 200);
    const got = await ctx.api('GET', `/api/orders/${id}`, { token: admin.token });
    assert.equal(got.body.status, 'shipped');
});

test('mijoz va sotuvchi admin yo\'llariga 403', async () => {
    for (const u of [customer, seller]) {
        assert.equal((await ctx.api('GET', '/api/orders', { token: u.token })).status, 403);
        assert.equal((await ctx.api('PUT', '/api/orders/1/status', { token: u.token, body: { status: 'paid' } })).status, 403);
    }
});

test('PUT /orders/:id/status: noto\'g\'ri status 400, holat o\'zgarmaydi', async () => {
    const p = await ctx.makeProduct(seller);
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    for (const status of ['nomalum', '', undefined, 5]) {
        const r = await ctx.api('PUT', `/api/orders/${id}/status`, { token: admin.token, body: { status } });
        assert.equal(r.status, 400, String(status));
    }
    const got = await ctx.api('GET', `/api/orders/${id}`, { token: admin.token });
    assert.equal(got.body.status, 'pending');
});

test('PUT /orders/:id/status: yo\'q buyurtma 404', async () => {
    const r = await ctx.api('PUT', '/api/orders/999999999/status', { token: admin.token, body: { status: 'paid' } });
    assert.equal(r.status, 404);
});

test('GET /orders/:id: egasi 200 (user_id yo\'q, items bor), admin 200', async () => {
    const p = await ctx.makeProduct(seller, { price: 7 });
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 3 }]);
    const own = await ctx.api('GET', `/api/orders/${id}`, { token: customer.token });
    assert.equal(own.status, 200);
    assert.equal(own.body.id, id);
    assert.equal(own.body.user_id, undefined);
    assert.equal(Number(own.body.total_price), 21);
    assert.equal(own.body.items.length, 1);
    assert.equal(own.body.items[0].product_id, p.id);
    assert.equal(own.body.items[0].product_name, p.name);
    assert.equal(own.body.items[0].quantity, 3);
    const adm = await ctx.api('GET', `/api/orders/${id}`, { token: admin.token });
    assert.equal(adm.status, 200);
    assert.equal(adm.body.user_id, undefined);
});

test('GET /orders/:id: begona 404, yo\'q va noto\'g\'ri id 404', async () => {
    const p = await ctx.makeProduct(seller);
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 1 }]);
    assert.equal((await ctx.api('GET', `/api/orders/${id}`, { token: stranger.token })).status, 404);
    assert.equal((await ctx.api('GET', '/api/orders/999999999', { token: customer.token })).status, 404);
    for (const bad of ['abc', '0', '-1', '1.5']) {
        assert.equal((await ctx.api('GET', `/api/orders/${bad}`, { token: customer.token })).status, 404, bad);
    }
});
