// Server qaysi manzilda tinglashi. Standart HAR DOIM 127.0.0.1 (faqat shu kompyuter/nginx orqali kirish).
// Development'da LAN (telefon) orqali sinash kerak bo'lsa: HOST=0.0.0.0 npm run dev
const DEFAULT_HOST = '127.0.0.1';

// Kirish: env (odatda process.env). Chiqish: tinglash manzili (string).
function resolveHost(env = process.env) {
    const h = typeof env.HOST === 'string' ? env.HOST.trim() : '';
    return h || DEFAULT_HOST;
}

module.exports = { DEFAULT_HOST, resolveHost };
