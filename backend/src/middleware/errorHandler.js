const GENERIC_MESSAGE = 'Serverda kutilmagan xatolik yuz berdi';

// express.json() xatolari uchun o'zbekcha xabarlar
const BODY_ERROR_MESSAGES = {
    'entity.too.large': 'So\'rov hajmi juda katta',
    'entity.parse.failed': 'So\'rov tanasidagi JSON noto\'g\'ri'
};

// Express'ning umumiy xato ishlovchisi: xatoni logga yozib, mijozga o'zbekcha { message } JSON qaytaradi.
// Kirish: err, req, res, next. Chiqish: status kodi va JSON javob (next chaqirilmaydi).
function errorHandler(err, req, res, next) {
    // Serverda to'liq log qoladi (mijozga emas)
    console.error(err);
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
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
