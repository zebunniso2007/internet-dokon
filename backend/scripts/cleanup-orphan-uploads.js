#!/usr/bin/env node
// Yetim rasmlarni topadi: UPLOAD_DIR dagi, 24 soatdan eski va products.image_url da YO'Q fayllar.
// STANDART: faqat ro'yxat chiqaradi (dry-run). Fayllar faqat `--apply` bilan o'chiriladi.
//
// Ishlatish (backend/ papkasidan, server bilan bir xil muhitda):
//   node scripts/cleanup-orphan-uploads.js            # faqat ro'yxat
//   node scripts/cleanup-orphan-uploads.js --apply    # haqiqatan o'chiradi
//
// Xavfsizlik: faqat `uploads.js` dagi LOCAL_IMAGE_RE (32 hex + jpg/png/webp) ga mos, oddiy (symlink emas) fayllarga
// tegadi; fayl yo'li UPLOAD_DIR ning o'zida bo'lishi (path.dirname tekshiruvi) shart. Papkadan tashqariga tegmaydi.
const fs = require('node:fs');
const path = require('node:path');
const { LOCAL_IMAGE_RE, getUploadDir } = require('../src/config/uploads');

const MIN_AGE_MS = 24 * 60 * 60 * 1000; // 24 soatdan yosh fayllarga tegilmaydi (hali mahsulotga biriktirilmagan bo'lishi mumkin)

// Fayl nomi xavfsiz shaklda va aynan dir ichida ekanini tekshiradi. Chiqish: to'liq yo'l yoki null.
function safeFullPath(dir, name) {
    if (typeof name !== 'string' || !LOCAL_IMAGE_RE.test(`/uploads/${name}`)) return null;
    const full = path.join(dir, name);
    if (path.dirname(full) !== dir) return null;
    return full;
}

// DB dagi mahsulotlar ishlatayotgan fayl nomlari to'plami (Set<string>).
// Kirish: executeFn(sql, params) (db.js dagi execute yoki test uchun stub).
async function loadReferenced(executeFn) {
    const rows = await executeFn("SELECT image_url FROM products WHERE image_url LIKE '/uploads/%'", []);
    const set = new Set();
    for (const r of rows) {
        const m = typeof r.image_url === 'string' ? LOCAL_IMAGE_RE.exec(r.image_url) : null;
        if (m) set.add(m[1]);
    }
    return set;
}

// Yetim nomzodlarni topadi (hech narsani o'chirmaydi).
// Kirish: dir (UPLOAD_DIR), referenced (Set), now (ms), minAgeMs. Chiqish: [{ name, full, size, ageHours }].
async function findOrphans(dir, referenced, { now = Date.now(), minAgeMs = MIN_AGE_MS } = {}) {
    let entries;
    try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (err) {
        if (err.code === 'ENOENT') return [];
        throw err;
    }
    const result = [];
    for (const ent of entries) {
        if (!ent.isFile()) continue; // papka, symlink va boshqalarga tegilmaydi
        const full = safeFullPath(dir, ent.name);
        if (!full || referenced.has(ent.name)) continue;
        let st;
        try {
            st = await fs.promises.lstat(full);
        } catch {
            continue; // orada o'chib ketgan
        }
        if (!st.isFile() || now - st.mtimeMs < minAgeMs) continue;
        result.push({ name: ent.name, full, size: st.size, ageHours: Math.floor((now - st.mtimeMs) / 3600000) });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
}

// Berilgan nomzodlarni o'chiradi. Har bir fayl yana bir marta xavfsizlik tekshiruvidan o'tadi.
// Chiqish: { deleted: [nomlar], failed: [{ name, error }] }.
async function deleteOrphans(dir, orphans) {
    const deleted = [];
    const failed = [];
    for (const o of orphans) {
        const full = safeFullPath(dir, o.name);
        if (!full) {
            failed.push({ name: o.name, error: 'xavfsiz nom emas' });
            continue;
        }
        try {
            const st = await fs.promises.lstat(full);
            if (!st.isFile()) throw new Error('oddiy fayl emas');
            await fs.promises.unlink(full);
            deleted.push(o.name);
        } catch (err) {
            if (err.code === 'ENOENT') continue;
            failed.push({ name: o.name, error: err.code || err.message });
        }
    }
    return { deleted, failed };
}

const formatKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

// Skriptning asosiy ishi. Kirish: { apply, dir, executeFn, now, log }. Chiqish: { orphans, deleted, failed }.
async function run({ apply = false, dir = getUploadDir(), executeFn, now = Date.now(), log = console.log } = {}) {
    const referenced = await loadReferenced(executeFn);
    const orphans = await findOrphans(dir, referenced, { now });
    log(`Papka: ${dir}`);
    log(`Bazada ishlatilayotgan fayllar: ${referenced.size}; yetim nomzodlar (24 soatdan eski): ${orphans.length}`);
    for (const o of orphans) log(`  ${o.name}  ${formatKb(o.size)}  ${o.ageHours} soat`);
    if (!apply) {
        log(orphans.length ? "Bu faqat ro'yxat (dry-run). O'chirish uchun --apply bilan qayta ishga tushiring." : "Yetim fayl yo'q.");
        return { orphans, deleted: [], failed: [] };
    }
    if (orphans.length === 0) return { orphans, deleted: [], failed: [] };
    // O'chirishdan oldin bazani yana bir marta tekshiramiz (orada mahsulotga biriktirilgan bo'lishi mumkin)
    const fresh = await loadReferenced(executeFn);
    const toDelete = orphans.filter((o) => !fresh.has(o.name));
    const { deleted, failed } = await deleteOrphans(dir, toDelete);
    log(`O'chirildi: ${deleted.length}; xato: ${failed.length}`);
    for (const f of failed) log(`  XATO ${f.name}: ${f.error}`);
    return { orphans, deleted, failed };
}

async function main() {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
    const args = process.argv.slice(2);
    if (args.includes('--help') || args.includes('-h')) {
        console.log("Ishlatish: node scripts/cleanup-orphan-uploads.js [--apply]\nStandart: faqat ro'yxat (dry-run). --apply: o'chiradi.");
        return;
    }
    const unknown = args.filter((a) => a !== '--apply');
    if (unknown.length) {
        console.error(`Noma'lum argument: ${unknown.join(' ')}`);
        process.exitCode = 2;
        return;
    }
    const { initDB, execute, closeDB } = require('../src/config/db');
    await initDB();
    try {
        const r = await run({ apply: args.includes('--apply'), executeFn: execute });
        if (r.failed.length) process.exitCode = 1;
    } finally {
        await closeDB();
    }
}

if (require.main === module) {
    main().catch((err) => {
        // Baza ulanmasa hech narsa o'chirilmaydi
        console.error('Xatolik (hech narsa o\'chirilmadi):', err.message);
        process.exit(1);
    });
}

module.exports = { MIN_AGE_MS, safeFullPath, loadReferenced, findOrphans, deleteOrphans, run };
