// Rasm yuklash himoyasi: bo'sh joy tekshiruvi va limit standartlari. Bazaga bog'liq EMAS.
const { test } = require('node:test');
const assert = require('node:assert/strict');

// Muhit o'zgaruvchisi qiymatini vaqtincha o'zgartiradi
function withEnv(name, value, fn) {
    const old = process.env[name];
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
    try { return fn(); } finally {
        if (old === undefined) delete process.env[name]; else process.env[name] = old;
    }
}

const MB = 1024 * 1024;

test('getMinFreeBytes: standart 2048 MB, env bilan o\'zgaradi, noto\'g\'ri qiymat standartga qaytadi', () => {
    const { getMinFreeBytes, DEFAULT_MIN_FREE_MB } = require('../src/config/uploads');
    assert.equal(DEFAULT_MIN_FREE_MB, 2048);
    withEnv('UPLOAD_MIN_FREE_MB', undefined, () => assert.equal(getMinFreeBytes(), 2048 * MB));
    withEnv('UPLOAD_MIN_FREE_MB', '500', () => assert.equal(getMinFreeBytes(), 500 * MB));
    withEnv('UPLOAD_MIN_FREE_MB', '0', () => assert.equal(getMinFreeBytes(), 0));
    withEnv('UPLOAD_MIN_FREE_MB', 'abc', () => assert.equal(getMinFreeBytes(), 2048 * MB));
    withEnv('UPLOAD_MIN_FREE_MB', '-5', () => assert.equal(getMinFreeBytes(), 2048 * MB));
});

test('checkFreeSpace: 2 GB dan kam bo\'lsa ok=false, ko\'p bo\'lsa ok=true', async () => {
    const { checkFreeSpace } = require('../src/config/uploads');
    const stat = (freeMb) => async () => ({ bavail: freeMb, bsize: MB });
    await withEnv('UPLOAD_MIN_FREE_MB', undefined, async () => {
        assert.deepEqual(await checkFreeSpace('/x', stat(2047)), { ok: false, freeBytes: 2047 * MB });
        assert.deepEqual(await checkFreeSpace('/x', stat(2048)), { ok: true, freeBytes: 2048 * MB });
        assert.equal((await checkFreeSpace('/x', stat(100000))).ok, true);
    });
});

test('checkFreeSpace: statfs xatosi yuklashni to\'smaydi (ok=true, log yoziladi)', async () => {
    const { checkFreeSpace } = require('../src/config/uploads');
    const logs = [];
    const orig = console.error;
    console.error = (...a) => logs.push(a.join(' '));
    try {
        const r = await checkFreeSpace('/x', async () => { throw Object.assign(new Error('yo\'q'), { code: 'ENOSYS' }); });
        assert.deepEqual(r, { ok: true, freeBytes: null });
        const bad = await checkFreeSpace('/x', async () => ({ bavail: 'x', bsize: 'y' }));
        assert.equal(bad.ok, true);
    } finally { console.error = orig; }
    assert.match(logs.join('\n'), /ENOSYS/);
});

test('rate limit standartlari: foydalanuvchi 30/soat, 20/sutka; umumiy 500/sutka (foydalanuvchinikidan ancha katta)', () => {
    const { uploadLimit, uploadUserDailyQuota, uploadGlobalQuota } = require('../src/middleware/rateLimit');
    assert.equal(uploadLimit.settings.max, 30);
    assert.equal(uploadLimit.settings.windowMs, 60 * 60 * 1000);
    assert.equal(uploadUserDailyQuota.settings.max, 20);
    assert.equal(uploadUserDailyQuota.settings.windowMs, 24 * 60 * 60 * 1000);
    assert.equal(uploadGlobalQuota.settings.max, 500);
    assert.equal(uploadGlobalQuota.settings.windowMs, 24 * 60 * 60 * 1000);
    assert.ok(uploadGlobalQuota.settings.max >= 10 * uploadUserDailyQuota.settings.max);
});

// Soxta res/next bilan middleware chaqiradi
function callCheck(quota, userId) {
    const res = { code: null, headers: {}, body: null };
    res.set = (k, v) => { res.headers[k] = v; return res; };
    res.status = (c) => { res.code = c; return res; };
    res.json = (b) => { res.body = b; return res; };
    let passed = false;
    quota.check({ user: { id: userId } }, res, () => { passed = true; });
    return { passed, res };
}

// console.error chaqiruvlarini yig'ib, fn tugagach tiklaydi
function withCapturedErrors(fn) {
    const logs = [];
    const orig = console.error;
    console.error = (...a) => logs.push(a.join(' '));
    try { fn(); } finally { console.error = orig; }
    return logs;
}

test('kvota: check hisobni OSHIRMAYDI, faqat record() oshiradi (noto\'g\'ri so\'rovlar kvotani yemaydi)', () => {
    const { uploadGlobalQuota, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const old = uploadGlobalQuota.settings.max;
    uploadGlobalQuota.settings.max = 2;
    resetAllRateLimits();
    try {
        for (let i = 0; i < 10; i++) assert.ok(callCheck(uploadGlobalQuota, 1).passed, 'record yo\'q: hisob 0 da qoladi');
        uploadGlobalQuota.record({ user: { id: 1 } });
        assert.ok(callCheck(uploadGlobalQuota, 1).passed);
        withCapturedErrors(() => uploadGlobalQuota.record({ user: { id: 2 } }));
        const blocked = callCheck(uploadGlobalQuota, 3); // boshqa foydalanuvchi ham to'silishi kerak
        assert.equal(blocked.passed, false);
        assert.equal(blocked.res.code, 429);
        assert.ok(blocked.res.headers['Retry-After']);
        assert.match(blocked.res.body.message, /limit/);
    } finally {
        uploadGlobalQuota.settings.max = old;
        resetAllRateLimits();
    }
});

test('foydalanuvchi sutkalik kvotasi: faqat o\'sha foydalanuvchi to\'siladi, boshqasi o\'tadi', () => {
    const { uploadUserDailyQuota, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const old = uploadUserDailyQuota.settings.max;
    uploadUserDailyQuota.settings.max = 2;
    resetAllRateLimits();
    try {
        uploadUserDailyQuota.record({ user: { id: 1 } });
        uploadUserDailyQuota.record({ user: { id: 1 } });
        assert.equal(callCheck(uploadUserDailyQuota, 1).res.code, 429);
        assert.ok(callCheck(uploadUserDailyQuota, 2).passed);
    } finally {
        uploadUserDailyQuota.settings.max = old;
        resetAllRateLimits();
    }
});

test('recordUpload: ikkala kvotaga yoziladi', () => {
    const { uploadUserDailyQuota, uploadGlobalQuota, recordUpload, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const oldU = uploadUserDailyQuota.settings.max;
    const oldG = uploadGlobalQuota.settings.max;
    uploadUserDailyQuota.settings.max = 1;
    uploadGlobalQuota.settings.max = 1;
    resetAllRateLimits();
    try {
        withCapturedErrors(() => recordUpload({ user: { id: 7 } }));
        assert.equal(callCheck(uploadUserDailyQuota, 7).res.code, 429);
        assert.equal(callCheck(uploadGlobalQuota, 8).res.code, 429);
    } finally {
        uploadUserDailyQuota.settings.max = oldU;
        uploadGlobalQuota.settings.max = oldG;
        resetAllRateLimits();
    }
});

test('umumiy limit to\'lganda console.error ogohlantirish BIR marta chiqadi (spamsiz), oyna tugagach yana', () => {
    const { uploadGlobalQuota, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const old = { max: uploadGlobalQuota.settings.max, windowMs: uploadGlobalQuota.settings.windowMs };
    uploadGlobalQuota.settings.max = 2;
    resetAllRateLimits();
    try {
        const logs = withCapturedErrors(() => {
            uploadGlobalQuota.record({ user: { id: 1 } });
            uploadGlobalQuota.record({ user: { id: 1 } }); // to'ldi: 1-ogohlantirish
            for (let i = 0; i < 20; i++) callCheck(uploadGlobalQuota, 2); // 429lar ogohlantirishni takrorlamaydi
            uploadGlobalQuota.record({ user: { id: 1 } });
        });
        assert.equal(logs.length, 1, logs.join('\n'));
        assert.match(logs[0], /OGOHLANTIRISH.*umumiy sutkalik.*limit/);
        assert.ok(!/u\d/.test(logs[0]), 'foydalanuvchi ma\'lumoti logga chiqmasin');

        // Oyna tugadi: hisob nolga tushadi va to'lganda yana bitta ogohlantirish
        uploadGlobalQuota.settings.windowMs = 1;
        const realNow = Date.now;
        Date.now = () => realNow() + 5;
        let again;
        try {
            again = withCapturedErrors(() => {
                assert.ok(callCheck(uploadGlobalQuota, 1).passed, 'yangi oynada o\'tadi');
                uploadGlobalQuota.record({ user: { id: 1 } });
                uploadGlobalQuota.record({ user: { id: 1 } });
            });
        } finally { Date.now = realNow; }
        assert.equal(again.length, 1);
    } finally {
        uploadGlobalQuota.settings.max = old.max;
        uploadGlobalQuota.settings.windowMs = old.windowMs;
        resetAllRateLimits();
    }
});

test('route tartibi: sutkalik kvotalar parseUpload dan OLDIN tekshiradi, hisob esa uploadImage da (fayl yozilgach)', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const routes = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'uploadRoutes.js'), 'utf8');
    const iUser = routes.indexOf('uploadUserDailyQuota.check');
    const iGlobal = routes.indexOf('uploadGlobalQuota.check');
    const iParse = routes.lastIndexOf('parseUpload, uploadImage');
    assert.ok(iUser > 0 && iGlobal > iUser && iParse > iGlobal);
    assert.ok(!/\.record\b/.test(routes), 'route ichida hisob oshirilmaydi');
    const ctrl = fs.readFileSync(path.join(__dirname, '..', 'src', 'controllers', 'uploadController.js'), 'utf8');
    assert.ok(ctrl.indexOf('writeFile') > 0 && ctrl.indexOf('recordUpload(req)') > ctrl.indexOf('writeFile'), 'recordUpload writeFile dan keyin');
    assert.ok(ctrl.indexOf('recordUpload(req)') < ctrl.indexOf("res.status(201)"));
});
