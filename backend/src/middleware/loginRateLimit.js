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
    windowMs: envInt('LOGIN_RATE_WINDOW_MS', 15 * 60 * 1000),
    // Bitta IP dan har xil email bilan urinish (password spraying): IP bo'yicha umumiy chegara
    ipMaxFailures: envInt('LOGIN_RATE_IP_MAX', 50)
};

const CLEANUP_INTERVAL_MS = 60 * 1000;

// key -> { count, firstAt }
const attempts = new Map();
const MAX_ENTRIES = 50000; // xotira DoS dan himoya: to'lganda eng eskisi o'chiriladi

// Email 100 KB gacha bo'lishi mumkin: kalitga to'liq yozmaymiz, sha256 izini olamiz
// IPv6 da hujumchida odatda butun /64 blok bo'ladi: kalit uchun faqat birinchi 4 guruh olinadi
function normalizeIp(ip) {
    const s = String(ip || '');
    if (!s.includes(':') || s.startsWith('::ffff:')) return s; // IPv4 yoki IPv4-mapped
    const [head] = s.split('%');
    const [left, right = ''] = head.split('::');
    const l = left ? left.split(':') : [];
    const r = right ? right.split(':') : [];
    const full = [...l, ...Array(Math.max(0, 8 - l.length - r.length)).fill('0'), ...r];
    return full.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

function makeKeys(req) {
    const email = typeof req.body?.email === 'string'
        ? req.body.email.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFKC').trim().toLowerCase() : '';
    const digest = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
    const ip = normalizeIp(req.ip);
    return { emailKey: `${ip}|${digest}`, ipKey: `${ip}|*` };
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
    const { emailKey, ipKey } = makeKeys(req);
    const now = Date.now();
    // Ikki chegara: (IP+email) va (IP umumiy). Qaysi biri to'lgan bo'lsa, 429
    const blocked = [[emailKey, settings.maxFailures], [ipKey, settings.ipMaxFailures]]
        .map(([key, max]) => ({ entry: getEntry(key, now), max }))
        .find(({ entry, max }) => entry && entry.count >= max);
    if (blocked) {
        const retrySec = Math.max(1, Math.ceil((blocked.entry.firstAt + settings.windowMs - now) / 1000));
        res.set('Retry-After', String(retrySec));
        const minutes = Math.ceil(retrySec / 60);
        return res.status(429).json({
            message: `Juda ko'p muvaffaqiyatsiz urinish. ${minutes} daqiqadan keyin qayta urinib ko'ring`
        });
    }
    recordAttempt(emailKey, now);
    recordAttempt(ipKey, now);
    // Javob natijasiga qarab: 401 - sanalgan urinish qoladi; 2xx - faqat (IP+email) tozalanadi
    // (IP umumiy hisob tozalanmaydi: hujumchi o'z akkaunti bilan kirib uni nolga tushirmasin);
    // boshqasi (400, 5xx) - qaytariladi
    res.on('finish', () => {
        if (res.statusCode === 401) return;
        if (res.statusCode >= 200 && res.statusCode < 300) {
            attempts.delete(emailKey);
            refundAttempt(ipKey);
        } else {
            refundAttempt(emailKey);
            refundAttempt(ipKey);
        }
    });
    next();
}

// Testlar uchun: hamma hisobni tozalash
function resetLoginAttempts() {
    attempts.clear();
}

module.exports = { loginRateLimit, resetLoginAttempts, settings, normalizeIp };
