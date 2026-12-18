require('dotenv').config();
const app = require('./src/app');
const { initDB, closeDB } = require('./src/config/db');
const { resolveHost, hostWarning } = require('./src/config/host');

const PORT = process.env.PORT || 5000;
const MIN_JWT_SECRET_LENGTH = 32;
// Standart har doim 127.0.0.1 (production'da nginx/Caddy orqali). Development'da LAN kerak bo'lsa: HOST=0.0.0.0
const HOST = resolveHost();

// production'da HOST=0.0.0.0 (yoki ::) bo'lsa ogohlantiramiz (rad etmaymiz: nginx boshqa mashinada bo'lishi mumkin)
const hostWarn = hostWarning();
if (hostWarn) console.warn(hostWarn);

// Kalitning QIYMATI hech qachon chop etilmaydi, faqat ogohlantirish
if ((process.env.JWT_SECRET || '').length < MIN_JWT_SECRET_LENGTH) {
    console.warn(`OGOHLANTIRISH: JWT_SECRET ${MIN_JWT_SECRET_LENGTH} belgidan qisqa yoki o'rnatilmagan. Uzunroq tasodifiy kalit qo'ying.`);
}

// Production'da xavfsiz bo'lmagan sozlama bilan serverni ishga tushirmaymiz
if (process.env.NODE_ENV === 'production') {
    if ((process.env.JWT_SECRET || '').length < MIN_JWT_SECRET_LENGTH) {
        console.error(`XATO: production'da JWT_SECRET kamida ${MIN_JWT_SECRET_LENGTH} belgi bo'lishi shart.`);
        process.exit(1);
    }
    if (!(process.env.CORS_ORIGINS || '').split(',').some((o) => o.trim())) {
        console.error("XATO: production'da CORS_ORIGINS (frontend manzili) ko'rsatilishi shart.");
        process.exit(1);
    }
}

const SHUTDOWN_TIMEOUT_MS = 10000;
let shuttingDown = false;

// SIGTERM/SIGINT: yangi ulanishlarni to'xtatamiz, mavjud so'rovlar tugagach DB pool'ni yopamiz.
// 10 soniyada tugamasa majburan chiqiladi (kod 1: toza to'xtash emas).
function setupGracefulShutdown(server) {
    const shutdown = (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`${signal} qabul qilindi, server to'xtatilmoqda...`);
        const force = setTimeout(() => {
            console.error(`${SHUTDOWN_TIMEOUT_MS / 1000} soniyada to'xtay olmadi, majburan chiqilmoqda.`);
            process.exit(1);
        }, SHUTDOWN_TIMEOUT_MS);
        force.unref();
        server.close(async (err) => {
            try {
                if (err) console.error('server.close xatosi:', err.message);
                await closeDB();
                console.log('Server to\'xtadi.');
                process.exit(0);
            } catch (e) {
                console.error('Pool yopishda xatolik:', e.message);
                process.exit(1);
            }
        });
        // Bo'sh turgan keep-alive ulanishlar server.close ni ushlab qolmasin
        if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

async function start() {
    try {
        await initDB();
        const server = app.listen(PORT, HOST, () => {
            console.log(`Server ${HOST}:${server.address().port} manzilida ishga tushdi`);
        });
        setupGracefulShutdown(server);
    } catch (err) {
        console.error('Serverni ishga tushirishda xatolik:', err);
        process.exit(1);
    }
}

start();
