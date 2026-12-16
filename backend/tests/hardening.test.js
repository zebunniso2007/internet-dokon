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

test('admin: foydalanuvchi qidirish (maxfiy maydonlarsiz, admin chiqmaydi, ruxsat tekshiriladi)', async () => {
    const target = await ctx.makeUser({ fullName: 'Qidiruvchi Sinov' });
    assert.equal((await ctx.api('GET', '/api/auth/users?q=Qidiruvchi')).status, 401);
    assert.equal((await ctx.api('GET', '/api/auth/users?q=Qidiruvchi', { token: customer.token })).status, 403);
    assert.equal((await ctx.api('GET', '/api/auth/users?q=a', { token: admin.token })).status, 400);
    const res = await ctx.api('GET', '/api/auth/users?q=Qidiruvchi', { token: admin.token });
    assert.equal(res.status, 200);
    assert.ok(res.body.some((u) => u.id === target.id));
    for (const u of res.body) {
        assert.notEqual(u.role, 'admin');
        assert.deepEqual(Object.keys(u).sort(), ['email', 'full_name', 'id', 'role']);
    }
    const wild = await ctx.api('GET', '/api/auth/users?q=%25%25', { token: admin.token });
    assert.equal(wild.status, 200);
    assert.equal(wild.body.length, 0);
});

test("buyurtma holati faqat oldinga; jo'natilganni bekor qilib bo'lmaydi", async () => {
    const seller = await ctx.makeUser({ role: 'seller' });
    const product = await ctx.makeProduct(seller, { stock: 5 });
    const order = await ctx.makeOrder(customer, [{ productId: product.id, quantity: 1 }]);
    const put = (status) => ctx.api('PUT', `/api/orders/${order}/status`, { token: admin.token, body: { status } });
    assert.equal((await put('shipped')).status, 200);
    assert.equal((await put('paid')).status, 400);
    assert.equal((await put('cancelled')).status, 400);
    assert.equal((await put('completed')).status, 200);
    assert.equal((await put('pending')).status, 400);
});
