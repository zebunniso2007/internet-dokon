// Yetim rasmlarni tozalash skripti: vaqtinchalik papkada, bazasiz (execute stub). Bazaga bog'liq EMAS.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { safeFullPath, loadReferenced, findOrphans, run, MIN_AGE_MS } = require('../scripts/cleanup-orphan-uploads');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dokon-cleanup-test-'));
const DIR = path.join(TMP, 'uploads');
const OUTSIDE = path.join(TMP, 'tashqarida.jpg'); // UPLOAD_DIR dan tashqaridagi fayl: tegilmasligi kerak
const HOUR = 3600 * 1000;

const hexName = (ext = 'jpg') => `${crypto.randomBytes(16).toString('hex')}.${ext}`;
const silent = () => {};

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
    const r = await run({ dir: DIR, executeFn: rowsFor(used), log: (l) => logs.push(l) });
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

    const r = await run({ apply: true, dir: DIR, executeFn: rowsFor(used), log: silent });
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
    make(racing, 48); make(gone, 48);
    let call = 0;
    const executeFn = async () => {
        call += 1;
        return call === 1 ? [] : [{ image_url: `/uploads/${racing}` }]; // ikkinchi so'rovda biriktirilgan
    };
    const r = await run({ apply: true, dir: DIR, executeFn, log: silent });
    assert.deepEqual(r.deleted, [gone]);
    assert.ok(fs.existsSync(path.join(DIR, racing)));
    fs.unlinkSync(path.join(DIR, racing));
});

test('baza xatosi bo\'lsa hech narsa o\'chmaydi', async () => {
    const f = hexName();
    make(f, 48);
    await assert.rejects(run({ apply: true, dir: DIR, executeFn: async () => { throw new Error('baza yo\'q'); }, log: silent }), /baza yo'q/);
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
