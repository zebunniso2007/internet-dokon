// Ro'yxat chegarasi (LIMIT 1000) va X-Total-Truncated sarlavhasi. Bazaga bog'liq EMAS: db.execute soxta bilan almashtiriladi.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MAX_LIST_ROWS, markTruncated } = require('../src/config/limits');

// MUHIM: controllerlar require paytida execute ni oladi, shuning uchun soxtani OLDIN qo'yamiz
const db = require('../src/config/db');
const calls = [];
let nextRows = [];
db.execute = async (sql, params) => {
    calls.push({ sql, params });
    // attachItems ning order_items so'rovi
    if (/FROM order_items oi/.test(sql)) return [];
    return nextRows;
};
const { getMyOrders, getAllOrders } = require('../src/controllers/orderController');
const { listProductsAdmin } = require('../src/controllers/adminController');

function fakeRes() {
    const res = { headers: {}, body: undefined };
    res.set = (k, v) => { res.headers[k] = v; return res; };
    res.json = (b) => { res.body = b; return res; };
    res.status = () => res;
    return res;
}
const makeRows = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
const fail = (err) => { throw err; };

test('markTruncated: faqat qator soni chegaraga yetganda sarlavha qo\'yadi', () => {
    for (const [n, expected] of [[0, false], [1, false], [MAX_LIST_ROWS - 1, false], [MAX_LIST_ROWS, true], [MAX_LIST_ROWS + 1, true]]) {
        const res = fakeRes();
        assert.equal(markTruncated(res, makeRows(n)), expected, String(n));
        assert.equal(res.headers['X-Total-Truncated'], expected ? '1' : undefined);
    }
    assert.equal(markTruncated(fakeRes(), null), false);
});

test('getMyOrders: so\'rovga LIMIT 1000 qo\'yilgan, format (massiv) o\'zgarmagan, sarlavha yo\'q', async () => {
    calls.length = 0;
    nextRows = makeRows(3);
    const res = fakeRes();
    await getMyOrders({ user: { id: 9 } }, res, fail);
    assert.match(calls[0].sql, /WHERE user_id = \? ORDER BY created_at DESC, id DESC LIMIT 1000$/);
    assert.deepEqual(calls[0].params, [9]);
    assert.ok(Array.isArray(res.body) && res.body.length === 3);
    assert.ok(Array.isArray(res.body[0].items));
    assert.equal(res.headers['X-Total-Truncated'], undefined);
});

test('getAllOrders (admin): chegaraga yetsa X-Total-Truncated: 1, yetmasa yo\'q; JSON massiv', async () => {
    nextRows = makeRows(MAX_LIST_ROWS);
    let res = fakeRes();
    await getAllOrders({}, res, fail);
    assert.equal(res.headers['X-Total-Truncated'], '1');
    assert.ok(Array.isArray(res.body) && res.body.length === MAX_LIST_ROWS);

    nextRows = makeRows(MAX_LIST_ROWS - 1);
    res = fakeRes();
    await getAllOrders({}, res, fail);
    assert.equal(res.headers['X-Total-Truncated'], undefined);
    assert.equal(res.body.length, MAX_LIST_ROWS - 1);
});

test('listProductsAdmin: id DESC LIMIT 1000; chegaraga yetsa X-Total-Truncated: 1', async () => {
    calls.length = 0;
    nextRows = makeRows(MAX_LIST_ROWS);
    let res = fakeRes();
    await listProductsAdmin({}, res, fail);
    assert.match(calls[0].sql, /ORDER BY p\.id DESC\s+LIMIT 1000/);
    assert.equal(res.headers['X-Total-Truncated'], '1');
    assert.ok(Array.isArray(res.body));

    nextRows = makeRows(5);
    res = fakeRes();
    await listProductsAdmin({}, res, fail);
    assert.equal(res.headers['X-Total-Truncated'], undefined);
});
