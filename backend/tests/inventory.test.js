// T1: ombor (stock_qty) mantig'i va tranzaksiyalar
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, CONTACT } = require('./helpers');
const { execute, withTransaction } = require('../src/config/db');

const ctx = createContext();
let admin, seller;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller' });
});
after(() => ctx.stop());

async function stockOf(productId) {
    const rows = await execute('SELECT stock_qty FROM products WHERE id = ?', [productId]);
    return rows[0].stock_qty;
}

test('withTransaction: xatoda rollback, muvaffaqiyatda commit', async () => {
    const p = await ctx.makeProduct(seller, { stock: 5 });
    await assert.rejects(withTransaction(async (conn) => {
        await conn.execute('UPDATE products SET stock_qty = 0 WHERE id = ?', [p.id]);
        throw new Error('sinov xatosi');
    }), /sinov xatosi/);
    assert.equal(await stockOf(p.id), 5, 'rollback bo\'lishi kerak');
    const r = await withTransaction(async (conn) => {
        await conn.execute('UPDATE products SET stock_qty = 7 WHERE id = ?', [p.id]);
        return 'ok';
    });
    assert.equal(r, 'ok');
    assert.equal(await stockOf(p.id), 7);
});

test('cart: ombor 0 mahsulot 400 "omborda tugagan"', async () => {
    const customer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 0 });
    const r = await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id, quantity: 1 } });
    assert.equal(r.status, 400);
    assert.equal(r.body.message, 'Bu mahsulot omborda tugagan');
});

test('cart: savatdagi + yangi > ombor bo\'lsa 400, miqdor o\'zgarmaydi', async () => {
    const customer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 3 });
    assert.equal((await ctx.api('POST', '/api/cart', {
        token: customer.token, body: { product_id: p.id, quantity: 2 }
    })).status, 201);
    const r = await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: p.id, quantity: 2 } });
    assert.equal(r.status, 400);
    assert.equal(r.body.message, 'Omborda faqat 3 dona bor, savatingizda 2 dona');
    // birdaniga ombordan ko'p ham 400
    const other = await ctx.makeUser();
    const r2 = await ctx.api('POST', '/api/cart', { token: other.token, body: { product_id: p.id, quantity: 4 } });
    assert.equal(r2.status, 400);
    const row = (await ctx.api('GET', '/api/cart', { token: customer.token })).body.find((x) => x.product_id === p.id);
    assert.equal(row.quantity, 2);
    // aynan ombor miqdorigacha qo'shish mumkin
    assert.equal((await ctx.api('POST', '/api/cart', {
        token: customer.token, body: { product_id: p.id, quantity: 1 }
    })).status, 201);
});

test('POST /orders: narx mijozdan emas, bazadan olinadi', async () => {
    const customer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { price: 100, stock: 5 });
    await ctx.api('POST', '/api/cart', {
        token: customer.token, body: { product_id: p.id, quantity: 2, price: 1 }
    });
    const o = await ctx.api('POST', '/api/orders', {
        token: customer.token, body: { ...CONTACT, total: 1, total_price: 1, price: 1 }
    });
    assert.equal(o.status, 201);
    assert.equal(Number(o.body.total), 200);
    const orders = await execute('SELECT total_price FROM orders WHERE id = ?', [o.body.order_id]);
    assert.equal(Number(orders[0].total_price), 200);
    const items = await execute('SELECT price FROM order_items WHERE order_id = ?', [o.body.order_id]);
    assert.equal(Number(items[0].price), 100);
});

test('POST /orders: bir qator yetmasa butun buyurtma bekor, boshqa mahsulot ombori ham o\'zgarmaydi', async () => {
    const customer = await ctx.makeUser();
    const ok = await ctx.makeProduct(seller, { stock: 5 });
    const low = await ctx.makeProduct(seller, { stock: 5 });
    await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: ok.id, quantity: 2 } });
    await ctx.api('POST', '/api/cart', { token: customer.token, body: { product_id: low.id, quantity: 4 } });
    await execute('UPDATE products SET stock_qty = 3 WHERE id = ?', [low.id]);
    const r = await ctx.api('POST', '/api/orders', { token: customer.token, body: CONTACT });
    assert.equal(r.status, 400);
    assert.ok(r.body.message.includes(low.name));
    assert.equal(await stockOf(ok.id), 5);
    assert.equal(await stockOf(low.id), 3);
    const cnt = await execute('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [customer.id]);
    assert.equal(cnt[0].n, 0);
});

test('PUT /orders/:id/cancel: ombor tiklanadi', async () => {
    const customer = await ctx.makeUser();
    const p1 = await ctx.makeProduct(seller, { stock: 5 });
    const p2 = await ctx.makeProduct(seller, { stock: 4 });
    const id = await ctx.makeOrder(customer, [
        { productId: p1.id, quantity: 2 }, { productId: p2.id, quantity: 4 }
    ]);
    assert.equal(await stockOf(p1.id), 3);
    assert.equal(await stockOf(p2.id), 0);
    const r = await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: customer.token });
    assert.equal(r.status, 200);
    assert.equal(await stockOf(p1.id), 5);
    assert.equal(await stockOf(p2.id), 4);
    // qayta bekor qilish 400 va ombor ikki marta oshmaydi
    assert.equal((await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: customer.token })).status, 400);
    assert.equal(await stockOf(p1.id), 5);
});

test('PUT /orders/:id/cancel: begona bekor qila olmaydi, ombor o\'zgarmaydi', async () => {
    const customer = await ctx.makeUser();
    const stranger = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 5 });
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 2 }]);
    assert.equal((await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: stranger.token })).status, 404);
    assert.equal(await stockOf(p.id), 3);
});

test('admin: boshqa holatdan cancelled ga o\'tganda ombor tiklanadi', async () => {
    const customer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 5 });
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 3 }]);
    assert.equal((await ctx.api('PUT', `/api/orders/${id}/status`, {
        token: admin.token, body: { status: 'paid' }
    })).status, 200);
    assert.equal(await stockOf(p.id), 2, 'paid ombor tiklamaydi');
    const r = await ctx.api('PUT', `/api/orders/${id}/status`, { token: admin.token, body: { status: 'cancelled' } });
    assert.equal(r.status, 200);
    assert.equal(await stockOf(p.id), 5);
});

test('admin: cancelled buyurtma holatini o\'zgartirib bo\'lmaydi (400), ombor o\'zgarmaydi', async () => {
    const customer = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 5 });
    const id = await ctx.makeOrder(customer, [{ productId: p.id, quantity: 2 }]);
    await ctx.api('PUT', `/api/orders/${id}/cancel`, { token: customer.token });
    assert.equal(await stockOf(p.id), 5);
    for (const status of ['pending', 'paid', 'cancelled']) {
        const r = await ctx.api('PUT', `/api/orders/${id}/status`, { token: admin.token, body: { status } });
        assert.equal(r.status, 400, status);
    }
    assert.equal(await stockOf(p.id), 5, 'ikki marta tiklanmasligi kerak');
    const got = await ctx.api('GET', `/api/orders/${id}`, { token: admin.token });
    assert.equal(got.body.status, 'cancelled');
});

test('parallel buyurtmalar: stock=1, ikki mijoz bir vaqtda - aynan biri 201, ombor 0', async () => {
    const a = await ctx.makeUser();
    const b = await ctx.makeUser();
    const p = await ctx.makeProduct(seller, { stock: 1 });
    // Ikkalasi ham savatga qo'sha oladi (savat omborni band qilmaydi)
    for (const u of [a, b]) {
        const add = await ctx.api('POST', '/api/cart', { token: u.token, body: { product_id: p.id, quantity: 1 } });
        assert.equal(add.status, 201);
    }
    const results = await Promise.all([
        ctx.api('POST', '/api/orders', { token: a.token, body: CONTACT }),
        ctx.api('POST', '/api/orders', { token: b.token, body: CONTACT })
    ]);
    const statuses = results.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 400]);
    assert.equal(await stockOf(p.id), 0);
    const items = await execute('SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?', [p.id]);
    assert.equal(items[0].n, 1);
});

test('parallel buyurtmalar: stock=5, 4 mijoz 2 tadan - ko\'pi bilan 2 tasi o\'tadi, ombor manfiy emas', async () => {
    const p = await ctx.makeProduct(seller, { stock: 5 });
    const users = [];
    for (let i = 0; i < 4; i++) {
        const u = await ctx.makeUser();
        await ctx.api('POST', '/api/cart', { token: u.token, body: { product_id: p.id, quantity: 2 } });
        users.push(u);
    }
    const results = await Promise.all(users.map((u) => ctx.api('POST', '/api/orders', { token: u.token, body: CONTACT })));
    const ok = results.filter((r) => r.status === 201).length;
    const bad = results.filter((r) => r.status === 400).length;
    assert.equal(ok, 2);
    assert.equal(bad, 2);
    assert.equal(await stockOf(p.id), 1);
});

test('withTransaction: deadlock (1213) da qayta urinadi, boshqa xatoda urinmaydi', async () => {
    let urinish = 0;
    const natija = await withTransaction(async () => {
        urinish++;
        if (urinish < 3) throw Object.assign(new Error('deadlock'), { errno: 1213, code: 'ER_LOCK_DEADLOCK' });
        return 'ok';
    });
    assert.equal(natija, 'ok');
    assert.equal(urinish, 3);

    // har doim deadlock: 1 + 2 qayta urinishdan keyin xato tashlanadi
    let jami = 0;
    await assert.rejects(withTransaction(async () => {
        jami++;
        throw Object.assign(new Error('deadlock'), { errno: 1213 });
    }), /deadlock/);
    assert.equal(jami, 3);

    // boshqa xato: qayta urinish yo'q
    let boshqa = 0;
    await assert.rejects(withTransaction(async () => {
        boshqa++;
        throw new Error('boshqa xato');
    }), /boshqa xato/);
    assert.equal(boshqa, 1);
});
