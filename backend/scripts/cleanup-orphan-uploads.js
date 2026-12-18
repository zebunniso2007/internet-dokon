#!/usr/bin/env node
// Yetim rasmlarni topadi: UPLOAD_DIR dagi, 24 soatdan eski va products.image_url da YO'Q fayllar.
// STANDART: faqat ro'yxat chiqaradi (dry-run). Fayllar faqat `--apply` bilan o'chiriladi.
//
// Ishlatish (backend/ papkasidan, server bilan bir xil muhitda):
//   node scripts/cleanup-orphan-uploads.js            # faqat ro'yxat
//   node scripts/cleanup-orphan-uploads.js --apply    # haqiqatan o'chiradi
//   node scripts/cleanup-orphan-uploads.js --apply --force  # xavfsizlik to'xtatgichlaridan o'tadi (pastga qarang)
//
// Ishga tushganda DB_NAME va papka yo'li chop etiladi: noto'g'ri bazaga ulanganingizni darhol ko'rasiz.
// --apply himoyalari (hammasi yetim hisoblanishi baza noto'g'ri/bo'sh bo'lsa sodir bo'ladi, shuning uchun to'xtatamiz):
//   1) DB_NAME `_test` bilan tugasa --apply HECH QACHON ishlamaydi (--force ham o'tkazmaydi).
//   2) Bazadagi ishlatilayotgan fayllar ro'yxati BO'SH-u, yetim nomzodlar bor bo'lsa to'xtaydi.
//   3) O'chiriladigan ulush papkadagi barcha rasm fayllarining 50% idan ko'p bo'lsa to'xtaydi.
//   2) va 3) uchun --force bor. XAVF: --force bilan noto'g'ri/bo'sh bazaga ulanilsa BARCHA rasmlar o'chib ketishi mumkin
//   (qaytarib bo'lmaydi). Faqat DB_NAME va papka to'g'riligiga ishonch hosil qilgach va zaxira nusxa bor bo'lsa ishlating.
//
// Xavfsizlik: faqat `uploads.js` dagi LOCAL_IMAGE_RE (32 hex + jpg/png/webp) ga mos, oddiy (symlink emas) fayllarga
// tegadi; fayl yo'li UPLOAD_DIR ning o'zida bo'lishi (path.dirname tekshiruvi) shart. Papkadan tashqariga tegmaydi.
const fs = require('node:fs');
const path = require('node:path');
const { LOCAL_IMAGE_RE, getUploadDir } = require('../src/config/uploads');

const MIN_AGE_MS = 24 * 60 * 60 * 1000; // 24 soatdan yosh fayllarga tegilmaydi (hali mahsulotga biriktirilmagan bo'lishi mumkin)
const MAX_DELETE_SHARE = 0.5; // bir martada papkadagi rasmlarning shundan ko'pini o'chirish --force siz taqiqlanadi

// URL ichidan saqlangan fayl nomini ajratadi: nisbiy `/uploads/<hex>.jpg` ham, to'liq `https://domen/uploads/<hex>.jpg` ham
// (so'rov qatori `?x` yoki `#x` bilan ham). Boshqa joydagi rasmlar (masalan /assets/demo/) mos kelmaydi. Chiqish: nom yoki null.
const REFERENCED_NAME_RE = /\/([0-9a-f]{32}\.(?:jpg|png|webp))(?:$|[?#])/;
function extractUploadName(url) {
    const m = typeof url === 'string' ? REFERENCED_NAME_RE.exec(url) : null;
    return m ? m[1] : null;
}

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
    // '%/uploads/%': sotuvchi to'liq https://<domen>/uploads/... manzilini saqlagan bo'lishi mumkin (u ham ishlatilayotgan hisoblanadi)
    const rows = await executeFn("SELECT image_url FROM products WHERE image_url LIKE '%/uploads/%'", []);
    const set = new Set();
    for (const r of rows) {
        const name = extractUploadName(r.image_url);
        if (name) set.add(name);
    }
    return set;
}

// Yetim nomzodlarni topadi (hech narsani o'chirmaydi).
// Kirish: dir (UPLOAD_DIR), referenced (Set), now (ms), minAgeMs.
// Chiqish: { orphans: [{ name, full, size, ageHours }], total } (total: papkadagi barcha saqlangan-nomli rasm fayllari soni).
async function scanUploads(dir, referenced, { now = Date.now(), minAgeMs = MIN_AGE_MS } = {}) {
    let entries;
    try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (err) {
        if (err.code === 'ENOENT') return { orphans: [], total: 0 };
        throw err;
    }
    const result = [];
    let total = 0;
    for (const ent of entries) {
        if (!ent.isFile()) continue; // papka, symlink va boshqalarga tegilmaydi
        const full = safeFullPath(dir, ent.name);
        if (!full) continue;
        total += 1;
        if (referenced.has(ent.name)) continue;
        let st;
        try {
            st = await fs.promises.lstat(full);
        } catch {
            continue; // orada o'chib ketgan
        }
        if (!st.isFile() || now - st.mtimeMs < minAgeMs) continue;
        result.push({ name: ent.name, full, size: st.size, ageHours: Math.floor((now - st.mtimeMs) / 3600000) });
    }
    return { orphans: result.sort((a, b) => a.name.localeCompare(b.name)), total };
}

// Faqat yetim ro'yxatini qaytaradi (scanUploads ning qisqa shakli).
async function findOrphans(dir, referenced, opts) {
    return (await scanUploads(dir, referenced, opts)).orphans;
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

// --apply ni to'xtatish sababini qaytaradi (yoki null: davom etish mumkin).
// Kirish: apply, force, dbName, referencedCount, orphanCount, total.
function applyRefusal({ force, dbName, referencedCount, orphanCount, total }) {
    if (/_test$/.test(dbName || '')) {
        return `DB_NAME "${dbName}" test bazasi (_test bilan tugaydi): bunday bazaga qarab o'chirish rad etildi (--force ham o'tkazmaydi).`;
    }
    if (force) return null;
    if (referencedCount === 0 && orphanCount > 0) {
        return "Bazada ishlatilayotgan rasm topilmadi (ro'yxat bo'sh), lekin yetim nomzodlar bor: baza noto'g'ri yoki bo'sh bo'lishi mumkin, shuning uchun hammasi yetim ko'rinyapti. DB_NAME ni tekshiring. Aniq ishonchingiz komil bo'lsa --force.";
    }
    if (total > 0 && orphanCount / total > MAX_DELETE_SHARE) {
        return `O'chiriladigan ulush ${Math.round((orphanCount / total) * 100)}% (${orphanCount}/${total}), ${MAX_DELETE_SHARE * 100}% dan ko'p: baza noto'g'ri bo'lishi mumkin. DB_NAME va papkani tekshiring. Aniq ishonchingiz komil bo'lsa --force.`;
    }
    return null;
}

// Skriptning asosiy ishi. Kirish: { apply, force, dbName, dir, executeFn, now, log }.
// Chiqish: { orphans, deleted, failed, refused } (refused: apply to'xtatilgan bo'lsa sabab matni, aks holda null).
async function run({ apply = false, force = false, dbName = process.env.DB_NAME, dir = getUploadDir(), executeFn, now = Date.now(), log = console.log } = {}) {
    log(`Baza (DB_NAME): ${dbName || "(o'rnatilmagan)"}`);
    log(`Papka: ${dir}`);
    // test bazasiga qarab --apply bazaga hatto so'rov yubormasdan rad etiladi
    if (apply && /_test$/.test(dbName || '')) {
        const refused = applyRefusal({ force, dbName, referencedCount: 0, orphanCount: 0, total: 0 });
        log(`TO'XTATILDI: ${refused}`);
        return { orphans: [], deleted: [], failed: [], refused };
    }
    const referenced = await loadReferenced(executeFn);
    const { orphans, total } = await scanUploads(dir, referenced, { now });
    log(`Bazada ishlatilayotgan fayllar: ${referenced.size}; papkadagi rasmlar: ${total}; yetim nomzodlar (24 soatdan eski): ${orphans.length}`);
    for (const o of orphans) log(`  ${o.name}  ${formatKb(o.size)}  ${o.ageHours} soat`);
    if (!apply) {
        log(orphans.length ? "Bu faqat ro'yxat (dry-run). O'chirish uchun --apply bilan qayta ishga tushiring." : "Yetim fayl yo'q.");
        return { orphans, deleted: [], failed: [], refused: null };
    }
    if (orphans.length === 0) return { orphans, deleted: [], failed: [], refused: null };
    const refused = applyRefusal({ force, dbName, referencedCount: referenced.size, orphanCount: orphans.length, total });
    if (refused) {
        log(`TO'XTATILDI (hech narsa o'chirilmadi): ${refused}`);
        return { orphans, deleted: [], failed: [], refused };
    }
    // O'chirishdan oldin bazani yana bir marta tekshiramiz (orada mahsulotga biriktirilgan bo'lishi mumkin)
    const fresh = await loadReferenced(executeFn);
    const toDelete = orphans.filter((o) => !fresh.has(o.name));
    const { deleted, failed } = await deleteOrphans(dir, toDelete);
    log(`O'chirildi: ${deleted.length}; xato: ${failed.length}`);
    for (const f of failed) log(`  XATO ${f.name}: ${f.error}`);
    return { orphans, deleted, failed, refused: null };
}

async function main() {
    require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
    const args = process.argv.slice(2);
    if (args.includes('--help') || args.includes('-h')) {
        console.log("Ishlatish: node scripts/cleanup-orphan-uploads.js [--apply [--force]]\nStandart: faqat ro'yxat (dry-run). --apply: o'chiradi. --force: bo'sh-baza va 50% himoyasidan o'tadi (XAVFLI, _test bazasida baribir rad etiladi).");
        return;
    }
    const unknown = args.filter((a) => a !== '--apply' && a !== '--force');
    if (unknown.length) {
        console.error(`Noma'lum argument: ${unknown.join(' ')}`);
        process.exitCode = 2;
        return;
    }
    // Test bazasiga qarab --apply bazaga ulanmasdan rad etiladi (DB_NAME va papka baribir ko'rsatiladi)
    const dbName = process.env.DB_NAME;
    if (args.includes('--apply') && /_test$/.test(dbName || '')) {
        console.log(`Baza (DB_NAME): ${dbName}\nPapka: ${getUploadDir()}`);
        console.error(`TO'XTATILDI: ${applyRefusal({ force: true, dbName, referencedCount: 0, orphanCount: 0, total: 0 })}`);
        process.exitCode = 1;
        return;
    }
    const { initDB, execute, closeDB } = require('../src/config/db');
    await initDB();
    try {
        const r = await run({ apply: args.includes('--apply'), force: args.includes('--force'), executeFn: execute });
        if (r.failed.length || r.refused) process.exitCode = 1;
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

module.exports = { MIN_AGE_MS, MAX_DELETE_SHARE, safeFullPath, extractUploadName, loadReferenced, scanUploads, findOrphans, deleteOrphans, applyRefusal, run };
