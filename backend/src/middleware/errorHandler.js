const GENERIC_MESSAGE = 'Serverda kutilmagan xatolik yuz berdi';

// express.json() xatolari uchun o'zbekcha xabarlar
const BODY_ERROR_MESSAGES = {
    'entity.too.large': 'So\'rov hajmi juda katta',
    'entity.parse.failed': 'So\'rov tanasidagi JSON noto\'g\'ri'
};

const MAX_LOG_PATH = 200;

// Logga yoziladigan matndan boshqaruv belgilarini (yangi qator ham) olib tashlaydi va uzunligini kesadi (log buzish/to'ldirishdan himoya).
function cleanForLog(value, max) {
    return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '').slice(0, max);
}

// MySQL (mysql2) xatosimi? Ularning message/sqlMessage qismida foydalanuvchi qiymati (masalan email) bo'lishi mumkin
// ("Duplicate entry 'a@b.c' for key ..."), shuning uchun matni logga yozilmaydi.
function isSqlError(err) {
    return err.sqlMessage !== undefined || err.sqlState !== undefined || err.sql !== undefined;
}

// Faqat stack kadrlari ("    at ..."): birinchi qator (xato xabari) tashlanadi
function stackFramesOnly(stack) {
    return String(stack).split('\n').filter((l) => /^\s+at /.test(l)).join('\n');
}

// Xatoni logga yozadi. MUHIM: `err.body` (body-parser xom so'rov tanasini shu yerga qo'yadi, unda parol
// bo'lishi mumkin) hech qachon logga chiqmaydi, shuning uchun xato obyektining o'zi emas, faqat tanlangan maydonlar yoziladi.
// 4xx: faqat err.type, err.status, method, path. 5xx: shular + stack (body'siz).
// MySQL xatosida err.message/sqlMessage/sql yozilmaydi: faqat code, errno, sqlState va stack kadrlari.
// path 200 belgigacha kesiladi va boshqaruv belgilaridan tozalanadi.
function logError(err, req, status) {
    const method = cleanForLog((req && req.method) || '-', 16);
    const path = cleanForLog((req && req.path) || '-', MAX_LOG_PATH);
    if (status < 500) {
        console.error(`So'rov xatosi: ${method} ${path} status=${status} type=${cleanForLog(err.type || '-', 60)}`);
        return;
    }
    if (isSqlError(err)) {
        const parts = [`code=${cleanForLog(err.code || '-', 60)}`, `errno=${cleanForLog(err.errno === undefined ? '-' : err.errno, 20)}`, `sqlState=${cleanForLog(err.sqlState || '-', 10)}`];
        console.error(`Server xatosi (SQL): ${method} ${path} status=${status} ${parts.join(' ')}\n${stackFramesOnly(err.stack || '')}`);
        return;
    }
    const detail = err.stack || err.message || String(err);
    console.error(`Server xatosi: ${method} ${path} status=${status}${err.code ? ` code=${cleanForLog(err.code, 60)}` : ''}\n${detail}`);
}

// Express'ning umumiy xato ishlovchisi: xatoni logga yozib, mijozga o'zbekcha { message } JSON qaytaradi.
// Kirish: err, req, res, next. Chiqish: status kodi va JSON javob (next chaqirilmaydi).
function errorHandler(err, req, res, next) {
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
    logError(err, req, status);
    if (status >= 500) {
        // Kutilmagan xato: ichki xabar yoki SQL tafsiloti mijozga chiqmaydi
        return res.status(status).json({ message: GENERIC_MESSAGE });
    }
    // multer xatosi (agar route ichida tarjima qilinmagan bo'lsa ham xom matn chiqmasin)
    if (err.name === 'MulterError') {
        return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
            message: err.code === 'LIMIT_FILE_SIZE' ? 'Rasm hajmi 3 MB dan oshmasligi kerak' : 'Yuklash so\'rovi noto\'g\'ri'
        });
    }
    // body-parser/zlib xatolari: xom ichki matn chiqmasin
    const message = BODY_ERROR_MESSAGES[err.type]
        || (err.type ? 'So\'rov noto\'g\'ri' : (err.message || GENERIC_MESSAGE));
    res.status(status).json({ message });
}

module.exports = errorHandler;
