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

test('rate limit standartlari: foydalanuvchi 30/soat, umumiy 500/sutka', () => {
    const { uploadLimit, uploadGlobalLimit } = require('../src/middleware/rateLimit');
    assert.equal(uploadLimit.settings.max, 30);
    assert.equal(uploadLimit.settings.windowMs, 60 * 60 * 1000);
    assert.equal(uploadGlobalLimit.settings.max, 500);
    assert.equal(uploadGlobalLimit.settings.windowMs, 24 * 60 * 60 * 1000);
});

test('umumiy sutkalik limit: barcha foydalanuvchilar bitta hisobda, oshganda 429', () => {
    const { uploadGlobalLimit, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const old = uploadGlobalLimit.settings.max;
    uploadGlobalLimit.settings.max = 3;
    resetAllRateLimits();
    const call = (userId) => {
        const res = { code: null, headers: {}, body: null };
        res.set = (k, v) => { res.headers[k] = v; return res; };
        res.status = (c) => { res.code = c; return res; };
        res.json = (b) => { res.body = b; return res; };
        let passed = false;
        uploadGlobalLimit.middleware({ user: { id: userId } }, res, () => { passed = true; });
        return { passed, res };
    };
    try {
        assert.ok(call(1).passed);
        assert.ok(call(2).passed);
        assert.ok(call(3).passed);
        const blocked = call(4); // boshqa foydalanuvchi ham to'silishi kerak
        assert.equal(blocked.passed, false);
        assert.equal(blocked.res.code, 429);
        assert.ok(blocked.res.headers['Retry-After']);
    } finally {
        uploadGlobalLimit.settings.max = old;
        resetAllRateLimits();
    }
});
