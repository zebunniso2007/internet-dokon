// WP-9: sotuvchining do'kon nomi (users.shop_name) va mahsulotlarda seller_name
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PASSWORD } = require('./helpers');
const { execute } = require('../src/config/db');

const ctx = createContext();
let admin, seller, customer, pending;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    seller = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    customer = await ctx.makeUser();
    pending = await ctx.makeUser({ sellerStatus: 'pending' });
});
after(() => ctx.stop());

const setShop = (u, shop_name, extra = {}) =>
    ctx.api('PUT', '/api/auth/profile', { token: u.token, body: { shop_name, ...extra } });
const dbShop = async (u) => (await execute('SELECT shop_name FROM users WHERE id = ?', [u.id]))[0].shop_name;

test('tasdiqlangan sotuvchi do\'kon nomini qo\'yadi (trim), /me va login qaytaradi', async () => {
    const r = await setShop(seller, '  Sakura Bozor  ');
    assert.equal(r.status, 200);
    assert.equal(r.body.user.shop_name, 'Sakura Bozor');
    assert.equal(await dbShop(seller), 'Sakura Bozor');
    const me = await ctx.api('GET', '/api/auth/me', { token: seller.token });
    assert.equal(me.body.user.shop_name, 'Sakura Bozor');
    const login = await ctx.api('POST', '/api/auth/login', { body: { email: seller.email, password: PASSWORD } });
    assert.equal(login.body.user.shop_name, 'Sakura Bozor');
});

test('faqat shop_name yuborilsa ism o\'zgarmaydi; ism bilan birga yuborilsa ikkalasi yangilanadi', async () => {
    const before = (await execute('SELECT full_name FROM users WHERE id = ?', [seller.id]))[0].full_name;
    assert.equal((await setShop(seller, 'Sakura Do\'kon')).status, 200);
    assert.equal((await execute('SELECT full_name FROM users WHERE id = ?', [seller.id]))[0].full_name, before);
    const r = await setShop(seller, 'Yangi Nom', { full_name: 'Yangi Ism' });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.full_name, 'Yangi Ism');
    assert.equal(r.body.user.shop_name, 'Yangi Nom');
});

test('uzunlik chegaralari: 2 va 61 belgi 400, 3 va 60 belgi 200', async () => {
    assert.equal((await setShop(seller, 'ab')).status, 400);
    assert.equal((await setShop(seller, 'x'.repeat(61))).status, 400);
    assert.equal((await setShop(seller, 'abc')).status, 200);
    assert.equal((await setShop(seller, 'y'.repeat(60))).status, 200);
    assert.equal((await setShop(seller, '  ab  ')).status, 400, 'kesilgandan keyin 2 belgi');
});

test('matn bo\'lmagan va boshqaruv belgili qiymat 400, bazadagi qiymat saqlanadi', async () => {
    await setShop(seller, 'Saqlanadi');
    for (const bad of [123, true, ['a'], { a: 1 }, 'ab\u0000c', 'ab\ncd']) {
        assert.equal((await setShop(seller, bad)).status, 400, JSON.stringify(bad));
    }
    assert.equal(await dbShop(seller), 'Saqlanadi');
});

test('bo\'sh qator yoki null do\'kon nomini tozalaydi (NULL)', async () => {
    await setShop(seller, 'Vaqtincha');
    assert.equal((await setShop(seller, '   ')).status, 200);
    assert.equal(await dbShop(seller), null);
    await setShop(seller, 'Yana bor');
    assert.equal((await setShop(seller, null)).status, 200);
    assert.equal(await dbShop(seller), null);
});

test('xaridor va kutilayotgan ariza egasi 403, baza o\'zgarmaydi; tokensiz 401', async () => {
    assert.equal((await setShop(customer, 'Yolg\'on Do\'kon')).status, 403);
    assert.equal((await setShop(pending, 'Yolg\'on Do\'kon')).status, 403);
    assert.equal(await dbShop(customer), null);
    assert.equal(await dbShop(pending), null);
    assert.equal((await ctx.api('PUT', '/api/auth/profile', { body: { shop_name: 'abc' } })).status, 401);
});

test('admin ham do\'kon nomini qo\'ya oladi', async () => {
    assert.equal((await setShop(admin, 'Admin Do\'koni')).status, 200);
});

test('oddiy ism o\'zgartirish avvalgidek ishlaydi (shop_name yuborilmasa tegilmaydi)', async () => {
    await setShop(seller, 'Tegilmaydi');
    const r = await ctx.api('PUT', '/api/auth/profile', { token: seller.token, body: { full_name: 'Faqat Ism' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.message, 'Ism yangilandi');
    assert.equal(await dbShop(seller), 'Tegilmaydi');
    assert.equal((await ctx.api('PUT', '/api/auth/profile', { token: seller.token, body: {} })).status, 400);
});

test('mahsulotlarda seller_name: do\'kon nomi yoki Sakuramori; email va ism chiqmaydi', async () => {
    const withShop = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    await setShop(withShop, 'Mening Do\'konim');
    const noShop = await ctx.makeUser({ role: 'seller', sellerStatus: 'approved' });
    const p1 = await ctx.makeProduct(withShop);
    const p2 = await ctx.makeProduct(noShop);
    const mine = await ctx.makeProduct(admin); // egasi adminligicha, do'kon nomi qo'yilgan

    const one1 = await ctx.api('GET', `/api/products/${p1.id}`);
    assert.equal(one1.body.seller_name, 'Mening Do\'konim');
    const one2 = await ctx.api('GET', `/api/products/${p2.id}`);
    assert.equal(one2.body.seller_name, 'Sakuramori');
    assert.equal((await ctx.api('GET', `/api/products/${mine.id}`)).body.seller_name, 'Admin Do\'koni');

    const list = await ctx.api('GET', '/api/products');
    const l2 = list.body.find((x) => x.id === p2.id);
    assert.equal(l2.seller_name, 'Sakuramori');
    const paged = await ctx.api('GET', `/api/products?page=1&limit=50&q=${encodeURIComponent(p1.name)}`);
    assert.equal(paged.body.items[0].seller_name, 'Mening Do\'konim');

    // ommaviy javoblarda email/ism/seller_id sizmaydi
    const raw = JSON.stringify([one1.body, one2.body, list.body, paged.body]);
    assert.ok(!raw.includes('@example.test'));
    assert.ok(!raw.includes(withShop.fullName) && !raw.includes(noShop.fullName));
    assert.equal(one2.body.seller_id, undefined);

    const adminList = await ctx.api('GET', '/api/products/admin/list', { token: admin.token });
    const a2 = adminList.body.find((x) => x.id === p2.id);
    assert.equal(a2.seller_name, 'Sakuramori');
    assert.equal(adminList.body.find((x) => x.id === p1.id).seller_name, 'Mening Do\'konim');
    assert.ok(!JSON.stringify(adminList.body).includes(noShop.fullName));
});

test('sotuvchisiz (seller_id NULL) mahsulot Sakuramori ko\'rsatadi', async () => {
    const r = await execute('INSERT INTO products (name, price, stock_qty) VALUES (?, 5, 1)', [`${require('./helpers').PREFIX}egasiz`]);
    const one = await ctx.api('GET', `/api/products/${r.insertId}`);
    assert.equal(one.body.seller_name, 'Sakuramori');
});
