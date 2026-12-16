// WP-8: kategoriyani tahrirlash va o'chirish (faqat admin)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, rnd } = require('./helpers');
const { execute } = require('../src/config/db');

const ctx = createContext();
let admin, seller, customer;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    customer = await ctx.makeUser();
});
after(() => ctx.stop());

const put = (id, body, token = admin.token) => ctx.api('PUT', `/api/categories/${id}`, { token, body });
const del = (id, token = admin.token) => ctx.api('DELETE', `/api/categories/${id}`, { token });

test('PUT: admin nomni o\'zgartiradi, bo\'sh joylar kesiladi', async () => {
    const c = await ctx.makeCategory();
    const name = `${PREFIX}yangi_${rnd()}`;
    const r = await put(c.id, { name: `  ${name}  ` });
    assert.equal(r.status, 200);
    assert.equal(r.body.category.name, name);
    const [row] = await execute('SELECT name FROM categories WHERE id = ?', [c.id]);
    assert.equal(row.name, name);
});

test('PUT: o\'z nomini qayta yuborish xato emas (200)', async () => {
    const c = await ctx.makeCategory();
    assert.equal((await put(c.id, { name: c.name })).status, 200);
});

test('PUT: bo\'sh, uzun va matn bo\'lmagan nom 400', async () => {
    const c = await ctx.makeCategory();
    assert.equal((await put(c.id, {})).status, 400);
    assert.equal((await put(c.id, { name: '   ' })).status, 400);
    assert.equal((await put(c.id, { name: 123 })).status, 400);
    assert.equal((await put(c.id, { name: 'x'.repeat(101) })).status, 400);
    // 100 belgi chegarada o'tadi (PREFIX uzun, shuning uchun prefikssiz nom yaratilmaydi: 100 ta belgi PREFIX bilan boshlanadi)
    const edge = (PREFIX + 'y'.repeat(100)).slice(0, 100);
    assert.equal((await put(c.id, { name: edge })).status, 200);
});

test('PUT: boshqa kategoriya nomi 409', async () => {
    const a = await ctx.makeCategory();
    const b = await ctx.makeCategory();
    const r = await put(b.id, { name: a.name });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /mavjud/);
});

test('PUT: yo\'q id 404, noto\'g\'ri id 400', async () => {
    assert.equal((await put(2147483000, { name: `${PREFIX}x` })).status, 404);
    for (const bad of ['abc', '0', '-1', '1.5', '99999999999']) {
        assert.equal((await put(bad, { name: `${PREFIX}x` })).status, 400, bad);
    }
});

test('PUT va DELETE: ruxsat (tokensiz 401, mijoz va sotuvchi 403)', async () => {
    const c = await ctx.makeCategory();
    const body = { name: `${PREFIX}h_${rnd()}` };
    assert.equal((await ctx.api('PUT', `/api/categories/${c.id}`, { body })).status, 401);
    assert.equal((await put(c.id, body, customer.token)).status, 403);
    assert.equal((await put(c.id, body, seller.token)).status, 403);
    assert.equal((await ctx.api('DELETE', `/api/categories/${c.id}`)).status, 401);
    assert.equal((await del(c.id, customer.token)).status, 403);
    assert.equal((await del(c.id, seller.token)).status, 403);
    const [row] = await execute('SELECT name FROM categories WHERE id = ?', [c.id]);
    assert.equal(row.name, c.name, 'ruxsatsiz urinish hech narsani o\'zgartirmaydi');
});

test('DELETE: bo\'sh kategoriya o\'chadi, qayta o\'chirish 404', async () => {
    const c = await ctx.makeCategory();
    assert.equal((await del(c.id)).status, 200);
    assert.equal((await execute('SELECT id FROM categories WHERE id = ?', [c.id])).length, 0);
    assert.equal((await del(c.id)).status, 404);
});

test('DELETE: mahsuloti bor kategoriya 409 (o\'zbekcha xabar), saqlanadi', async () => {
    const c = await ctx.makeCategory();
    await ctx.makeProduct(seller, { categoryId: c.id });
    const r = await del(c.id);
    assert.equal(r.status, 409);
    assert.match(r.body.message, /mahsulot/);
    assert.equal((await execute('SELECT id FROM categories WHERE id = ?', [c.id])).length, 1);
});

test('DELETE: noto\'g\'ri id 400', async () => {
    for (const bad of ['abc', '0', '-5']) assert.equal((await del(bad)).status, 400, bad);
});
