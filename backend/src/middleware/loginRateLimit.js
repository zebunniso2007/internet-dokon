// Login brute-force himoyasi (yangi paketsiz, xotirada Map).
// Kalit: IP + email (kichik harfda). Oynada (standart 15 daqiqa) MUVAFFAQIYATSIZ
// urinishlar soni chegaraga (standart 10) yetsa, oyna tugaguncha 429 qaytadi.
// Muvaffaqiyatli kirishda hisob tozalanadi.
// Izoh: xotiradagi hisob server qayta ishga tushsa nolga tushadi va bir nechta
// jarayon (cluster) orasida bo'linmaydi - o'quv loyihasi uchun yetarli.

const crypto = require('node:crypto');

function envInt(name, fallback) {
    const n = Number.parseInt(process.env[name], 10);
    return Number.isInteger(n) && n > 0 ? n : fallback;
}

// Testlar uchun sozlanadigan (env yoki shu obyektni o'zgartirish orqali)
const settings = {
    maxFailures: envInt('LOGIN_RATE_MAX', 10),
    windowMs: envInt('LOGIN_RATE_WINDOW_MS', 15 * 60 * 1000)
};

const CLEANUP_INTERVAL_MS = 60 * 1000;

// key -> { count, firstAt }
const attempts = new Map();
const MAX_ENTRIES = 50000; // xotira DoS dan himoya: to'lganda eng eskisi o'chiriladi

// Email 100 KB gacha bo'lishi mumkin: kalitga to'liq yozmaymiz, sha256 izini olamiz
function makeKey(req) {
    const email = typeof req.body?.email === 'string'
        ? req.body.email.normalize('NFKC').trim().toLowerCase() : '';
    const digest = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
    return `${req.ip}|${digest}`;
}

// Oynasi tugagan yozuvni qaytarmaydi
function getEntry(key, now) {
    const entry = attempts.get(key);
    if (entry && now - entry.firstAt >= settings.windowMs) {
        attempts.delete(key);
        return undefined;
    }
    return entry;
}

// Urinishni so'rov KELGANDA sanaymiz (parallel so'rovlar bilan aylanib o'tib bo'lmasin)
function recordAttempt(key, now) {
    const entry = getEntry(key, now);
    if (!entry && attempts.size >= MAX_ENTRIES) {
        attempts.delete(attempts.keys().next().value); // eng eskisini o'chiramiz
    }
    attempts.set(key, entry
        ? { count: entry.count + 1, firstAt: entry.firstAt }
        : { count: 1, firstAt: now });
}

// Xato parol bo'lmagan so'rov (masalan 400 yoki 5xx) uchun sanalgan urinishni qaytaramiz
function refundAttempt(key) {
    const entry = attempts.get(key);
    if (!entry) return;
    if (entry.count <= 1) attempts.delete(key);
    else attempts.set(key, { count: entry.count - 1, firstAt: entry.firstAt });
}

// Eskirgan yozuvlarni davriy tozalash; unref() - taymer jarayonni (testlarni) ushlab turmaydi
const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of attempts) {
        if (now - entry.firstAt >= settings.windowMs) attempts.delete(key);
    }
}, CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

function loginRateLimit(req, res, next) {
    const key = makeKey(req);
    const now = Date.now();
    const entry = getEntry(key, now);
    if (entry && entry.count >= settings.maxFailures) {
        const retrySec = Math.max(1, Math.ceil((entry.firstAt + settings.windowMs - now) / 1000));
        res.set('Retry-After', String(retrySec));
        const minutes = Math.ceil(retrySec / 60);
        return res.status(429).json({
            message: `Juda ko'p muvaffaqiyatsiz urinish. ${minutes} daqiqadan keyin qayta urinib ko'ring`
        });
    }
    recordAttempt(key, now);
    // Javob natijasiga qarab: 401 - sanalgan urinish qoladi, 2xx - hisob tozalanadi, boshqasi - qaytariladi
    res.on('finish', () => {
        if (res.statusCode === 401) return;
        if (res.statusCode >= 200 && res.statusCode < 300) attempts.delete(key);
        else refundAttempt(key);
    });
    next();
}

// Testlar uchun: hamma hisobni tozalash
function resetLoginAttempts() {
    attempts.clear();
}

module.exports = { loginRateLimit, resetLoginAttempts, settings };
