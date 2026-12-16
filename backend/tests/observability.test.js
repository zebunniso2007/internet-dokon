// WP-15: so'rovlar logi, /api/health va graceful shutdown
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { createContext } = require('./helpers');
const healthRouter = require('../src/routes/healthRoutes');
const { closeDB, initDB } = require('../src/config/db');
const { safePath } = require('../src/middleware/requestLog');

const ctx = createContext();
let base;
before(async () => {
    await ctx.start();
    base = `http://127.0.0.1:${ctx.server.address().port}`;
});
// Bu fayl hech narsa yaratmaydi, shuning uchun cleanup kerak emas (pool test ichida yopilishi mumkin)
after(() => new Promise((r) => ctx.server.close(r)));

test('GET /api/health: 200 {status, db}, tokensiz, X-Request-Id bilan, sirsiz', async () => {
    healthRouter.resetCache();
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', db: 'ok' });
    assert.match(res.headers.get('x-request-id'), /^[0-9a-f-]{8}$/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('so\'rovlar logi: metod, yo\'l, status, ms, id; query/token/email YO\'Q', async () => {
    const saveLog = console.log;
    const saveEnv = { RL: process.env.REQUEST_LOG, NE: process.env.NODE_ENV };
    const lines = [];
    delete process.env.REQUEST_LOG;
    delete process.env.NODE_ENV; // log yoqiladi
    console.log = (...a) => lines.push(a.join(' '));
    let res;
    try {
        res = await fetch(`${base}/api/products/abc?email=maxfiy@example.test&token=SIRTOKEN`, {
            headers: { Authorization: 'Bearer SIRTOKEN-HEADER' }
        });
        await res.text();
        await new Promise((r) => setTimeout(r, 50)); // 'finish' hodisasi uchun
    } finally {
        console.log = saveLog;
        if (saveEnv.RL !== undefined) process.env.REQUEST_LOG = saveEnv.RL;
        if (saveEnv.NE !== undefined) process.env.NODE_ENV = saveEnv.NE;
    }
    const id = res.headers.get('x-request-id');
    const line = lines.find((l) => l.includes(`[${id}]`));
    assert.ok(line, 'log qatori topilmadi: ' + JSON.stringify(lines));
    assert.match(line, new RegExp(`^\\[${id}\\] GET /api/products/abc \\d{3} \\d+\\.\\dms$`));
    assert.ok(!/maxfiy|SIRTOKEN|Bearer|email=|\?/.test(line));
});

test('REQUEST_LOG=0 bo\'lsa log yozilmaydi (id sarlavhasi baribir bor)', async () => {
    const saveLog = console.log;
    const lines = [];
    console.log = (...a) => lines.push(a.join(' '));
    let res;
    try {
        assert.equal(process.env.REQUEST_LOG, '0');
        res = await fetch(`${base}/api/health`);
        await res.text();
        await new Promise((r) => setTimeout(r, 50));
    } finally {
        console.log = saveLog;
    }
    assert.equal(lines.length, 0);
    assert.ok(res.headers.get('x-request-id'));
});

test('safePath: query kesiladi, boshqaruv belgilari va uzun yo\'l tozalanadi', () => {
    assert.equal(safePath('/a/b?x=1#h'), '/a/b');
    assert.equal(safePath('/a\nb\r c'), '/a?b??c');
    assert.equal(safePath('/' + 'x'.repeat(500)).length, 200);
});

test('DB ishlamasa /api/health 503 {status:"error"} (tafsilotsiz)', async () => {
    // Oxirgi test: pool yopiladi
    await closeDB();
    healthRouter.resetCache();
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.deepEqual(body, { status: 'error' });
    // Xato natijasi ham eslab qolinadi (1s): ketma-ket so'rovlar DB'ni urmaydi
    const again = await fetch(`${base}/api/health`);
    assert.equal(again.status, 503);
    // Tiklanish: pool qayta ochilgach, kesh tugagach 200
    await initDB();
    healthRouter.resetCache();
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
});

test('graceful shutdown: SIGTERM -> ulanish yopiladi, jarayon 0 kod bilan chiqadi', async () => {
    assert.ok(process.env.DB_NAME.endsWith('_test'));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
        env: { ...process.env, PORT: '0', HOST: '127.0.0.1', REQUEST_LOG: '0', NODE_ENV: '' },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
    try {
        const port = await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('server ishga tushmadi: ' + out)), 8000);
            const iv = setInterval(() => {
                const m = out.match(/127\.0\.0\.1:(\d+) manzilida ishga tushdi/);
                if (m) { clearTimeout(t); clearInterval(iv); resolve(Number(m[1])); }
            }, 25);
        });
        const h = await fetch(`http://127.0.0.1:${port}/api/health`);
        assert.equal(h.status, 200);
        child.kill('SIGTERM');
        const result = await Promise.race([
            exited,
            new Promise((_, reject) => setTimeout(() => reject(new Error('to\'xtamadi: ' + out)), 8000))
        ]);
        assert.deepEqual(result, { code: 0, signal: null });
        await assert.rejects(fetch(`http://127.0.0.1:${port}/api/health`), 'to\'xtagach ulanish rad etilishi kerak');
    } finally {
        if (child.exitCode === null) child.kill('SIGKILL');
    }
});
