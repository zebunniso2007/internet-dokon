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
    // rasm bo'sh bo'lsa xato emas: eski rasm saqlanadi (batafsil: pastdagi alohida testlar)
    assert.equal((await put({ ...valid, image_url: '' })).status, 200);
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

// --- Demo rasmlar (/assets/demo/) va rasm majburiyligi faqat yangi mahsulotga ---

const imageOf = async (id) => (await ctx.api('GET', `/api/products/${id}`)).body.image_url;

test('POST /products: /assets/demo/<nom>.(jpg|png|webp) rasm yo\'li qabul qilinadi', async () => {
    for (const image_url of ['/assets/demo/simsiz-quloqchin.jpg', '/assets/demo/a1-b2.png', '/assets/demo/0x.webp']) {
        const p = await createViaApi(seller, { image_url });
        assert.equal(await imageOf(p.id), image_url);
    }
});

test('POST /products: /assets/ ning boshqa yo\'llari rad etiladi', async () => {
    const bad = [
        '/assets/boshqa/x.jpg',          // boshqa papka
        '/assets/x.jpg',                 // /assets/ ildizi
        '/assets/demo/../x.jpg',         // yuqoriga chiqish
        '/assets/demo/X.jpg',            // katta harf
        '/assets/demo/a/b.jpg',          // ichki papka
        '/assets/demo/-a.jpg',           // tire bilan boshlanadi
        '/assets/demo/a.gif',            // ruxsat etilmagan kengaytma
        '/assets/demo/a.jpg?x=1',        // so'rov qismi
        '/assets/demo/a%2e.jpg',         // foiz bilan kodlangan belgi
        'assets/demo/a.jpg',             // boshida / yo'q
        '/assets/demo/.jpg',             // nom yo'q
        '//assets/demo/a.jpg'
    ];
    for (const image_url of bad) {
        const r = await ctx.api('POST', '/api/products', {
            token: seller.token, body: { ...PRODUCT_DEFAULTS, name: pname(), category_id: cat.id, image_url }
        });
        assert.equal(r.status, 400, image_url);
        assert.match(r.body.message, /https:\/\/ bilan boshlanishi/, image_url);
    }
});

test('POST /products: yangi mahsulot rasmsiz 400 (yo\'q, bo\'sh, null, bo\'sh joy)', async () => {
    const base = { ...PRODUCT_DEFAULTS, name: pname(), category_id: cat.id };
    const noImage = { ...base };
    delete noImage.image_url;
    for (const body of [noImage, { ...base, image_url: '' }, { ...base, image_url: null }, { ...base, image_url: '   ' }]) {
        const r = await ctx.api('POST', '/api/products', { token: seller.token, body });
        assert.equal(r.status, 400);
        assert.match(r.body.message, /rasmi majburiy/);
    }
});

test('PUT /products/:id: rasm yuborilmasa yoki bo\'sh bo\'lsa eski rasm saqlanadi (200)', async () => {
    const old = '/assets/demo/eski-rasm.jpg';
    const p = await createViaApi(seller, { image_url: old });
    const valid = { ...PRODUCT_DEFAULTS, category_id: cat.id };
    const noImage = { ...valid, name: pname(), price: 3000 };
    delete noImage.image_url;
    const cases = [
        ['image_url yo\'q', noImage],
        ['image_url bo\'sh satr', { ...valid, name: pname(), price: 3100, image_url: '' }],
        ['image_url null', { ...valid, name: pname(), price: 3200, image_url: null }],
        ['image_url bo\'sh joy', { ...valid, name: pname(), price: 3300, image_url: '   ' }]
    ];
    for (const [nom, body] of cases) {
        const r = await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body });
        assert.equal(r.status, 200, nom);
        const got = (await ctx.api('GET', `/api/products/${p.id}`)).body;
        assert.equal(got.image_url, old, nom);
        assert.equal(got.name, body.name, nom); // boshqa maydonlar yangilanadi
    }
});

test('PUT /products/:id: rasm yuborilsa tekshiriladi (https, /assets/demo/ ok; qolgani 400, eski rasm o\'zgarmaydi)', async () => {
    const old = 'https://example.test/eski.png';
    const p = await createViaApi(seller, { image_url: old });
    const put = (image_url) => ctx.api('PUT', `/api/products/${p.id}`, {
        token: seller.token, body: { ...PRODUCT_DEFAULTS, name: p.name, category_id: cat.id, image_url }
    });
    for (const bad of ['http://example.test/a.png', 'ftp://example.test/a.png', '/assets/boshqa/x.jpg',
        '/assets/demo/../x.jpg', '/assets/demo/X.jpg', '/assets/demo/a/b.jpg', 'javascript:alert(1)', 5]) {
        const r = await put(bad);
        assert.equal(r.status, 400, String(bad));
        assert.equal(await imageOf(p.id), old, String(bad));
    }
    assert.equal((await put('/assets/demo/yangi.webp')).status, 200);
    assert.equal(await imageOf(p.id), '/assets/demo/yangi.webp');
    assert.equal((await put('https://example.test/yangi.png')).status, 200);
    assert.equal(await imageOf(p.id), 'https://example.test/yangi.png');
});

test('PUT /products/:id: rasmsiz eski mahsulot rasm bo\'yicha xato bermaydi (boshqa qoidalar saqlanadi)', async () => {
    const legacy = await execute(
        'INSERT INTO products (name, description, price, stock_qty, category_id, seller_id) VALUES (?, ?, 2000, 1, ?, ?)',
        [pname(), PRODUCT_DEFAULTS.description, cat.id, seller.id]
    );
    const put = (body) => ctx.api('PUT', `/api/products/${legacy.insertId}`, { token: seller.token, body });
    // rasm yo'q, lekin tavsif va kategoriya bor: yangilanadi, rasm null qoladi
    const ok = await put({ name: pname(), price: 2500 });
    assert.equal(ok.status, 200);
    assert.equal(await imageOf(legacy.insertId), null);
    // tavsif/kategoriya/narx qoidalari PUT da o'zgarmagan
    assert.equal((await put({ name: pname(), price: 2500, description: 'qisqa' })).status, 400);
    assert.equal((await put({ name: pname(), price: 2500, category_id: null })).status, 400);
    assert.equal((await put({ name: pname(), price: 999 })).status, 400);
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
