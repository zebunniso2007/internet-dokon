// errorHandler logi: xom so'rov tanasi (err.body, parol bo'lishi mumkin) hech qachon logga tushmasin.
// Bu fayl bazaga bog'liq EMAS (helpers ishlatilmaydi), shuning uchun bazasiz ham yuradi.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const errorHandler = require('../src/middleware/errorHandler');

const SECRET = 'wave_test_JUDA_MAXFIY_PAROL_123';

function fakeRes() {
    const res = { code: null, body: null };
    res.status = (c) => { res.code = c; return res; };
    res.json = (b) => { res.body = b; return res; };
    return res;
}

// console.error chaqiruvlarini yig'ib beradi
function captureLogs(fn) {
    const logs = [];
    const orig = console.error;
    console.error = (...args) => logs.push(args.map((a) => (typeof a === 'string' ? a : require('node:util').inspect(a, { depth: 5 }))).join(' '));
    try { fn(); } finally { console.error = orig; }
    return logs.join('\n');
}

test('errorHandler 4xx: err.body logga chiqmaydi, faqat type/status/method/path', () => {
    const err = Object.assign(new SyntaxError('Unexpected token'), {
        status: 400, type: 'entity.parse.failed', body: `{"password":"${SECRET}",`
    });
    const res = fakeRes();
    const log = captureLogs(() => errorHandler(err, { method: 'POST', path: '/api/auth/login' }, res, () => {}));
    assert.equal(res.code, 400);
    assert.equal(res.body.message, "So'rov tanasidagi JSON noto'g'ri");
    assert.ok(!log.includes(SECRET), 'parol logga tushmasligi kerak');
    assert.ok(!/body/.test(log), "'body' maydoni logda bo'lmasligi kerak");
    assert.match(log, /entity\.parse\.failed/);
    assert.match(log, /400/);
    assert.match(log, /POST/);
    assert.match(log, /\/api\/auth\/login/);
});

test('errorHandler 5xx: stack saqlanadi, lekin body olib tashlanadi', () => {
    const err = Object.assign(new Error('Ichki xato'), { body: SECRET, code: 'ER_X' });
    const res = fakeRes();
    const log = captureLogs(() => errorHandler(err, { method: 'PUT', path: '/api/products/5' }, res, () => {}));
    assert.equal(res.code, 500);
    assert.equal(res.body.message, 'Serverda kutilmagan xatolik yuz berdi');
    assert.ok(!log.includes(SECRET), 'body logga tushmasligi kerak');
    assert.match(log, /Ichki xato/);
    assert.match(log, /at /, 'stack bo\'lishi kerak');
    assert.match(log, /PUT/);
    assert.match(log, /\/api\/products\/5/);
});

test('errorHandler: req bo\'sh bo\'lsa ham yiqilmaydi', () => {
    const res = fakeRes();
    captureLogs(() => errorHandler(Object.assign(new Error('x'), { status: 404 }), {}, res, () => {}));
    assert.equal(res.code, 404);
});

test('haqiqiy body-parser xatosi: buzuq JSON ichidagi parol logga tushmaydi', async () => {
    const app = express();
    app.use(express.json());
    app.post('/x', (req, res) => res.json({ ok: true }));
    app.use(errorHandler);
    const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const logs = [];
    const orig = console.error;
    console.error = (...args) => logs.push(args.map(String).join(' ') + require('node:util').inspect(args, { depth: 5 }));
    try {
        const r = await fetch(`http://127.0.0.1:${server.address().port}/x`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: `{"email":"a@b.c","password":"${SECRET}"`
        });
        assert.equal(r.status, 400);
    } finally {
        console.error = orig;
        server.close();
    }
    const log = logs.join('\n');
    assert.ok(!log.includes(SECRET), 'xom tana logga tushmasligi kerak');
    assert.match(log, /entity\.parse\.failed/);
});
