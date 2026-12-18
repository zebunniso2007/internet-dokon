// Mahsulotlar: GET, CRUD, ruxsatlar, /mine, o'chirish qoidalari
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, PRODUCT_DEFAULTS, rnd } = require('./helpers');
const { execute } = require('../src/config/db');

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
        token: user.token, body: { ...PRODUCT_DEFAULTS, name, price: 2550, stock_qty: 7, category_id: cat.id, ...extra }
    });
    assert.equal(r.status, 201);
    const mine = await ctx.api('GET', '/api/products/mine', { token: user.token });
    return mine.body.find((p) => p.name === name);
}

test('POST /products: sotuvchi yaratadi, seller_id o\'ziniki', async () => {
    const p = await createViaApi(seller);
    assert.ok(p);
    assert.equal(p.seller_id, seller.id);
    assert.equal(Number(p.price), 2550);
    assert.equal(p.stock_qty, 7);
});

test('POST /products: name/price yo\'q 400, mijoz 403, tokensiz 401', async () => {
    assert.equal((await ctx.api('POST', '/api/products', { token: seller.token, body: { price: 5 } })).status, 400);
    assert.equal((await ctx.api('POST', '/api/products', { token: seller.token, body: { name: pname() } })).status, 400);
    assert.equal((await ctx.api('POST', '/api/products', { token: customer.token, body: { name: pname(), price: 5 } })).status, 403);
    assert.equal((await ctx.api('POST', '/api/products', { body: { name: pname(), price: 5 } })).status, 401);
});

// --- Yangi majburiy qoidalar: nom, tavsif, kategoriya, rasm, narx ---

test('POST /products: qisqa nom, qisqa tavsif, kategoriyasiz, rasmsiz, arzon narx rad etiladi', async () => {
    const valid = () => ({ ...PRODUCT_DEFAULTS, name: pname(), category_id: cat.id });
    const cases = [
        ['qisqa nom (2 belgi)', { ...valid(), name: 'ab' }, /nomi kamida 3/],
        ['bo\'sh joydan iborat nom', { ...valid(), name: '   ' }, /nomi kamida 3/],
        ['qisqa tavsif (9 belgi)', { ...valid(), description: '123456789' }, /Tavsif kamida 10/],
        ['tavsifsiz', (() => { const b = valid(); delete b.description; return b; })(), /Tavsif kamida 10/],
        ['kategoriyasiz', (() => { const b = valid(); delete b.category_id; return b; })(), /Kategoriyani tanlang/],
        ['kategoriya null', { ...valid(), category_id: null }, /Kategoriyani tanlang/],
        ['rasmsiz', (() => { const b = valid(); delete b.image_url; return b; })(), /rasmi majburiy/],
        ['bo\'sh rasm', { ...valid(), image_url: '' }, /rasmi majburiy/],
        ['http:// rasm havolasi', { ...valid(), image_url: 'http://example.test/rasm.png' }, /https:\/\/ bilan boshlanishi/],
        ['HTTP:// (katta harf) rasm havolasi', { ...valid(), image_url: 'HTTP://example.test/rasm.png' }, /https:\/\/ bilan boshlanishi/],
        ['ftp:// rasm havolasi', { ...valid(), image_url: 'ftp://example.test/rasm.png' }, /https:\/\/ bilan boshlanishi/],
        ['noto\'g\'ri /uploads/ nomi', { ...valid(), image_url: '/uploads/../../etc/passwd' }, /https:\/\/ bilan boshlanishi/],
        ['narx 999 (1000 dan kam)', { ...valid(), price: 999 }, /kamida 1000/],
        ['narx 0', { ...valid(), price: 0 }, /kamida 1000/],
        ['kasr narx', { ...valid(), price: 1500.5 }, /butun son/],
        ['matn narx', { ...valid(), price: 'abc' }, /butun son/]
    ];
    for (const [nom, body, re] of cases) {
        const r = await ctx.api('POST', '/api/products', { token: seller.token, body });
        assert.equal(r.status, 400, nom);
        assert.match(r.body.message, re, nom);
    }
    // chegaraviy to'g'ri qiymatlar: nom 3 belgi, tavsif 10 belgi, narx 1000
    try {
        const edge = await ctx.api('POST', '/api/products', {
            token: seller.token,
            body: { ...valid(), name: 'abc', description: '1234567890', price: 1000 }
        });
        assert.equal(edge.status, 201);
    } finally {
        // 3 belgili nom wave_test_ bilan boshlanmaydi, shuning uchun umumiy tozalash uni topolmaydi:
        // assert yiqilsa ham o'zimiz o'chiramiz
        await execute('DELETE FROM products WHERE name = ? AND seller_id = ?', ['abc', seller.id]);
    }
    // juda katta narx rad etiladi
    const huge = await ctx.api('POST', '/api/products', { token: seller.token, body: { ...valid(), price: 100000000 } });
    assert.equal(huge.status, 400);
});

test('PUT /products/:id: tahrirlashda ham majburiy maydonlar tekshiriladi', async () => {
    const p = await createViaApi(seller);
    const put = (body) => ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body });
    const valid = { ...PRODUCT_DEFAULTS, name: pname(), category_id: cat.id };
    assert.equal((await put({ ...valid, name: 'ab' })).status, 400);
    assert.equal((await put({ ...valid, description: 'qisqa' })).status, 400);
    assert.equal((await put({ ...valid, category_id: null })).status, 400);
    assert.equal((await put({ ...valid, image_url: '' })).status, 400);
    assert.equal((await put({ ...valid, image_url: 'http://example.test/a.png' })).status, 400);
    assert.equal((await put({ ...valid, image_url: 'https://example.test/a.png' })).status, 200);
    assert.equal((await put({ ...valid, price: 500 })).status, 400);
    assert.equal((await put({ ...valid, price: 1500.5 })).status, 400);
    assert.equal((await put(valid)).status, 200);
    // tavsifi/kategoriyasi/rasmi yo'q eski mahsulot: berilmasa ham rad etiladi
    const legacy = await execute('INSERT INTO products (name, price, stock_qty, seller_id) VALUES (?, 2000, 1, ?)', [pname(), seller.id]);
    const r = await ctx.api('PUT', `/api/products/${legacy.insertId}`, { token: seller.token, body: { name: pname(), price: 2000 } });
    assert.equal(r.status, 400);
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
    const body = { ...PRODUCT_DEFAULTS, name: pname(), price: 1999, stock_qty: 3, category_id: cat.id };
    const own = await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body });
    assert.equal(own.status, 200);
    const got = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(got.body.name, body.name);
    assert.equal(Number(got.body.price), 1999);
    const adm = await ctx.api('PUT', `/api/products/${p.id}`, { token: admin.token, body: { ...body, price: 2000 } });
    assert.equal(adm.status, 200);
});

test('PUT /products/:id: begona sotuvchi 403, mijoz 403, yo\'q id 404', async () => {
    const p = await ctx.makeProduct(seller);
    const body = { ...PRODUCT_DEFAULTS, name: pname(), stock_qty: 1, category_id: cat.id };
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
