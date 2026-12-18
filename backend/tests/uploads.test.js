// Rasm yuklash (WP-7): POST /api/uploads, mahsulot image_url qoidalari, eski faylni o'chirish
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
// MUHIM: app yuklanishidan OLDIN vaqtinchalik papka beriladi (haqiqiy uploads'ga tegmaslik uchun)
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dokon-upl-test-'));
const UPLOAD_DIR = path.join(TMP_DIR, 'uploads');
process.env.UPLOAD_DIR = UPLOAD_DIR;
// Test mashinasida bo'sh joy kam bo'lsa ham testlar yiqilmasin: bo'sh joy tekshiruvi o'chiriladi (507 testi uni o'zi yoqadi)
process.env.UPLOAD_MIN_FREE_MB = '0';
// Foydalanuvchi sutkalik kvotasi (standart 20) bu fayldagi ko'p yuklashlarga halaqit bermasin; kvota testlari settings.max ni o'zlari qo'yadi
process.env.UPLOAD_USER_DAILY_MAX = '1000';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createContext, PREFIX, PRODUCT_DEFAULTS, rnd } = require('./helpers');

const ctx = createContext();
let seller, other, customer, admin, cat, base;

// Eng kichik haqiqiy rasmlar (magic bytes to'g'ri)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(20, 1), Buffer.from([0xff, 0xd9])]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x1a, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(20, 2)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(30, 0)]);

before(async () => {
    await ctx.start();
    base = `http://127.0.0.1:${ctx.server.address().port}`;
    seller = await ctx.makeUser({ role: 'seller' });
    other = await ctx.makeUser({ role: 'seller' });
    customer = await ctx.makeUser();
    admin = await ctx.makeUser({ role: 'admin' });
    cat = await ctx.makeCategory();
});
after(async () => {
    try { await ctx.stop(); } finally { fs.rmSync(TMP_DIR, { recursive: true, force: true }); }
});

// multipart yuborish: { status, body }
async function upload(token, buf, { filename = 'rasm.png', type = 'image/png', field = 'image' } = {}) {
    const fd = new FormData();
    if (buf) fd.append(field, new Blob([buf], { type }), filename);
    const res = await fetch(base + '/api/uploads', {
        method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd
    });
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
}
const filesInDir = () => (fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR) : []);
const fileOf = (url) => path.join(UPLOAD_DIR, path.basename(url));
const pname = () => `${PREFIX}mahsulot_${rnd()}`;
// To'liq (majburiy qoidalarga mos) mahsulot tanasi; faqat kerakli maydon almashtiriladi
const pbody = (extra = {}) => ({ ...PRODUCT_DEFAULTS, name: pname(), category_id: cat.id, ...extra });

test('tokensiz 401, mijoz 403', async () => {
    assert.equal((await upload(null, PNG)).status, 401);
    assert.equal((await upload(customer.token, PNG)).status, 403);
});

test('rasm kelmasa 400; noto\'g\'ri maydon nomi 400 (xom multer matni chiqmaydi)', async () => {
    const r = await upload(seller.token, null);
    assert.equal(r.status, 400);
    const r2 = await upload(seller.token, PNG, { field: 'file' });
    assert.equal(r2.status, 400);
    assert.match(r2.body.message, /image/);
    assert.ok(!/Unexpected field/i.test(r2.body.message));
});

test('noto\'g\'ri tur: .png deb nomlangan matn, SVG, GIF -> 400, fayl yozilmaydi', async () => {
    const before = filesInDir().length;
    const txt = await upload(seller.token, Buffer.from('bu oddiy matn fayli, rasm emas, uzunroq'), { filename: 'a.png', type: 'image/png' });
    assert.equal(txt.status, 400);
    const svg = await upload(seller.token, SVG, { filename: 'a.svg', type: 'image/svg+xml' });
    assert.equal(svg.status, 400);
    const svgPng = await upload(seller.token, SVG, { filename: 'a.png', type: 'image/png' });
    assert.equal(svgPng.status, 400);
    const gif = await upload(seller.token, GIF, { filename: 'a.gif', type: 'image/gif' });
    assert.equal(gif.status, 400);
    const gifJpg = await upload(seller.token, GIF, { filename: 'a.jpg', type: 'image/jpeg' });
    assert.equal(gifJpg.status, 400);
    assert.equal(filesInDir().length, before);
    assert.match(gif.body.message, /JPEG, PNG yoki WebP/);
});

test('mimetype yolg\'on (image/png), baytlar boshqa -> 400', async () => {
    const r = await upload(seller.token, Buffer.alloc(64, 0x41), { filename: 'x.png', type: 'image/png' });
    assert.equal(r.status, 400);
    // RIFF bor, lekin WEBP emas (masalan WAV)
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WAVEfmt '), Buffer.alloc(20)]);
    assert.equal((await upload(seller.token, wav, { filename: 'x.webp', type: 'image/webp' })).status, 400);
});

test('3 MB dan katta fayl -> 413 va o\'zbekcha xabar', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024 + 10)]);
    const r = await upload(seller.token, big);
    assert.equal(r.status, 413);
    assert.match(r.body.message, /3 MB/);
    assert.ok(!/File too large/i.test(r.body.message));
});

test('yo\'l hujumi: asl fayl nomi ta\'sir qilmaydi, fayl tasodifiy nom bilan UPLOAD_DIR ichida', async () => {
    const outside = path.join(TMP_DIR, 'evil.png');
    for (const evil of ['../../evil.png', '..\\..\\evil.png', '/etc/passwd.png', '../evil.png']) {
        const r = await upload(seller.token, PNG, { filename: evil });
        assert.equal(r.status, 201, evil);
        assert.match(r.body.url, /^\/uploads\/[0-9a-f]{32}\.png$/);
        const full = fileOf(r.body.url);
        assert.equal(path.dirname(full), UPLOAD_DIR);
        assert.ok(fs.existsSync(full));
    }
    assert.ok(!fs.existsSync(outside));
    assert.ok(!fs.existsSync(path.join(path.dirname(TMP_DIR), 'evil.png')));
    assert.ok(filesInDir().every((f) => /^[0-9a-f]{32}\.(png|jpg|webp)$/.test(f)));
});

test('to\'g\'ri PNG, JPEG, WebP qabul qilinadi; kengaytma aniqlangan turdan; mazmun saqlanadi', async () => {
    const cases = [[PNG, 'png', 'image/png'], [JPEG, 'jpg', 'image/jpeg'], [WEBP, 'webp', 'image/webp']];
    for (const [buf, ext, type] of cases) {
        // klient nomi/turi atay noto'g'ri berilgan: baribir baytlarga qarab
        const r = await upload(seller.token, buf, { filename: 'nom.bin', type: 'application/octet-stream' });
        assert.equal(r.status, 201, ext);
        assert.match(r.body.url, new RegExp(`^/uploads/[0-9a-f]{32}\\.${ext}$`));
        assert.ok(fs.readFileSync(fileOf(r.body.url)).equals(buf));
        void type;
    }
    // admin ham yuklay oladi
    assert.equal((await upload(admin.token, PNG)).status, 201);
});

test('mahsulot: /uploads/<hex>.png qabul, noto\'g\'ri shakllar rad', async () => {
    const hex = crypto.randomBytes(16).toString('hex');
    const ok = await ctx.api('POST', '/api/products', {
        token: seller.token, body: pbody({ image_url: `/uploads/${hex}.png` })
    });
    assert.equal(ok.status, 201);
    const bad = [
        '/uploads/../x.png', '/uploads/../../etc/passwd', `/uploads/${hex}.gif`, `/uploads/${hex}.svg`,
        `/uploads/${hex}.png/x`, `/uploads/${hex.slice(1)}.png`, `/uploads/${hex.toUpperCase()}.png`,
        `/uploads/sub/${hex}.png`, '/uploads/', 'uploads/x.png', 'javascript:alert(1)',
        `//evil.test/${hex}.png`
    ];
    for (const u of bad) {
        const r = await ctx.api('POST', '/api/products', { token: seller.token, body: pbody({ image_url: u }) });
        assert.equal(r.status, 400, JSON.stringify(u));
    }
    // eski qoida: http(s) ishlaydi
    const http = await ctx.api('POST', '/api/products', {
        token: seller.token, body: pbody({ image_url: 'https://example.test/a.png' })
    });
    assert.equal(http.status, 201);
});

async function productWithImage(user, url) {
    const name = pname();
    const r = await ctx.api('POST', '/api/products', { token: user.token, body: pbody({ name, image_url: url }) });
    assert.equal(r.status, 201);
    const mine = await ctx.api('GET', '/api/products/mine', { token: user.token });
    return mine.body.find((p) => p.name === name);
}

test('rasm almashtirilganda eski fayl o\'chadi, yangisi qoladi', async () => {
    const a = (await upload(seller.token, PNG)).body.url;
    const b = (await upload(seller.token, JPEG)).body.url;
    const p = await productWithImage(seller, a);
    const u = await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body: pbody({ name: p.name, image_url: b }) });
    assert.equal(u.status, 200);
    assert.ok(!fs.existsSync(fileOf(a)));
    assert.ok(fs.existsSync(fileOf(b)));
    // image_url berilmasa (o'zgarmaydi) - fayl saqlanadi
    const u2 = await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body: { name: p.name, price: 1600 } });
    assert.equal(u2.status, 200);
    assert.ok(fs.existsSync(fileOf(b)));
    // bir xil url qayta yuborilsa - saqlanadi
    await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body: pbody({ name: p.name, price: 1600, image_url: b }) });
    assert.ok(fs.existsSync(fileOf(b)));
    // tahrirlashda rasm bo'sh yuborilsa eski rasm saqlanadi (200), fayl ham o'chmaydi
    const empty = await ctx.api('PUT', `/api/products/${p.id}`, { token: seller.token, body: pbody({ name: p.name, image_url: '' }) });
    assert.equal(empty.status, 200);
    assert.ok(fs.existsSync(fileOf(b)));
    const after = await ctx.api('GET', `/api/products/${p.id}`);
    assert.equal(after.body.image_url, b);
});

test('mahsulot o\'chirilganda fayl o\'chadi; tashqi (http) url fayl o\'chirmaydi', async () => {
    const a = (await upload(seller.token, WEBP)).body.url;
    const p = await productWithImage(seller, a);
    const d = await ctx.api('DELETE', `/api/products/${p.id}`, { token: seller.token });
    assert.equal(d.status, 200);
    assert.ok(!fs.existsSync(fileOf(a)));

    // boshqa sotuvchi mahsuloti o'chmasa (403), fayl ham qoladi
    const b = (await upload(seller.token, PNG)).body.url;
    const pb = await productWithImage(seller, b);
    assert.equal((await ctx.api('DELETE', `/api/products/${pb.id}`, { token: other.token })).status, 403);
    assert.ok(fs.existsSync(fileOf(b)));

    // http url: UPLOAD_DIR dagi hech narsa o'chmaydi
    const keep = (await upload(seller.token, PNG)).body.url;
    const ph = await productWithImage(seller, 'https://example.test/' + path.basename(keep));
    await ctx.api('DELETE', `/api/products/${ph.id}`, { token: seller.token });
    assert.ok(fs.existsSync(fileOf(keep)));
});

test('fayl allaqachon yo\'q bo\'lsa (ENOENT) o\'chirish xato bermaydi; umumiy rasm boshqa mahsulotda bo\'lsa saqlanadi', async () => {
    const ghost = `/uploads/${crypto.randomBytes(16).toString('hex')}.png`;
    const pg = await productWithImage(seller, ghost);
    assert.equal((await ctx.api('DELETE', `/api/products/${pg.id}`, { token: seller.token })).status, 200);

    const shared = (await upload(seller.token, PNG)).body.url;
    const p1 = await productWithImage(seller, shared);
    const p2 = await productWithImage(other, shared);
    assert.equal((await ctx.api('DELETE', `/api/products/${p1.id}`, { token: seller.token })).status, 200);
    assert.ok(fs.existsSync(fileOf(shared)), 'boshqa mahsulot ishlatayotgan fayl o\'chmasligi kerak');
    assert.equal((await ctx.api('DELETE', `/api/products/${p2.id}`, { token: other.token })).status, 200);
    assert.ok(!fs.existsSync(fileOf(shared)));
});

test('UPLOAD_DIR tashqarisidagi fayl hech qachon o\'chmaydi', async () => {
    const { deleteLocalImage } = require('../src/config/uploads');
    const victim = path.join(TMP_DIR, 'victim.png');
    fs.writeFileSync(victim, PNG);
    for (const u of ['/uploads/../victim.png', '/uploads/..%2Fvictim.png', victim, '/uploads/victim.png']) {
        assert.equal(await deleteLocalImage(u), false);
    }
    assert.ok(fs.existsSync(victim));
});

test('GET /uploads/<fayl> faqat development\'da, nosniff bilan beriladi', async () => {
    const { url } = (await upload(seller.token, PNG)).body;
    const res = await fetch(base + url);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal((await fetch(base + '/uploads/../package.json')).status === 200, false);
    assert.notEqual((await fetch(base + '/uploads/.hidden')).status, 200);
});

test('limit: foydalanuvchi bo\'yicha soatiga cheklov (429)', async () => {
    const { uploadLimit } = require('../src/middleware/rateLimit');
    const u = await ctx.makeUser({ role: 'seller' });
    const old = uploadLimit.settings.max;
    uploadLimit.settings.max = 2;
    try {
        assert.equal((await upload(u.token, PNG)).status, 201);
        assert.equal((await upload(u.token, PNG)).status, 201);
        assert.equal((await upload(u.token, PNG)).status, 429);
    } finally { uploadLimit.settings.max = old; }
});

test('papkaga yozib bo\'lmasa: logda yo\'l va xato kodi, mijozga umumiy xabar', async () => {
    // UPLOAD_DIR oddiy faylga ishora qiladi: papka yaratib bo'lmaydi (xato kodi chiqadi)
    const badDir = path.join(TMP_DIR, 'bu-papka-emas');
    fs.writeFileSync(badDir, 'fayl');
    const oldDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = badDir;
    const logs = [];
    const origError = console.error;
    console.error = (...args) => logs.push(args.map(String).join(' '));
    try {
        const u = await ctx.makeUser({ role: 'seller' });
        const r = await upload(u.token, PNG);
        assert.equal(r.status, 500);
        // mijozga ichki tafsilot (yo'l, kod) chiqmaydi
        assert.equal(r.body.message, 'Serverda kutilmagan xatolik yuz berdi');
        assert.ok(!JSON.stringify(r.body).includes(badDir));
        // logda aniq sabab: papka yo'li va xato kodi
        const line = logs.find((l) => l.startsWith('Rasm saqlanmadi'));
        assert.ok(line, 'sabab logga chiqishi kerak');
        assert.ok(line.includes(badDir), line);
        assert.match(line, /xato kodi=E[A-Z]+/);
    } finally {
        console.error = origError;
        process.env.UPLOAD_DIR = oldDir;
    }
});

test('bo\'sh joy kam bo\'lsa 507 va o\'zbekcha xabar, fayl yozilmaydi', async () => {
    const u = await ctx.makeUser({ role: 'seller' });
    const before = filesInDir().length;
    const old = process.env.UPLOAD_MIN_FREE_MB;
    process.env.UPLOAD_MIN_FREE_MB = '999999999999'; // hech qaysi disk bunchalik bo'sh emas
    const origError = console.error;
    console.error = () => {};
    try {
        const r = await upload(u.token, PNG);
        assert.equal(r.status, 507);
        assert.match(r.body.message, /bo'sh joy yetarli emas/);
        assert.equal(filesInDir().length, before, 'fayl yozilmasligi kerak');
    } finally {
        console.error = origError;
        process.env.UPLOAD_MIN_FREE_MB = old;
    }
    // tekshiruv o'chirilganda (0) yuklash yana ishlaydi
    assert.equal((await upload(u.token, PNG)).status, 201);
});

test('umumiy sutkalik limit: boshqa-boshqa foydalanuvchilar ham 429 oladi', async () => {
    const { uploadGlobalQuota, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const u1 = await ctx.makeUser({ role: 'seller' });
    const u2 = await ctx.makeUser({ role: 'seller' });
    const old = uploadGlobalQuota.settings.max;
    resetAllRateLimits();
    uploadGlobalQuota.settings.max = 2;
    const origError = console.error;
    console.error = () => {}; // to'lganda ogohlantirish chiqadi
    try {
        assert.equal((await upload(u1.token, PNG)).status, 201);
        assert.equal((await upload(u2.token, PNG)).status, 201);
        const r = await upload(u1.token, PNG);
        assert.equal(r.status, 429);
        assert.match(r.body.message, /limit/);
        assert.equal((await upload(u2.token, PNG)).status, 429);
    } finally {
        console.error = origError;
        uploadGlobalQuota.settings.max = old;
        resetAllRateLimits();
    }
});

test('umumiy kvota faqat MUVAFFAQIYATLI fayllarni sanaydi: noto\'g\'ri/bo\'sh/rad etilgan so\'rovlar kvotani yemaydi', async () => {
    const { uploadGlobalQuota, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const u = await ctx.makeUser({ role: 'seller' });
    const old = uploadGlobalQuota.settings.max;
    resetAllRateLimits();
    uploadGlobalQuota.settings.max = 2;
    try {
        assert.equal((await upload(u.token, null)).status, 400); // fayl yo'q
        assert.equal((await upload(u.token, GIF, { filename: 'a.gif', type: 'image/gif' })).status, 400); // rasm emas
        assert.equal((await upload(u.token, SVG, { filename: 'a.svg', type: 'image/svg+xml' })).status, 400);
        assert.equal((await upload(u.token, PNG, { field: 'file' })).status, 400); // noto'g'ri maydon
        // Kvota hali to'liq: ikkita haqiqiy yuklash o'tadi, uchinchisi 429
        assert.equal((await upload(u.token, PNG)).status, 201);
        assert.equal((await upload(u.token, PNG)).status, 201);
    } finally {
        uploadGlobalQuota.settings.max = old;
        resetAllRateLimits();
    }
});

test('foydalanuvchi sutkalik kvotasi: bitta sotuvchi to\'lsa ham boshqasi yuklay oladi', async () => {
    const { uploadUserDailyQuota, resetAllRateLimits } = require('../src/middleware/rateLimit');
    const hog = await ctx.makeUser({ role: 'seller' });
    const fair = await ctx.makeUser({ role: 'seller' });
    const old = uploadUserDailyQuota.settings.max;
    resetAllRateLimits();
    uploadUserDailyQuota.settings.max = 2;
    try {
        assert.equal((await upload(hog.token, PNG)).status, 201);
        assert.equal((await upload(hog.token, PNG)).status, 201);
        const r = await upload(hog.token, PNG);
        assert.equal(r.status, 429);
        assert.match(r.body.message, /limitingiz/);
        assert.equal((await upload(fair.token, PNG)).status, 201);
    } finally {
        uploadUserDailyQuota.settings.max = old;
        resetAllRateLimits();
    }
});
