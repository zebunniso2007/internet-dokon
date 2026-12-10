require('dotenv').config();
const app = require('./src/app');
const { initDB } = require('./src/config/db');

const PORT = process.env.PORT || 5000;
const MIN_JWT_SECRET_LENGTH = 32;
// Production'da faqat shu server ichidan (nginx/Caddy orqali) ulanish mumkin; development'da hamma interfeysda
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0');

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
    if (!(process.env.CORS_ORIGINS || '').trim()) {
        console.error("XATO: production'da CORS_ORIGINS (frontend manzili) ko'rsatilishi shart.");
        process.exit(1);
    }
}

async function start() {
    try {
        await initDB();
        app.listen(PORT, HOST, () => {
            console.log(`Server ${HOST}:${PORT} manzilida ishga tushdi`);
        });
    } catch (err) {
        console.error('Serverni ishga tushirishda xatolik:', err);
        process.exit(1);
    }
}

start();
