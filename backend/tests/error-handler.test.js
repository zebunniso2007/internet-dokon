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

// ---- LOW-4: MySQL xatolarida foydalanuvchi qiymati va path tozalash ----

test('5xx MySQL xatosi: sqlMessage/message/sql (email) logga tushmaydi, faqat code/errno/sqlState va stack kadrlari', () => {
    const email = 'wave_test_shaxsiy@example.com';
    const err = Object.assign(new Error(`Duplicate entry '${email}' for key 'users.email'`), {
        code: 'ER_DUP_ENTRY', errno: 1062, sqlState: '23000',
        sqlMessage: `Duplicate entry '${email}' for key 'users.email'`,
        sql: `INSERT INTO users (email) VALUES ('${email}')`
    });
    const res = fakeRes();
    const log = captureLogs(() => errorHandler(err, { method: 'POST', path: '/api/auth/register' }, res, () => {}));
    assert.equal(res.code, 500);
    assert.equal(res.body.message, 'Serverda kutilmagan xatolik yuz berdi');
    assert.ok(!log.includes(email), 'email logga tushmasligi kerak');
    assert.ok(!/Duplicate entry/.test(log));
    assert.ok(!/INSERT INTO/.test(log));
    assert.match(log, /code=ER_DUP_ENTRY/);
    assert.match(log, /errno=1062/);
    assert.match(log, /sqlState=23000/);
    assert.match(log, /at /, 'stack kadrlari qoladi');
    assert.match(log, /POST \/api\/auth\/register/);
});

test('5xx oddiy xato (SQL emas): xabar va stack avvalgidek logda', () => {
    const log = captureLogs(() => errorHandler(new Error('Ichki xato 42'), { method: 'GET', path: '/x' }, fakeRes(), () => {}));
    assert.match(log, /Ichki xato 42/);
});

test('path 200 belgigacha kesiladi va boshqaruv belgilari (yangi qator) tozalanadi: 4xx va 5xx', () => {
    const long = '/api/' + 'a'.repeat(5000);
    const log4 = captureLogs(() => errorHandler(Object.assign(new Error('x'), { status: 400, type: 'entity.parse.failed' }), { method: 'GET', path: long }, fakeRes(), () => {}));
    const logged = /GET (\S+) status/.exec(log4)[1];
    assert.equal(logged.length, 200);
    assert.ok(log4.length < 400);

    const evil = '/api/x\nSun Jan 1 Server xatosi: soxta qator\r\u0007\u001b[31m';
    const log5 = captureLogs(() => errorHandler(new Error('y'), { method: 'GET', path: evil }, fakeRes(), () => {}));
    const first = log5.split('\n')[0];
    assert.ok(first.includes('/api/xSun Jan 1 Server xatosi: soxta qator[31m'), first);
    assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f]/.test(first));
    const log4b = captureLogs(() => errorHandler(Object.assign(new Error('x'), { status: 404 }), { method: 'GET', path: evil }, fakeRes(), () => {}));
    assert.equal(log4b.split('\n').length, 1, '4xx logi bitta qator bo\'lishi kerak');
});
