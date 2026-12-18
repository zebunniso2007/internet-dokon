// Tinglash manzili standarti: har doim 127.0.0.1. Bazaga bog'liq EMAS.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveHost, DEFAULT_HOST } = require('../src/config/host');

test('HOST standarti 127.0.0.1: NODE_ENV qanday bo\'lishidan qat\'i nazar', () => {
    assert.equal(DEFAULT_HOST, '127.0.0.1');
    assert.equal(resolveHost({}), '127.0.0.1');
    assert.equal(resolveHost({ NODE_ENV: 'production' }), '127.0.0.1');
    assert.equal(resolveHost({ NODE_ENV: 'development' }), '127.0.0.1');
    assert.equal(resolveHost({ NODE_ENV: '' }), '127.0.0.1');
    assert.equal(resolveHost({ HOST: '' }), '127.0.0.1');
    assert.equal(resolveHost({ HOST: '   ' }), '127.0.0.1');
});

test('HOST env bilan aniq berilsa o\'sha ishlatiladi (masalan LAN uchun 0.0.0.0)', () => {
    assert.equal(resolveHost({ HOST: '0.0.0.0' }), '0.0.0.0');
    assert.equal(resolveHost({ HOST: ' 192.168.1.5 ' }), '192.168.1.5');
});

// ---- LOW-7: production'da hamma interfeysda tinglash ogohlantirishi ----
const { hostWarning } = require('../src/config/host');

test('hostWarning: production + HOST=0.0.0.0 yoki :: bo\'lsa ogohlantirish matni qaytadi', () => {
    for (const h of ['0.0.0.0', '::', '[::]', ' 0.0.0.0 ', '0:0:0:0:0:0:0:0']) {
        const w = hostWarning({ NODE_ENV: 'production', HOST: h });
        assert.match(w, /OGOHLANTIRISH/, h);
        assert.ok(w.includes(h.trim()), h);
    }
});

test('hostWarning: standart, 127.0.0.1, aniq IP yoki production emas bo\'lsa ogohlantirish yo\'q', () => {
    assert.equal(hostWarning({ NODE_ENV: 'production' }), null);
    assert.equal(hostWarning({ NODE_ENV: 'production', HOST: '127.0.0.1' }), null);
    assert.equal(hostWarning({ NODE_ENV: 'production', HOST: '10.0.0.5' }), null);
    assert.equal(hostWarning({ NODE_ENV: 'production', HOST: '::1' }), null);
    assert.equal(hostWarning({ NODE_ENV: 'development', HOST: '0.0.0.0' }), null);
    assert.equal(hostWarning({ HOST: '0.0.0.0' }), null);
});

test('server.js: production + HOST=0.0.0.0 da ishga tushishda console.warn chiqadi, rad etilmaydi (kod ichida ogohlantirishdan keyin davom)', () => {
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
    assert.match(src, /hostWarning\(\)/);
    assert.match(src, /console\.warn\(hostWarn\)/);
    assert.ok(!/process\.exit[^\n]*\n[^\n]*hostWarn/.test(src));
});
