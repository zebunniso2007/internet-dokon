// T7: GET /api/products sahifalash, saralash va qidiruv
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX } = require('./helpers');

const ctx = createContext();
let cat;
let products; // narxlari 30, 10, 20, 50, 40 bo'lgan 5 ta mahsulot (shu tartibda yaratilgan)
const PRICES = [30, 10, 20, 50, 40];

before(async () => {
    await ctx.start();
    const seller = await ctx.makeUser({ role: 'seller' });
    cat = await ctx.makeCategory();
    products = [];
    for (const price of PRICES) {
        products.push(await ctx.makeProduct(seller, { price, categoryId: cat.id }));
    }
});
after(() => ctx.stop());

// Bazadagi boshqa mahsulotlar xalaqit bermasligi uchun hamma so'rov shu kategoriya bilan cheklanadi
const url = (qs) => `/api/products?category_id=${cat.id}${qs ? '&' + qs : ''}`;
const prices = (items) => items.map((p) => Number(p.price));

test('page/limit yo\'q: avvalgidek to\'liq massiv', async () => {
    const r = await ctx.api('GET', url());
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body));
    assert.equal(r.body.length, 5);
});

test('page/limit yo\'q, sort bor: massiv saralanadi', async () => {
    const r = await ctx.api('GET', url('sort=arzon'));
    assert.ok(Array.isArray(r.body));
    assert.deepEqual(prices(r.body), [10, 20, 30, 40, 50]);
});

test('page va limit: obyekt shakli, total va has_more', async () => {
    const r = await ctx.api('GET', url('page=1&limit=2'));
    assert.equal(r.status, 200);
    assert.equal(r.body.items.length, 2);
    assert.equal(r.body.total, 5);
    assert.equal(r.body.page, 1);
    assert.equal(r.body.limit, 2);
    assert.equal(r.body.has_more, true);
});

test('oxirgi sahifa: has_more false, qolgan bitta mahsulot', async () => {
    const r = await ctx.api('GET', url('page=3&limit=2'));
    assert.equal(r.body.items.length, 1);
    assert.equal(r.body.has_more, false);
});

test('mavjud bo\'lmagan sahifa: bo\'sh ro\'yxat, xato emas', async () => {
    const r = await ctx.api('GET', url('page=4&limit=2'));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items, []);
    assert.equal(r.body.total, 5);
    assert.equal(r.body.has_more, false);
});

test('faqat limit berilsa ham obyekt qaytadi, page=1', async () => {
    const r = await ctx.api('GET', url('limit=2'));
    assert.equal(r.body.page, 1);
    assert.equal(r.body.items.length, 2);
});

test('sort=arzon va sort=qimmat to\'g\'ri tartibda', async () => {
    const a = await ctx.api('GET', url('page=1&limit=5&sort=arzon'));
    assert.deepEqual(prices(a.body.items), [10, 20, 30, 40, 50]);
    const q = await ctx.api('GET', url('page=1&limit=5&sort=qimmat'));
    assert.deepEqual(prices(q.body.items), [50, 40, 30, 20, 10]);
});

test('standart saralash (yangi): oxirgi qo\'shilgan birinchi', async () => {
    const r = await ctx.api('GET', url('page=1&limit=5'));
    const ids = r.body.items.map((p) => p.id);
    assert.deepEqual(ids, products.map((p) => p.id).reverse());
});

test('sahifalar birlashtirilsa to\'liq saralangan ro\'yxat chiqadi, takror yo\'q', async () => {
    const all = [];
    for (let page = 1; page <= 3; page++) {
        const r = await ctx.api('GET', url(`page=${page}&limit=2&sort=arzon`));
        all.push(...r.body.items);
    }
    assert.deepEqual(prices(all), [10, 20, 30, 40, 50]);
    assert.equal(new Set(all.map((p) => p.id)).size, 5);
});

test('noto\'g\'ri qiymatlar: 200 va xavfsiz standart (page 1, limit 12, sort yangi)', async () => {
    const r = await ctx.api('GET', url('page=abc&limit=-5&sort=xyz'));
    assert.equal(r.status, 200);
    assert.equal(r.body.page, 1);
    assert.equal(r.body.limit, 12);
    assert.deepEqual(r.body.items.map((p) => p.id), products.map((p) => p.id).reverse());
});

test('page=0 va page=-3: 1-sahifaga qaytadi', async () => {
    for (const bad of ['0', '-3']) {
        const r = await ctx.api('GET', url(`page=${bad}&limit=2`));
        assert.equal(r.status, 200);
        assert.equal(r.body.page, 1);
    }
});

test('limit=999: eng ko\'pi 50 ga cheklanadi', async () => {
    const r = await ctx.api('GET', url('page=1&limit=999'));
    assert.equal(r.body.limit, 50);
});

test('juda katta page: 500 emas, bo\'sh ro\'yxat', async () => {
    const r = await ctx.api('GET', url('page=99999999999999999999&limit=50'));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items, []);
});

test('sort ichiga SQL yuborilsa e\'tiborga olinmaydi (oq ro\'yxat)', async () => {
    const r = await ctx.api('GET', url('sort=' + encodeURIComponent('price; DROP TABLE products')));
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 5);
    // jadval joyida: yana so'rov ishlaydi
    assert.equal((await ctx.api('GET', url())).body.length, 5);
});

test('q: nom bo\'yicha qidiruv (katta-kichik harf farqsiz)', async () => {
    const target = products[2];
    const r = await ctx.api('GET', url(`q=${encodeURIComponent(target.name.toUpperCase())}`));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.map((p) => p.id), [target.id]);
});

test('q: umumiy prefiks hammasini topadi, kategoriya filtri bilan birga', async () => {
    const r = await ctx.api('GET', url(`page=1&limit=12&q=${encodeURIComponent(PREFIX)}`));
    assert.equal(r.body.total, 5);
});

test('q: % va _ oddiy belgi sifatida qidiriladi, hammasiga mos kelmaydi', async () => {
    const pct = await ctx.api('GET', url(`q=${encodeURIComponent('%')}`));
    assert.equal(pct.body.length, 0);
    const bs = await ctx.api('GET', url(`q=${encodeURIComponent('\\')}`));
    assert.equal(bs.body.length, 0);
});

test('q: mos kelmasa bo\'sh, total 0', async () => {
    const r = await ctx.api('GET', url(`page=1&limit=12&q=${encodeURIComponent('yo\'q_bunday_nom_xyz')}`));
    assert.equal(r.status, 200);
    assert.equal(r.body.total, 0);
    assert.deepEqual(r.body.items, []);
});

test('category_id noto\'g\'ri turda (massiv, obyekt, matn): 400, 500 emas', async () => {
    for (const qs of [`category_id=${cat.id}&category_id=${cat.id}`, 'category_id[a]=1', 'category_id=abc', 'category_id=1%20OR%201%3D1']) {
        const r = await ctx.api('GET', `/api/products?${qs}`);
        assert.equal(r.status, 400, qs);
    }
});

test('category_id bo\'sh qator: filtr qo\'llanmaydi (200)', async () => {
    const r = await ctx.api('GET', '/api/products?category_id=&page=1&limit=1');
    assert.equal(r.status, 200);
});

test('juda uzun q: 100 belgigacha qisqartiriladi, 500 emas', async () => {
    const r = await ctx.api('GET', url(`q=${'a'.repeat(5000)}`));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, []);
});

test('page MAX_PAGE (1000) dan oshsa cheklanadi', async () => {
    const r = await ctx.api('GET', url('page=5000&limit=2'));
    assert.equal(r.status, 200);
    assert.equal(r.body.page, 1000);
});
