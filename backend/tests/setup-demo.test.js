// scripts/setup-demo.sh himoya shartlari. Bazaga bog'liq EMAS: skript vaqtincha papkadagi nusxadan
// ishga tushiriladi va himoyada to'xtaydi (npm, mysql bosqichigacha yetmaydi).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '../../scripts/setup-demo.sh');
const SQL_DIR = path.join(__dirname, '../sql');
const SECRET = 'wave_test_MaxfiyQiymat';
const tmpDirs = [];

after(() => {
    for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

// Skriptning alohida nusxasi (haqiqiy backend/.env ko'rinmaydi) va soxta systemctl.
// service: true bo'lsa soxta systemctl "internet-dokon xizmati bor" deydi.
function sandbox({ envFile, service = false } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wave_test_setup_'));
    tmpDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.mkdirSync(path.join(dir, 'backend'));
    fs.mkdirSync(path.join(dir, 'bin'));
    const script = path.join(dir, 'scripts', 'setup-demo.sh');
    fs.copyFileSync(SCRIPT, script);
    if (envFile !== undefined) fs.writeFileSync(path.join(dir, 'backend', '.env'), envFile, { mode: 0o600 });
    const systemctl = `#!/bin/sh
case "$*" in
    *cat*) exit ${service ? 0 : 1} ;;
esac
exit 0
`;
    fs.writeFileSync(path.join(dir, 'bin', 'systemctl'), systemctl, { mode: 0o755 });
    return { dir, script };
}

function run(box, { args = [], env = {} } = {}) {
    const base = { PATH: `${path.join(box.dir, 'bin')}${path.delimiter}${process.env.PATH}`, HOME: box.dir };
    return spawnSync('bash', [box.script, ...args], {
        env: { ...base, ...env },
        input: '',
        encoding: 'utf8',
        timeout: 30000
    });
}

function assertRefused(res, reason) {
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.ok(res.stderr.includes('demo skript bu yerda ishlamaydi'), res.stderr);
    assert.ok(res.stderr.includes(reason), res.stderr);
    assert.ok(!(res.stdout + res.stderr).includes(SECRET), 'sir chop etilmasligi kerak');
}

test("--help yordamni ko'rsatadi va hech narsa qilmaydi", () => {
    const box = sandbox();
    const res = run(box, { args: ['--help'], env: { NODE_ENV: 'production' } });
    assert.equal(res.status, 0, res.stderr);
    assert.ok(res.stdout.includes('Ishlatish: ./scripts/setup-demo.sh'), res.stdout);
    assert.ok(!fs.existsSync(path.join(box.dir, 'backend', '.env')));
});

test("noma'lum parametr rad etiladi", () => {
    const res = run(sandbox(), { args: ['--yes'] });
    assert.equal(res.status, 1);
    assert.ok(res.stderr.includes("Noma'lum parametr"), res.stderr);
});

test("NODE_ENV=production bo'lsa skript ishlamaydi", () => {
    const box = sandbox();
    assertRefused(run(box, { env: { NODE_ENV: 'production' } }), 'muhitda NODE_ENV=production');
    assert.ok(!fs.existsSync(path.join(box.dir, 'backend', '.env')));
});

test(".env da production belgisi bo'lsa rad etiladi va .env o'zgarmaydi", () => {
    const variants = [
        'NODE_ENV=production',
        'NODE_ENV="production"',
        "  export NODE_ENV = 'production' # jonli",
        'NODE_ENV: production',
        'NODE_ENV=Production\r'
    ];
    for (const line of variants) {
        const content = `DB_PASSWORD=${SECRET}\n${line}\n`;
        const box = sandbox({ envFile: content });
        assertRefused(run(box), 'backend/.env da NODE_ENV=production');
        assert.equal(fs.readFileSync(path.join(box.dir, 'backend', '.env'), 'utf8'), content, line);
    }
});

test("internet-dokon systemd xizmati bor kompyuterda rad etiladi", () => {
    const box = sandbox({ envFile: `DB_PASSWORD=${SECRET}\nNODE_ENV=\n`, service: true });
    assertRefused(run(box), "'internet-dokon' systemd xizmati bor");
});

test("har bir migratsiya fayli skriptda hisobga olingan", () => {
    const script = fs.readFileSync(SCRIPT, 'utf8');
    const migrations = fs.readdirSync(SQL_DIR).filter((f) => /^migration_.*\.sql$/.test(f));
    assert.ok(migrations.length > 0);
    for (const file of migrations) assert.ok(script.includes(file), `${file} skriptda yo'q`);
});
