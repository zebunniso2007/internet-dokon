// Yuklangan rasmlar bilan ishlash: papka, tur aniqlash (magic bytes), mahalliy faylni o'chirish.
const fs = require('node:fs');
const path = require('node:path');

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB

// Saqlangan fayl nomi: 32 ta kichik hex belgi + kengaytma. image_url ham aynan shu shaklda bo'lishi shart
const LOCAL_IMAGE_RE = /^\/uploads\/([0-9a-f]{32}\.(?:jpg|png|webp))$/;

// Yuklash papkasida kamida shuncha bo'sh joy bo'lmasa yangi rasm qabul qilinmaydi (MB). Env: UPLOAD_MIN_FREE_MB
const DEFAULT_MIN_FREE_MB = 2048; // 2 GB

// Minimal bo'sh joy (bayt). Har chaqiruvda o'qiladi. 0 = tekshiruv o'chiq; noto'g'ri qiymat = standart.
function getMinFreeBytes() {
    const raw = (process.env.UPLOAD_MIN_FREE_MB || '').trim();
    const n = Number(raw);
    const mb = raw !== '' && Number.isFinite(n) && n >= 0 ? n : DEFAULT_MIN_FREE_MB;
    return mb * 1024 * 1024;
}

// UPLOAD_DIR: production'da standart /var/lib/dokon/uploads, aks holda backend/uploads.
// Har chaqiruvda o'qiladi (testlar muhitni o'zgartira oladi).
function getUploadDir() {
    const fromEnv = (process.env.UPLOAD_DIR || '').trim();
    if (fromEnv) return path.resolve(fromEnv);
    if (process.env.NODE_ENV === 'production') return '/var/lib/dokon/uploads';
    return path.join(__dirname, '..', '..', 'uploads');
}

// Yuklash papkasini (getUploadDir()) yo'q bo'lsa yaratadi.
// Kirish: yo'q. Chiqish: papka yo'li (string), Promise ichida.
async function ensureUploadDir() {
    const dir = getUploadDir();
    await fs.promises.mkdir(dir, { recursive: true, mode: 0o750 });
    return dir;
}

// Papkada yetarli bo'sh joy bormi? statfs xatosi yuklashni to'sib qo'ymaydi (log + davom).
// Kirish: dir (papka yo'li), statfsFn (testlar uchun almashtiriladi). Chiqish: { ok, freeBytes } (freeBytes xatoda null).
async function checkFreeSpace(dir, statfsFn = fs.promises.statfs) {
    try {
        const st = await statfsFn(dir);
        const freeBytes = Number(st.bavail) * Number(st.bsize);
        if (!Number.isFinite(freeBytes)) throw new Error('statfs natijasi noto\'g\'ri');
        return { ok: freeBytes >= getMinFreeBytes(), freeBytes };
    } catch (err) {
        console.error(`Bo'sh joyni tekshirib bo'lmadi (yuklash davom etadi): papka=${dir}, xato=${err.code || err.message}`);
        return { ok: true, freeBytes: null };
    }
}

// Faqat birinchi baytlarga qaraydi (mijoz bergan nom va mimetype ISHONCHSIZ).
// { ext, mime } yoki null qaytaradi.
function detectImageType(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
    if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return { ext: 'png', mime: 'image/png' };
    }
    if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
        return { ext: 'webp', mime: 'image/webp' };
    }
    return null;
}

// URL mahalliy rasm manzili ekanini (LOCAL_IMAGE_RE bo'yicha) tekshiradi.
// Kirish: url (istalgan qiymat). Chiqish: true yoki false.
function isLocalImageUrl(url) {
    return typeof url === 'string' && LOCAL_IMAGE_RE.test(url);
}

// Mahalliy rasm faylini o'chiradi. Faqat UPLOAD_DIR ichidagi, regex'dan o'tgan nom o'chiriladi.
// Xatolik (ENOENT ham) tashqariga chiqmaydi: faqat log. Natija: o'chirildi (true) yoki yo'q (false).
async function deleteLocalImage(url) {
    if (typeof url !== 'string') return false;
    const m = LOCAL_IMAGE_RE.exec(url);
    if (!m) return false;
    const dir = getUploadDir();
    const full = path.join(dir, m[1]);
    if (path.dirname(full) !== dir) return false; // qo'shimcha himoya
    try {
        await fs.promises.unlink(full);
        return true;
    } catch (err) {
        if (err.code !== 'ENOENT') console.error('Rasm faylini o\'chirib bo\'lmadi:', err.message);
        return false;
    }
}

module.exports = {
    MAX_UPLOAD_BYTES, DEFAULT_MIN_FREE_MB, LOCAL_IMAGE_RE, getMinFreeBytes, checkFreeSpace, getUploadDir, ensureUploadDir,
    detectImageType, isLocalImageUrl, deleteLocalImage
};
