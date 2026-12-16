// Test muhofazasi: helper noto'g'ri muhitda yuklanganda testlar to'xtashini tekshiradi.
// Bu testlar bazaga ulanmaydi: yangi jarayon ichida faqat helper yuklanadi va u darhol chiqadi.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HELPER = path.join(__dirname, 'helpers', 'index.js');
const GUARD_MSG = "testlar faqat nomi '_test' bilan tugaydigan baza bilan ishlaydi";

// Helper'ni alohida jarayonda yuklaydi. Ota jarayon muhitidagi DB_* va NODE_ENV ta'sir qilmasin.
function loadHelperWith(overrides) {
    const env = { ...process.env };
    delete env.NODE_ENV;
    delete env.DB_NAME;
    Object.assign(env, overrides);
    return spawnSync(process.execPath, ['-e', `require(${JSON.stringify(HELPER)})`], {
        env,
        encoding: 'utf8',
        timeout: 15000
    });
}

test("DB_NAME '_test' bilan tugamasa helper to'xtaydi", () => {
    const res = loadHelperWith({ DB_NAME: 'internet_dokon' });
    assert.notEqual(res.status, 0);
    assert.ok(res.stderr.includes(GUARD_MSG), res.stderr);
    assert.ok(res.stderr.includes('internet_dokon'), res.stderr);
});

test("NODE_ENV=production bo'lsa helper to'xtaydi", () => {
    const res = loadHelperWith({ NODE_ENV: 'production', DB_NAME: 'internet_dokon_test' });
    assert.notEqual(res.status, 0);
    assert.ok(res.stderr.includes('NODE_ENV=production'), res.stderr);
    assert.ok(res.stderr.includes(GUARD_MSG), res.stderr);
});
