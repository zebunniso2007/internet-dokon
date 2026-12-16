// Buyurtma: telefon, manzil, izoh, to'lov usuli (WP-2) va ularning maxfiyligi
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, CONTACT } = require('./helpers');
const { execute } = require('../src/config/db');
const { normalizePhone, parseContact } = require('../src/controllers/orderController');

const ctx = createContext();
const contactA = { phone: '+998901111111', address: 'Toshkent, Yunusobod 9-uy' };
const contactB = { phone: '+998902222222', address: 'Buxoro, Markaz 3-uy' };
let admin, sellerA, sellerB, sellerC, customerA, customerB;
let pA, pB;
let orderA, orderB, orderC;

// Savatga qo'shib buyurtma beradi; javob (status, body) qaytaradi
async function placeOrder(customer, items, body) {
    for (const it of items) {
        const add = await ctx.api('POST', '/api/cart', {
            token: customer.token, body: { product_id: it.productId, quantity: it.quantity }
        });
        assert.equal(add.status, 201);
    }
    return ctx.api('POST', '/api/orders', { token: customer.token, body });
}

async function stockOf(productId) {
    const rows = await execute('SELECT stock_qty FROM products WHERE id = ?', [productId]);
    return Number(rows[0].stock_qty);
}

before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    sellerA = await ctx.makeUser({ role: 'seller' });
    sellerB = await ctx.makeUser({ role: 'seller' });
    sellerC = await ctx.makeUser({ role: 'seller' }); // mahsuloti yo'q
    customerA = await ctx.makeUser();
    customerB = await ctx.makeUser();
    pA = await ctx.makeProduct(sellerA, { price: 5, stock: 50 });
    pB = await ctx.makeProduct(sellerB, { price: 7, stock: 50 });

    // A: ikki sotuvchining mahsuloti, pending
    orderA = await placeOrder(customerA, [{ productId: pA.id, quantity: 1 }, { productId: pB.id, quantity: 1 }],
        { ...contactA, comment: 'Eshik oldida kuting' });
    orderA = orderA.body.order_id;
    // B: faqat sotuvchi A mahsuloti, pending
    orderB = await placeOrder(customerB, [{ productId: pA.id, quantity: 1 }], contactB);
    orderB = orderB.body.order_id;
    // C: A mijozi buyurtma beradi va o'zi bekor qiladi
    orderC = await placeOrder(customerA, [{ productId: pA.id, quantity: 1 }], contactA);
    orderC = orderC.body.order_id;
    const cancel = await ctx.api('PUT', `/api/orders/${orderC}/cancel`, { token: customerA.token });
    assert.equal(cancel.status, 200);
});
after(() => ctx.stop());

// ---------- telefon normalizatsiyasi ----------

test('telefon: to\'g\'ri formatlar +998XXXXXXXXX ga keltiriladi', () => {
    const valid = [
        '+998901234567', '998901234567', '901234567',
        '+998 90 123 45 67', '+998-90-123-45-67', '(90) 123-45-67', ' 998 (90) 123 45 67 '
    ];
    for (const v of valid) {
        assert.equal(normalizePhone(v), '+998901234567', v);
    }
});

test('telefon: noto\'g\'ri formatlar rad etiladi (null)', () => {
    const invalid = [
        '', '12345', '90123456', '0901234567', '9012345678', '99890123456',
        '+99890123456', '+9989012345678', '+7 901 234 56 78', '+998 90 123 45 6a', 'abc',
        null, undefined, 901234567
    ];
    for (const v of invalid) {
        assert.equal(normalizePhone(v), null, String(v));
    }
});

test('telefon: parseContact noto\'g\'ri raqamda 400 va o\'zbekcha xabar', () => {
    assert.throws(() => parseContact({ phone: '123', address: 'Toshkent 1-uy' }), (err) => {
        assert.equal(err.status, 400);
        assert.ok(err.message.includes('+998901234567'));
        return true;
    });
});

test('POST /orders: noto\'g\'ri telefon 400, buyurtma yaratilmaydi', async () => {
    const u = await ctx.makeUser();
    const p = await ctx.makeProduct(sellerC, { stock: 5 });
    await ctx.api('POST', '/api/cart', { token: u.token, body: { product_id: p.id, quantity: 1 } });
    const r = await ctx.api('POST', '/api/orders', { token: u.token, body: { ...CONTACT, phone: '12345' } });
    assert.equal(r.status, 400);
    assert.ok(r.body.message.includes('Telefon'));
});

test('POST /orders: to\'g\'ri telefon saqlanadi, to\'lov usuli cash', async () => {
    const u = await ctx.makeUser();
    const p = await ctx.makeProduct(sellerC, { stock: 5 });
    const r = await placeOrder(u, [{ productId: p.id, quantity: 1 }],
        { phone: '90 123-45-67', address: '  Samarqand, Registon 5  ', comment: '   ' });
    assert.equal(r.status, 201);
    const rows = await execute(
        'SELECT phone, address, `comment`, payment_method FROM orders WHERE id = ?', [r.body.order_id]
    );
    assert.equal(rows[0].phone, '+998901234567');
    assert.equal(rows[0].address, 'Samarqand, Registon 5');
    assert.equal(rows[0].comment, null, 'bo\'sh izoh NULL bo\'lishi kerak');
    assert.equal(rows[0].payment_method, 'cash');
});

test('POST /orders: izoh 500 belgigacha qabul, 501 rad', async () => {
    const p = await ctx.makeProduct(sellerC, { stock: 50 });
    const ok = await placeOrder(await ctx.makeUser(), [{ productId: p.id, quantity: 1 }],
        { ...CONTACT, comment: 'c'.repeat(500) });
    assert.equal(ok.status, 201);
    const bad = await placeOrder(await ctx.makeUser(), [{ productId: p.id, quantity: 1 }],
        { ...CONTACT, comment: 'c'.repeat(501) });
    assert.equal(bad.status, 400);
});

// ---------- manzil chegaralari ----------

test('manzil: 4 belgi rad, 5 va 300 qabul, 301 rad', async () => {
    const p = await ctx.makeProduct(sellerC, { stock: 100 });
    const cases = [[4, 400], [5, 201], [300, 201], [301, 400]];
    for (const [len, status] of cases) {
        const u = await ctx.makeUser();
        const r = await placeOrder(u, [{ productId: p.id, quantity: 1 }],
            { phone: CONTACT.phone, address: 'a'.repeat(len) });
        assert.equal(r.status, status, `uzunlik ${len}`);
    }
});

test('manzil: trim qilinadi, bo\'shliq bilan 4 belgi qolsa rad', async () => {
    const p = await ctx.makeProduct(sellerC, { stock: 100 });
    const short = await placeOrder(await ctx.makeUser(), [{ productId: p.id, quantity: 1 }],
        { phone: CONTACT.phone, address: '  abcd  ' });
    assert.equal(short.status, 400);
    const okUser = await ctx.makeUser();
    const ok = await placeOrder(okUser, [{ productId: p.id, quantity: 1 }],
        { phone: CONTACT.phone, address: '  abcde  ' });
    assert.equal(ok.status, 201);
    const rows = await execute('SELECT address FROM orders WHERE id = ?', [ok.body.order_id]);
    assert.equal(rows[0].address, 'abcde');
});

// ---------- tekshiruv xatosi hech narsani o'zgartirmaydi ----------

test('tekshiruv xatosi: ombor o\'zgarmaydi, buyurtma yozilmaydi, savat saqlanadi', async () => {
    const u = await ctx.makeUser();
    const p = await ctx.makeProduct(sellerC, { stock: 5 });
    assert.equal((await ctx.api('POST', '/api/cart', {
        token: u.token, body: { product_id: p.id, quantity: 2 }
    })).status, 201);

    const bad = [
        { phone: '12345', address: 'Toshkent 1-uy' },
        { phone: CONTACT.phone, address: 'abcd' },
        { phone: CONTACT.phone, address: 'Toshkent 1-uy', comment: 'x'.repeat(501) },
        { phone: CONTACT.phone, address: 12345 },
        {},
        undefined
    ];
    for (const body of bad) {
        const r = await ctx.api('POST', '/api/orders', { token: u.token, body });
        assert.equal(r.status, 400, JSON.stringify(body));
    }

    assert.equal(await stockOf(p.id), 5, 'ombor o\'zgarmasligi kerak');
    const orders = await execute('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [u.id]);
    assert.equal(orders[0].n, 0, 'buyurtma yaratilmasligi kerak');
    const cart = await ctx.api('GET', '/api/cart', { token: u.token });
    assert.equal(cart.body.length, 1, 'savat saqlanishi kerak');
    assert.equal(cart.body[0].quantity, 2);
});

// ---------- maxfiylik ----------

test('mijoz A boshqa mijoz B buyurtmasini ko\'ra olmaydi (404, ma\'lumot yo\'q)', async () => {
    const r = await ctx.api('GET', `/api/orders/${orderB}`, { token: customerA.token });
    assert.equal(r.status, 404);
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes(contactB.phone));
    assert.ok(!text.includes(contactB.address));
});

test('egasi (mijoz) o\'z buyurtmasida telefon, manzil, izoh va to\'lov usulini ko\'radi', async () => {
    const r = await ctx.api('GET', `/api/orders/${orderA}`, { token: customerA.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.phone, contactA.phone);
    assert.equal(r.body.address, contactA.address);
    assert.equal(r.body.comment, 'Eshik oldida kuting');
    assert.equal(r.body.payment_method, 'cash');
    assert.equal(r.body.user_id, undefined);
});

test('admin buyurtma tafsilotida hamma maydonni ko\'radi', async () => {
    const r = await ctx.api('GET', `/api/orders/${orderB}`, { token: admin.token });
    assert.equal(r.status, 200);
    assert.equal(r.body.phone, contactB.phone);
    assert.equal(r.body.address, contactB.address);
    assert.equal(r.body.comment, null);
});

test('admin ro\'yxati (GET /orders) telefon va manzilni o\'z ichiga oladi', async () => {
    const r = await ctx.api('GET', '/api/orders', { token: admin.token });
    const row = r.body.find((x) => x.id === orderB);
    assert.ok(row);
    assert.equal(row.phone, contactB.phone);
    assert.equal(row.address, contactB.address);
});

test('sotuvchi A: o\'z mahsuloti, bekor qilinmagan qator - telefon va manzil ko\'rinadi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerA.token });
    assert.equal(r.status, 200);
    const rowA = r.body.find((x) => x.order_id === orderA && x.product_id === pA.id);
    assert.equal(rowA.phone, contactA.phone);
    assert.equal(rowA.address, contactA.address);
    const rowB = r.body.find((x) => x.order_id === orderB);
    assert.equal(rowB.phone, contactB.phone);
    assert.equal(rowB.address, contactB.address);
});

test('sotuvchi A: bekor qilingan buyurtma qatorida telefon va manzil null', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerA.token });
    const row = r.body.find((x) => x.order_id === orderC);
    assert.ok(row, 'qator ko\'rinishi kerak');
    assert.strictEqual(row.phone, null);
    assert.strictEqual(row.address, null);
});

test('sotuvchi A: boshqa sotuvchi mahsuloti (pB) qatori ko\'rinmaydi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerA.token });
    assert.ok(!r.body.some((x) => x.product_id === pB.id));
});

test('sotuvchi B: o\'z qatorida (pB) telefon ko\'radi, A ning mahsulot qatorlarini ko\'rmaydi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerB.token });
    const row = r.body.find((x) => x.order_id === orderA && x.product_id === pB.id);
    assert.equal(row.phone, contactA.phone);
    assert.ok(!r.body.some((x) => x.product_id === pA.id));
});

test('sotuvchi C (mahsuloti yo\'q): buyurtma qatori ko\'rinmaydi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerC.token });
    assert.equal(r.status, 200);
    assert.ok(!r.body.some((x) => x.order_id === orderA || x.order_id === orderB));
});

test('sotuvchi javobida email bo\'lmaydi', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: sellerA.token });
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes(customerA.email));
    assert.ok(!text.includes(customerB.email));
    assert.ok(!r.body.some((x) => 'email' in x));
});

test('admin sotuvchi ro\'yxatida hamma qatorni ko\'radi (bekor qilinganini ham)', async () => {
    const r = await ctx.api('GET', '/api/orders/seller', { token: admin.token });
    const row = r.body.find((x) => x.order_id === orderC);
    assert.equal(row.phone, contactA.phone);
    assert.equal(row.address, contactA.address);
});

test('mijoz buyurtmalarida boshqa mijozning ma\'lumoti yo\'q (GET /my)', async () => {
    const r = await ctx.api('GET', '/api/orders/my', { token: customerB.token });
    assert.ok(!JSON.stringify(r.body).includes(contactA.phone));
});
