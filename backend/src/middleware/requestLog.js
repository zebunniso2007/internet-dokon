const crypto = require('node:crypto');

// So'rovlar logi: metod, yo'l (so'rov qatorisiz), status, davomiylik (ms), qisqa so'rov id.
// HECH QACHON yozilmaydi: so'rov/javob tanasi, sarlavhalar (Authorization), token, email, IP, ?query.
// O'chirish: REQUEST_LOG=0 (testlarda ham o'chiq). X-Request-Id sarlavhasi har doim qo'yiladi.
const MAX_PATH_LENGTH = 200;

function enabled() {
    return process.env.REQUEST_LOG !== '0' && process.env.NODE_ENV !== 'test';
}

// Yo'l: ?query kesiladi, boshqaruv belgilari olib tashlanadi (log qatorini buzmasligi uchun), uzunligi chegaralanadi
function safePath(url) {
    const path = String(url || '').split('?')[0].split('#')[0];
    return path.replace(/[^\x21-\x7e]/g, '?').slice(0, MAX_PATH_LENGTH);
}

function requestLog(req, res, next) {
    // Mijozdan kelgan id ishlatilmaydi (log qatoriga zararli matn kiritilmasligi uchun)
    const id = crypto.randomUUID().slice(0, 8);
    res.setHeader('X-Request-Id', id);
    if (!enabled()) return next();
    const start = process.hrtime.bigint();
    const path = safePath(req.originalUrl);
    res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(`[${id}] ${req.method} ${path} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });
    next();
}

module.exports = requestLog;
module.exports.safePath = safePath;
