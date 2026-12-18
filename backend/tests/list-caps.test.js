// Cheksiz ro'yxatlarga qattiq yuqori chegara (MAX_LIST_ROWS = 1000): javob formati (massiv) o'zgarmaydi.
// Barcha yozuvlar wave_test_ prefiksi bilan yaratiladi va ctx.stop() da o'chiriladi.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, PRODUCT_DEFAULTS, rnd } = require('./helpers');
const { execute } = require('../src/config/db');
const { MAX_LIST_ROWS } = require('../src/config/limits');

const ctx = createContext();
const EXTRA = 5; // chegaradan nechta ortiq yozuv yaratiladi
let admin, seller, customer, firstProductId;

before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller' });
    customer = await ctx.makeUser();
    const total = MAX_LIST_ROWS + EXTRA;

    // 1005 ta mahsulot (bitta so'rovda)
    const pRows = [];
    const pParams = [];
    for (let i = 0; i < total; i++) {
        pRows.push('(?, ?, ?, ?, ?, ?)');
        pParams.push(`${PREFIX}cap_${rnd()}`, PRODUCT_DEFAULTS.description, 10, 5, PRODUCT_DEFAULTS.image_url, seller.id);
    }
    await execute(`INSERT INTO products (name, description, price, stock_qty, image_url, seller_id) VALUES ${pRows.join(',')}`, pParams);
    const prods = await execute('SELECT id FROM products WHERE seller_id = ? ORDER BY id', [seller.id]);
    firstProductId = prods[0].id;

    // 1005 ta buyurtma va har birida 1 ta qator
    const oRows = [];
    const oParams = [];
    for (let i = 0; i < total; i++) {
        oRows.push('(?, ?, ?, ?)');
        oParams.push(customer.id, 10, '+998901234567', 'Toshkent, sinov manzili');
    }
    await execute(`INSERT INTO orders (user_id, total_price, phone, address) VALUES ${oRows.join(',')}`, oParams);
    const orders = await execute('SELECT id FROM orders WHERE user_id = ?', [customer.id]);
    const iRows = [];
    const iParams = [];
    for (const o of orders) {
        iRows.push('(?, ?, ?, ?)');
        iParams.push(o.id, firstProductId, 1, 10);
    }
    await execute(`INSERT INTO order_items (order_id, product_id, quantity, price) VALUES ${iRows.join(',')}`, iParams);
});
after(() => ctx.stop());

test('chegara 1000', () => {
    assert.equal(MAX_LIST_ROWS, 1000);
});

test('GET /api/products/mine: sotuvchiga ko\'pi bilan 1000 ta, massiv, id o\'sish tartibida, eng yangilari bor', async () => {
    const r = await ctx.api('GET', '/api/products/mine', { token: seller.token });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body));
    assert.equal(r.body.length, MAX_LIST_ROWS);
    const ids = r.body.map((p) => p.id);
    assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
    assert.ok(!ids.includes(firstProductId), 'eng eskilari tushib qoladi, eng yangilari qoladi');
    assert.deepEqual(Object.keys(r.body[0]).sort(), ['category_id', 'description', 'id', 'image_url', 'name', 'price', 'seller_id', 'stock_qty']);
});

test('GET /api/products/admin/list: ko\'pi bilan 1000 ta, massiv', async () => {
    const r = await ctx.api('GET', '/api/products/admin/list', { token: admin.token });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body));
    assert.equal(r.body.length, MAX_LIST_ROWS);
    assert.ok('seller_name' in r.body[0]);
});

test('GET /api/orders (admin): ko\'pi bilan 1000 ta buyurtma, har birida items massivi', async () => {
    const r = await ctx.api('GET', '/api/orders', { token: admin.token });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body));
    assert.equal(r.body.length, MAX_LIST_ROWS);
    assert.ok(Array.isArray(r.body[0].items));
});

test('GET /api/orders/seller: ko\'pi bilan 1000 ta qator, massiv', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: seller.token });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body));
    assert.equal(r.body.length, MAX_LIST_ROWS);
    assert.ok('order_id' in r.body[0] && 'product_name' in r.body[0]);
});

// ---- LOW-6: /orders/my chegarasi va X-Total-Truncated sarlavhasi ----
async function rawGet(path, token) {
    const res = await fetch(`http://127.0.0.1:${ctx.server.address().port}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, truncated: res.headers.get('x-total-truncated'), body: await res.json() };
}

test('GET /api/orders/my: ko\'pi bilan 1000 ta, eng yangisi birinchi, massiv, sarlavhasiz', async () => {
    const r = await rawGet('/api/orders/my', customer.token);
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body));
    assert.equal(r.body.length, MAX_LIST_ROWS);
    assert.ok(Array.isArray(r.body[0].items));
    assert.ok(r.body[0].id > r.body[MAX_LIST_ROWS - 1].id, 'eng yangisi birinchi');
    assert.equal(r.truncated, null);
});

test('admin ro\'yxatlari: chegaraga yetganda X-Total-Truncated: 1 sarlavhasi, JSON massiv o\'zgarmaydi', async () => {
    const orders = await rawGet('/api/orders', admin.token);
    assert.equal(orders.body.length, MAX_LIST_ROWS);
    assert.equal(orders.truncated, '1');
    const products = await rawGet('/api/products/admin/list', admin.token);
    assert.equal(products.body.length, MAX_LIST_ROWS);
    assert.equal(products.truncated, '1');
});
