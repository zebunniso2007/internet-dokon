// Server qaysi manzilda tinglashi. Standart HAR DOIM 127.0.0.1 (faqat shu kompyuter/nginx orqali kirish).
// Development'da LAN (telefon) orqali sinash kerak bo'lsa: HOST=0.0.0.0 npm run dev
const DEFAULT_HOST = '127.0.0.1';

// Kirish: env (odatda process.env). Chiqish: tinglash manzili (string).
function resolveHost(env = process.env) {
    const h = typeof env.HOST === 'string' ? env.HOST.trim() : '';
    return h || DEFAULT_HOST;
}

// Barcha tarmoq interfeyslarida tinglash manzillari (IPv4 va IPv6 "hammasi")
const ALL_INTERFACES = new Set(['0.0.0.0', '::', '[::]', '0:0:0:0:0:0:0:0']);

// production'da HOST hamma interfeysda tinglasa (0.0.0.0 yoki ::), ogohlantirish matnini qaytaradi, aks holda null.
// Rad ETILMAYDI: nginx boshqa mashinada bo'lsa bu to'g'ri sozlama. Kirish: env (odatda process.env).
function hostWarning(env = process.env) {
    if (env.NODE_ENV !== 'production') return null;
    const host = resolveHost(env);
    if (!ALL_INTERFACES.has(host)) return null;
    return `OGOHLANTIRISH: production'da HOST=${host}: server barcha tarmoq interfeyslarida tinglaydi va to'g'ridan-to'g'ri (nginx/TLS'siz) ochiq bo'lishi mumkin. ` +
        "Nginx shu mashinada bo'lsa HOST ni bo'sh qoldiring (127.0.0.1), boshqa mashinada bo'lsa xavfsizlik devori (firewall) faqat nginx ga ruxsat berishini tekshiring.";
}

module.exports = { DEFAULT_HOST, ALL_INTERFACES, resolveHost, hostWarning };
