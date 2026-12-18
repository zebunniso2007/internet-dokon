// Yetim rasmlarni tozalash skripti: vaqtinchalik papkada, bazasiz (execute stub). Bazaga bog'liq EMAS.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { safeFullPath, extractUploadName, loadReferenced, findOrphans, applyRefusal, run, MIN_AGE_MS } = require('../scripts/cleanup-orphan-uploads');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dokon-cleanup-test-'));
const DIR = path.join(TMP, 'uploads');
const OUTSIDE = path.join(TMP, 'tashqarida.jpg'); // UPLOAD_DIR dan tashqaridagi fayl: tegilmasligi kerak
const HOUR = 3600 * 1000;

const hexName = (ext = 'jpg') => `${crypto.randomBytes(16).toString('hex')}.${ext}`;
const silent = () => {};
const DB = 'internet_dokon'; // run() ga aniq beriladi (muhitdagi DB_NAME _test bo'lishi mumkin)
const cleanup = (...names) => names.forEach((n) => fs.rmSync(path.join(DIR, n), { force: true }));

// Fayl yaratadi va yoshini (soat) belgilaydi
function make(name, ageHours = 48) {
    const full = path.join(DIR, name);
    fs.writeFileSync(full, 'x');
    const t = new Date(Date.now() - ageHours * HOUR);
    fs.utimesSync(full, t, t);
    return full;
}
const rowsFor = (...names) => async () => names.map((n) => ({ image_url: `/uploads/${n}` }));

before(() => {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(OUTSIDE, 'muhim');
});
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('safeFullPath: faqat 32 hex + jpg/png/webp, papkadan chiqmaydi', () => {
    const ok = hexName('png');
    assert.equal(safeFullPath(DIR, ok), path.join(DIR, ok));
    for (const bad of ['../x.jpg', `../${ok}`, `a/${ok}`, 'rasm.jpg', `${ok}.gif`, hexName('jpg').toUpperCase(), '', null, undefined, 5, `${ok}\0`]) {
        assert.equal(safeFullPath(DIR, bad), null, String(bad));
    }
});

test('loadReferenced: faqat to\'g\'ri shakldagi /uploads/ manzillarni oladi', async () => {
    const a = hexName();
    const set = await loadReferenced(async (sql, params) => {
        assert.match(sql, /^SELECT image_url FROM products/);
        assert.deepEqual(params, []);
        return [{ image_url: `/uploads/${a}` }, { image_url: '/uploads/x.jpg' }, { image_url: 'https://a.b/c.png' }, { image_url: null }];
    });
    assert.deepEqual([...set], [a]);
});

test('dry-run (standart): ro\'yxat chiqaradi, hech narsani o\'chirmaydi; faqat eski va ishlatilmaydigan nomzod', async () => {
    const orphan = hexName();
    const young = hexName();
    const used = hexName('webp');
    make(orphan, 48); make(young, 1); make(used, 100);
    const logs = [];
    const r = await run({ dbName: DB, dir: DIR, executeFn: rowsFor(used), log: (l) => logs.push(l) });
    assert.deepEqual(r.orphans.map((o) => o.name), [orphan]);
    assert.deepEqual(r.deleted, []);
    for (const n of [orphan, young, used]) assert.ok(fs.existsSync(path.join(DIR, n)), `${n} o'chmasligi kerak`);
    assert.match(logs.join('\n'), new RegExp(orphan));
    assert.match(logs.join('\n'), /dry-run/);
    // tozalash
    for (const n of [orphan, young, used]) fs.unlinkSync(path.join(DIR, n));
});

test('--apply: faqat yetim va eski fayl o\'chadi; begona nomlar, papka, symlink va tashqi fayl tegilmaydi', async () => {
    const orphan = hexName('png');
    const young = hexName();
    const used = hexName();
    const gif = `${crypto.randomBytes(16).toString('hex')}.gif`;
    const upper = hexName().toUpperCase();
    make(orphan, 30); make(young, 2); make(used, 30); make('eslatma.txt', 90); make(gif, 90); make(upper, 90);
    // nomi mos keladigan, lekin PAPKA
    const dirLike = hexName();
    fs.mkdirSync(path.join(DIR, dirLike));
    // nomi mos keladigan SYMLINK (tashqi faylga ishora qiladi)
    const link = hexName();
    fs.symlinkSync(OUTSIDE, path.join(DIR, link));

    const r = await run({ apply: true, dbName: DB, dir: DIR, executeFn: rowsFor(used), log: silent });
    assert.deepEqual(r.deleted, [orphan]);
    assert.deepEqual(r.failed, []);
    assert.equal(fs.existsSync(path.join(DIR, orphan)), false);
    for (const n of [young, used, 'eslatma.txt', gif, upper, dirLike, link]) {
        assert.ok(fs.existsSync(path.join(DIR, n)) || fs.lstatSync(path.join(DIR, n), { throwIfNoEntry: false }), `${n} tegilmasligi kerak`);
    }
    assert.equal(fs.readFileSync(OUTSIDE, 'utf8'), 'muhim', 'UPLOAD_DIR dan tashqaridagi fayl butun');
    // tozalash
    for (const n of [young, used, 'eslatma.txt', gif, upper]) fs.unlinkSync(path.join(DIR, n));
    fs.rmdirSync(path.join(DIR, dirLike));
    fs.unlinkSync(path.join(DIR, link));
});

test('--apply: o\'chirishdan oldin baza qayta tekshiriladi (orada biriktirilgan fayl o\'chmaydi)', async () => {
    const racing = hexName();
    const gone = hexName();
    const keeps = [hexName(), hexName(), hexName()]; // ro'yxat bo'sh bo'lmasin va ulush 50% dan oshmasin
    make(racing, 48); make(gone, 48);
    keeps.forEach((k) => make(k, 48));
    const keepRows = keeps.map((k) => ({ image_url: `/uploads/${k}` }));
    let call = 0;
    const executeFn = async () => {
        call += 1;
        return call === 1 ? keepRows : [...keepRows, { image_url: `/uploads/${racing}` }]; // ikkinchi so'rovda biriktirilgan
    };
    const r = await run({ apply: true, dbName: DB, dir: DIR, executeFn, log: silent });
    assert.deepEqual(r.deleted, [gone]);
    assert.ok(fs.existsSync(path.join(DIR, racing)));
    cleanup(racing, ...keeps);
});

test('baza xatosi bo\'lsa hech narsa o\'chmaydi', async () => {
    const f = hexName();
    make(f, 48);
    await assert.rejects(run({ apply: true, dbName: DB, dir: DIR, executeFn: async () => { throw new Error('baza yo\'q'); }, log: silent }), /baza yo'q/);
    assert.ok(fs.existsSync(path.join(DIR, f)));
    fs.unlinkSync(path.join(DIR, f));
});

test('findOrphans: yosh chegarasi (24 soat) va yo\'q papka', async () => {
    assert.equal(MIN_AGE_MS, 24 * HOUR);
    const edge = hexName();
    make(edge, 23);
    assert.deepEqual(await findOrphans(DIR, new Set()), []);
    fs.unlinkSync(path.join(DIR, edge));
    assert.deepEqual(await findOrphans(path.join(TMP, 'yoq-papka'), new Set()), []);
});

test('CLI: noma\'lum argument rad etiladi (kod 2), --help bazaga ulanmaydi', () => {
    const script = path.join(__dirname, '..', 'scripts', 'cleanup-orphan-uploads.js');
    const env = { ...process.env, UPLOAD_DIR: DIR };
    const bad = spawnSync(process.execPath, [script, '--delete-all'], { env, encoding: 'utf8' });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /Noma'lum argument/);
    const help = spawnSync(process.execPath, [script, '--help'], { env, encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /--apply/);
});

// ---- M2: noto'g'ri bazaga qarshi himoyalar ----

test('ishga tushganda DB_NAME va papka chop etiladi (dry-run ham)', async () => {
    const logs = [];
    await run({ dbName: 'internet_dokon', dir: DIR, executeFn: rowsFor(), log: (l) => logs.push(l) });
    assert.match(logs[0], /DB_NAME.*internet_dokon/);
    assert.ok(logs[1].includes(DIR));
    const none = [];
    await run({ dbName: undefined, dir: DIR, executeFn: rowsFor(), log: (l) => none.push(l) });
    assert.match(none[0], /o'rnatilmagan/);
});

test('DB_NAME _test bilan tugasa --apply rad etiladi: bazaga so\'rov ham yuborilmaydi, --force ham o\'tkazmaydi', async () => {
    const f = hexName();
    make(f, 48);
    let queried = false;
    const executeFn = async () => { queried = true; return []; };
    for (const force of [false, true]) {
        const r = await run({ apply: true, force, dbName: 'internet_dokon_test', dir: DIR, executeFn, log: silent });
        assert.match(r.refused, /_test/);
        assert.deepEqual(r.deleted, []);
    }
    assert.equal(queried, false);
    assert.ok(fs.existsSync(path.join(DIR, f)));
    // dry-run test bazasida ruxsat (hech narsa o'chmaydi)
    const dry = await run({ dbName: 'internet_dokon_test', dir: DIR, executeFn: rowsFor(), log: silent });
    assert.equal(dry.refused, null);
    cleanup(f);
});

test('--apply: bazada ishlatilayotgan fayl yo\'q-yu nomzod bor bo\'lsa to\'xtaydi; --force bilan o\'tadi', async () => {
    const names = [hexName(), hexName()];
    names.forEach((n) => make(n, 48));
    const r = await run({ apply: true, dbName: DB, dir: DIR, executeFn: rowsFor(), log: silent });
    assert.match(r.refused, /ro'yxat bo'sh/);
    assert.deepEqual(r.deleted, []);
    names.forEach((n) => assert.ok(fs.existsSync(path.join(DIR, n))));
    const forced = await run({ apply: true, force: true, dbName: DB, dir: DIR, executeFn: rowsFor(), log: silent });
    assert.equal(forced.refused, null);
    assert.deepEqual(forced.deleted.sort(), [...names].sort());
});

test('--apply: o\'chiriladigan ulush 50% dan ko\'p bo\'lsa to\'xtaydi, aynan 50% va undan kam o\'tadi, --force o\'tkazadi', async () => {
    const used = hexName();
    const o1 = hexName(); const o2 = hexName();
    make(used, 48); make(o1, 48); make(o2, 48); // 2/3 = 67%
    const r = await run({ apply: true, dbName: DB, dir: DIR, executeFn: rowsFor(used), log: silent });
    assert.match(r.refused, /67%/);
    assert.deepEqual(r.deleted, []);
    assert.ok(fs.existsSync(path.join(DIR, o1)) && fs.existsSync(path.join(DIR, o2)));
    // yosh fayl (24 soatdan yangi) umumiy songa kiradi: 2 yetim / 4 fayl = 50% (ko'p emas) -> o'tadi
    const young = hexName();
    make(young, 1);
    const ok = await run({ apply: true, dbName: DB, dir: DIR, executeFn: rowsFor(used), log: silent });
    assert.equal(ok.refused, null);
    assert.deepEqual(ok.deleted.sort(), [o1, o2].sort());
    cleanup(used, young);
    // --force
    const a = hexName(); const b = hexName();
    make(a, 48); make(b, 48);
    const forced = await run({ apply: true, force: true, dbName: DB, dir: DIR, executeFn: rowsFor(hexName()), log: silent });
    assert.equal(forced.refused, null);
    assert.deepEqual(forced.deleted.sort(), [a, b].sort());
});

test('applyRefusal: sof funksiya, sabablar', () => {
    const base = { force: false, dbName: 'x', referencedCount: 5, orphanCount: 1, total: 10 };
    assert.equal(applyRefusal(base), null);
    assert.match(applyRefusal({ ...base, dbName: 'a_test' }), /_test/);
    assert.match(applyRefusal({ ...base, dbName: 'a_test', force: true }), /_test/);
    assert.match(applyRefusal({ ...base, referencedCount: 0 }), /bo'sh/);
    assert.match(applyRefusal({ ...base, orphanCount: 6 }), /60%/);
    assert.equal(applyRefusal({ ...base, orphanCount: 5 }), null);
    assert.equal(applyRefusal({ ...base, referencedCount: 0, orphanCount: 10, force: true }), null);
});

test('CLI: DB_NAME=..._test bilan --apply bazaga ulanmasdan rad etiladi (kod 1), DB_NAME va papka chop etiladi', () => {
    const script = path.join(__dirname, '..', 'scripts', 'cleanup-orphan-uploads.js');
    const f = hexName();
    make(f, 48);
    const env = { ...process.env, UPLOAD_DIR: DIR, DB_NAME: 'internet_dokon_test' };
    for (const extra of [[], ['--force']]) {
        const r = spawnSync(process.execPath, [script, '--apply', ...extra], { env, encoding: 'utf8' });
        assert.equal(r.status, 1, r.stderr);
        assert.match(r.stdout, /DB_NAME.*internet_dokon_test/);
        assert.ok(r.stdout.includes(DIR));
        assert.match(r.stderr, /TO'XTATILDI/);
    }
    assert.ok(fs.existsSync(path.join(DIR, f)));
    cleanup(f);
});

// ---- M3: to'liq https manzillar ----

test('extractUploadName: nisbiy va to\'liq manzil, ?/# bilan; /assets/demo/ va boshqa shakllar mos kelmaydi', () => {
    const h = hexName('webp');
    assert.equal(extractUploadName(`/uploads/${h}`), h);
    assert.equal(extractUploadName(`https://dokon.example/uploads/${h}`), h);
    assert.equal(extractUploadName(`https://dokon.example/uploads/${h}?v=2`), h);
    assert.equal(extractUploadName(`https://dokon.example/uploads/${h}#x`), h);
    for (const bad of ['/assets/demo/olma.jpg', `/assets/demo/${hexName()}x`, `/uploads/${hexName()}.gif`, `/uploads/${hexName().toUpperCase()}`,
        `https://a.b/uploads/${hexName()}.jpg.exe`, `${hexName()}`, '', null, undefined, 5]) {
        assert.equal(extractUploadName(bad), null, String(bad));
    }
});

test('loadReferenced: so\'rov LIKE \'%/uploads/%\', to\'liq https manzil ham ishlatilayotgan hisoblanadi', async () => {
    const a = hexName(); const b = hexName('png'); const c = hexName();
    const set = await loadReferenced(async (sql) => {
        assert.match(sql, /LIKE '%\/uploads\/%'/);
        return [{ image_url: `/uploads/${a}` }, { image_url: `https://dokon.uz/uploads/${b}` }, { image_url: `https://x.y/uploads/${c}?t=1` }, { image_url: '/assets/demo/olma.jpg' }];
    });
    assert.deepEqual([...set].sort(), [a, b, c].sort());
});

test('--apply: to\'liq https manzil bilan saqlangan rasm yetim hisoblanib o\'chmaydi; haqiqiy yetim o\'chadi', async () => {
    const full = hexName(); const rel = hexName(); const orphan = hexName(); const keep2 = hexName('png');
    [full, rel, orphan, keep2].forEach((n) => make(n, 72));
    const rows = [{ image_url: `https://dokon.uz/uploads/${full}` }, { image_url: `/uploads/${rel}` }, { image_url: `https://dokon.uz/uploads/${keep2}?v=1` }, { image_url: '/assets/demo/olma.jpg' }];
    const r = await run({ apply: true, dbName: DB, dir: DIR, executeFn: async () => rows, log: silent });
    assert.deepEqual(r.deleted, [orphan]);
    for (const n of [full, rel, keep2]) assert.ok(fs.existsSync(path.join(DIR, n)), `${n} o'chmasligi kerak`);
    cleanup(full, rel, keep2);
});
