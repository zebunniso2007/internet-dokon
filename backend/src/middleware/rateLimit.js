// Umumiy so'rov limiti (xotirada, yangi paketsiz): oynada ko'pi bilan `max` so'rov.
// register (IP bo'yicha) va parol almashtirish (foydalanuvchi bo'yicha) uchun.
// Izoh: xotiradagi hisob server qayta ishga tushsa nolga tushadi (o'quv loyihasi uchun yetarli).

const MAX_ENTRIES = 50000;

function envInt(name, fallback) {
    const n = Number.parseInt(process.env[name], 10);
    return Number.isInteger(n) && n > 0 ? n : fallback;
}

const limiters = [];

// keyFn(req) -> kalit; sozlamalar `settings` obyektida (testlar o'zgartira oladi)
function createRateLimit({ name, envPrefix, max, windowMs, keyFn, message }) {
    const settings = {
        max: envInt(`${envPrefix}_MAX`, max),
        windowMs: envInt(`${envPrefix}_WINDOW_MS`, windowMs)
    };
    const hits = new Map(); // kalit -> { count, firstAt }

    const middleware = (req, res, next) => {
        const key = keyFn(req);
        const now = Date.now();
        let entry = hits.get(key);
        if (entry && now - entry.firstAt >= settings.windowMs) {
            hits.delete(key);
            entry = undefined;
        }
        if (entry && entry.count >= settings.max) {
            const retrySec = Math.max(1, Math.ceil((entry.firstAt + settings.windowMs - now) / 1000));
            res.set('Retry-After', String(retrySec));
            return res.status(429).json({ message });
        }
        if (!entry && hits.size >= MAX_ENTRIES) hits.delete(hits.keys().next().value);
        hits.set(key, entry ? { count: entry.count + 1, firstAt: entry.firstAt } : { count: 1, firstAt: now });
        next();
    };
    const timer = setInterval(() => {
        const now = Date.now();
        for (const [k, e] of hits) if (now - e.firstAt >= settings.windowMs) hits.delete(k);
    }, 60 * 1000);
    timer.unref();

    limiters.push(hits);
    return { middleware, settings, name };
}

function resetAllRateLimits() {
    for (const hits of limiters) hits.clear();
}

const registerLimit = createRateLimit({
    name: 'register', envPrefix: 'REGISTER_RATE', max: 20, windowMs: 60 * 60 * 1000,
    keyFn: (req) => req.ip,
    message: "Juda ko'p ro'yxatdan o'tish urinishi. Keyinroq qayta urinib ko'ring"
});

// Parol almashtirish: requireAuth dan KEYIN turadi, shuning uchun req.user.id bor
const passwordLimit = createRateLimit({
    name: 'password', envPrefix: 'PASSWORD_RATE', max: 10, windowMs: 15 * 60 * 1000,
    keyFn: (req) => `u${req.user.id}`,
    message: "Parolni juda ko'p almashtirishga urindingiz. Keyinroq qayta urinib ko'ring"
});

// Vaqtinchalik parol berish: admin bo'yicha soatiga ko'pi bilan 20 ta (requireAdmin dan KEYIN)
const tempPasswordLimit = createRateLimit({
    name: 'temp-password', envPrefix: 'TEMP_PASSWORD_RATE', max: 20, windowMs: 60 * 60 * 1000,
    keyFn: (req) => `u${req.user.id}`,
    message: "Juda ko'p vaqtinchalik parol berish urinishi. Keyinroq qayta urinib ko'ring"
});

// Parol tiklash so'rovi (ommaviy): IP bo'yicha soatiga 5 ta
const forgotIpLimit = createRateLimit({
    name: 'forgot-ip', envPrefix: 'FORGOT_IP_RATE', max: 5, windowMs: 60 * 60 * 1000,
    keyFn: (req) => req.ip,
    message: "Juda ko'p so'rov yuborildi. Keyinroq qayta urinib ko'ring"
});
// Bir email uchun soatiga 3 ta (kalit uzunligi cheklangan, xotira to'lmasin)
const forgotEmailLimit = createRateLimit({
    name: 'forgot-email', envPrefix: 'FORGOT_EMAIL_RATE', max: 3, windowMs: 60 * 60 * 1000,
    keyFn: (req) => {
        const e = req.body && req.body.email;
        return `e${typeof e === 'string' ? e.toLowerCase().slice(0, 190) : ''}`;
    },
    message: "Juda ko'p so'rov yuborildi. Keyinroq qayta urinib ko'ring"
});

// Rasm yuklash: foydalanuvchi bo'yicha soatiga 30 ta URINISH (requireAuth dan KEYIN; noto'g'ri so'rovlar ham hisoblanadi)
const UPLOAD_USER_HOURLY_MAX = 30;
const uploadLimit = createRateLimit({
    name: 'upload', envPrefix: 'UPLOAD_RATE', max: UPLOAD_USER_HOURLY_MAX, windowMs: 60 * 60 * 1000,
    keyFn: (req) => `u${req.user.id}`,
    message: "Juda ko'p rasm yuklash urinishi. Keyinroq qayta urinib ko'ring"
});

// Kvota (sutkalik hisob): createRateLimit dan farqi, hisob so'rov kelganda EMAS, ish MUVAFFAQIYATLI tugagach oshiriladi.
//   check  : middleware. Hisob >= max bo'lsa 429, aks holda o'tkazadi (hisobni OSHIRMAYDI).
//   record : amalni muvaffaqiyatli bajargandan keyin chaqiriladi (hisobni 1 ga oshiradi).
// Shunda noto'g'ri/bo'sh so'rovlar yoki saqlanmagan fayllar kvotani yemaydi.
// To'lganda `onFull(key)` oyna davomida BIR marta chaqiriladi (log spamsiz).
// Izoh: tekshiruv va yozish orasida bir vaqtda kelgan so'rovlar max dan biroz oshib ketishi mumkin (o'quv loyihasi uchun yetarli).
function createQuota({ name, envPrefix, max, windowMs, keyFn, message, onFull }) {
    const settings = {
        max: envInt(`${envPrefix}_MAX`, max),
        windowMs: envInt(`${envPrefix}_WINDOW_MS`, windowMs)
    };
    const entries = new Map(); // kalit -> { count, firstAt, warned }

    // Oynasi tugagan yozuvni o'chirib, joriy yozuvni (yoki undefined) qaytaradi
    const current = (key, now) => {
        const e = entries.get(key);
        if (e && now - e.firstAt >= settings.windowMs) {
            entries.delete(key);
            return undefined;
        }
        return e;
    };
    const warnOnce = (e, key) => {
        if (e.warned) return;
        e.warned = true;
        if (typeof onFull === 'function') onFull(key, settings);
    };

    const check = (req, res, next) => {
        const key = keyFn(req);
        const now = Date.now();
        const e = current(key, now);
        if (e && e.count >= settings.max) {
            warnOnce(e, key);
            const retrySec = Math.max(1, Math.ceil((e.firstAt + settings.windowMs - now) / 1000));
            res.set('Retry-After', String(retrySec));
            return res.status(429).json({ message });
        }
        next();
    };

    const record = (req) => {
        const key = keyFn(req);
        const now = Date.now();
        let e = current(key, now);
        if (!e) {
            if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value);
            e = { count: 0, firstAt: now, warned: false };
            entries.set(key, e);
        }
        e.count += 1;
        if (e.count >= settings.max) warnOnce(e, key);
    };

    const timer = setInterval(() => {
        const now = Date.now();
        for (const [k, e] of entries) if (now - e.firstAt >= settings.windowMs) entries.delete(k);
    }, 60 * 1000);
    timer.unref();

    limiters.push(entries);
    return { check, record, settings, name };
}

// Rasm yuklash: foydalanuvchi bo'yicha SUTKALIK kvota (faqat muvaffaqiyatli saqlangan fayllar).
// Env: UPLOAD_USER_DAILY_MAX (standart 20), UPLOAD_USER_DAILY_WINDOW_MS (standart 24 soat).
// Bitta sotuvchi umumiy kvotani to'ldirib, boshqalarni to'sib qo'ymasligi uchun umumiydan ancha kichik.
const UPLOAD_USER_DAILY_MAX = 20;
const uploadUserDailyQuota = createQuota({
    name: 'upload-user-daily', envPrefix: 'UPLOAD_USER_DAILY', max: UPLOAD_USER_DAILY_MAX, windowMs: 24 * 60 * 60 * 1000,
    keyFn: (req) => `u${req.user.id}`,
    message: "Bugungi rasm yuklash limitingiz tugadi. Ertaga qayta urinib ko'ring"
});

// Rasm yuklash: BARCHA foydalanuvchilar bo'yicha umumiy sutkalik kvota (disk to'lib ketmasin), faqat muvaffaqiyatli fayllar.
// Env: UPLOAD_GLOBAL_DAILY_MAX (standart 500), UPLOAD_GLOBAL_DAILY_WINDOW_MS (standart 24 soat).
// To'lganda oyna davomida bir marta console.error bilan ogohlantiradi.
const UPLOAD_GLOBAL_DAILY_MAX = 500;
const uploadGlobalQuota = createQuota({
    name: 'upload-global', envPrefix: 'UPLOAD_GLOBAL_DAILY', max: UPLOAD_GLOBAL_DAILY_MAX, windowMs: 24 * 60 * 60 * 1000,
    keyFn: () => 'global',
    message: "Bugungi rasm yuklash limiti tugadi. Ertaga qayta urinib ko'ring",
    onFull: (key, s) => console.error(
        `OGOHLANTIRISH: umumiy sutkalik rasm yuklash limiti to'ldi (${s.max} ta). Yangi yuklashlar oyna tugaguncha 429 oladi. ` +
        "Bu odatiy foydalanish yoki suiiste'mol belgisi bo'lishi mumkin: UPLOAD_GLOBAL_DAILY_MAX va yuklangan rasmlarni tekshiring."
    )
});

// Muvaffaqiyatli saqlangan faylni ikkala kvotaga yozadi (uploadController fayl yozilgandan KEYIN chaqiradi)
function recordUpload(req) {
    uploadUserDailyQuota.record(req);
    uploadGlobalQuota.record(req);
}

module.exports = { createRateLimit, resetAllRateLimits, registerLimit, passwordLimit, tempPasswordLimit, uploadLimit, uploadUserDailyQuota, uploadGlobalQuota, recordUpload, createQuota, forgotIpLimit, forgotEmailLimit };
