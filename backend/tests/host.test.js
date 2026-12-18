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
