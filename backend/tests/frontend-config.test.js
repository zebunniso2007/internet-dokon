// frontend/js/config.js: API manzili lokal statik serverda va nginx ortida to'g'ri tanlanadi. Bazaga bog'liq EMAS.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const code = fs.readFileSync(path.join(__dirname, '../../frontend/js/config.js'), 'utf8');

function apiBaseForPort(port) {
    const window = { location: { port } };
    vm.runInNewContext(code, { window });
    return window.DOKON_API_BASE;
}

test("lokal statik server portida API manzili bo'sh (api.js 5000-portni ishlatadi)", () => {
    for (const port of ['8080', '5500', '5501']) assert.equal(apiBaseForPort(port), '');
});

test("nginx ortida (80/443 yoki boshqa port) API manzili /api", () => {
    for (const port of ['', '80', '443', '8088']) assert.equal(apiBaseForPort(port), '/api');
});
