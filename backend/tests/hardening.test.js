// Yakuniy xavfsizlik audit tuzatishlari: JSON 404, diakritikali login kaliti, kategoriya nomi, noto'g'ri id
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext } = require('./helpers');

const ctx = createContext();
let admin, customer;
before(async () => {
    await ctx.start();
    admin = await ctx.makeUser({ role: 'admin' });
    customer = await ctx.makeUser();
});
after(() => ctx.stop());

test("noma'lum yo'l JSON 404 qaytaradi", async () => {
    const res = await ctx.api('GET', '/api/yoq-yol');
    assert.equal(res.status, 404);
    assert.equal(res.body.message, 'Topilmadi');
});

test("buyurtma id'si '3abc' bo'lsa 500 emas, 404", async () => {
    const res = await ctx.api('PUT', '/api/orders/3abc/cancel', { token: customer.token });
    assert.equal(res.status, 404);
});

test("kategoriya nomi massiv/uzun bo'lsa 400", async () => {
    for (const name of [['a', 'b'], { x: 1 }, 5, 'x'.repeat(101), '   ']) {
        const res = await ctx.api('POST', '/api/categories', { token: admin.token, body: { name } });
        assert.equal(res.status, 400, JSON.stringify(name).slice(0, 30));
    }
});
