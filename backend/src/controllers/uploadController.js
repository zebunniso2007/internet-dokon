const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const multer = require('multer');
const { recordUpload } = require('../middleware/rateLimit');
const { MAX_UPLOAD_BYTES, getUploadDir, ensureUploadDir, detectImageType, checkFreeSpace } = require('../config/uploads');

// Xotirada saqlash: diskka faqat tekshiruvdan o'tgan baytlar yoziladi
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, parts: 6 }
}).single('image');

// Kirish: status (HTTP kodi) va message (mijozga ko'rinadigan matn). Chiqish: status xossali Error obyekti, next(err) ga uzatiladi.
function httpError(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
}

// multer xatolarini o'zbekcha xabarga aylantiradi (xom multer matni mijozga chiqmaydi)
function parseUpload(req, res, next) {
    upload(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') {
            return next(httpError(413, 'Rasm hajmi 3 MB dan oshmasligi kerak'));
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
            return next(httpError(400, 'Rasm "image" maydonida yuborilishi kerak'));
        }
        if (err.name === 'MulterError') {
            return next(httpError(400, 'Yuklash so\'rovi noto\'g\'ri'));
        }
        // Noto'g'ri multipart tana va h.k.: 400 (so'rov xatosi), 5xx emas
        console.error('Yuklash tahlilida xato:', err.message);
        return next(httpError(400, 'Yuklash so\'rovi noto\'g\'ri'));
    });
}

// POST /api/uploads: { url: '/uploads/<tasodifiy>.<ext>' }
async function uploadImage(req, res, next) {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'Rasm fayli yuborilmadi ("image" maydoni)' });
        }
        const type = detectImageType(req.file.buffer);
        if (!type) {
            return res.status(400).json({ message: 'Faqat JPEG, PNG yoki WebP rasm yuklash mumkin' });
        }
        // Mijoz bergan fayl nomi HECH QAYERDA ishlatilmaydi
        const name = `${crypto.randomBytes(16).toString('hex')}.${type.ext}`;
        let dir;
        try {
            dir = await ensureUploadDir();
            // Disk to'lib ketmasin: bo'sh joy kam bo'lsa yozmaymiz (507). statfs xatosi yuklashni to'smaydi.
            const space = await checkFreeSpace(dir);
            if (!space.ok) {
                console.error(`Rasm saqlanmadi: bo'sh joy kam (${Math.floor(space.freeBytes / 1024 / 1024)} MB), papka=${dir}`);
                return res.status(507).json({ message: "Serverda bo'sh joy yetarli emas, rasm yuklab bo'lmadi. Keyinroq urinib ko'ring" });
            }
            // 'wx': mavjud faylni ustidan yozmaydi
            await fs.promises.writeFile(path.join(dir, name), req.file.buffer, { flag: 'wx', mode: 0o640 });
        } catch (err) {
            // Papkaga yozib bo'lmadi (masalan EACCES, ENOENT): sabab faqat serverda logga chiqadi,
            // mijozga umumiy xabar boradi (errorHandler 500 da ichki tafsilotni yashiradi)
            console.error(`Rasm saqlanmadi: papka=${dir || getUploadDir()}, xato kodi=${err.code || "noma'lum"}`);
            throw err;
        }
        // Fayl diskka yozildi: endi sutkalik kvotalarga hisoblanadi
        recordUpload(req);
        res.status(201).json({ url: `/uploads/${name}` });
    } catch (err) {
        next(err);
    }
}

module.exports = { parseUpload, uploadImage };
