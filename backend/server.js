require('dotenv').config();
const app = require('./src/app');
const { initDB } = require('./src/config/db');

const PORT = process.env.PORT || 5000;
const MIN_JWT_SECRET_LENGTH = 32;

// Kalitning QIYMATI hech qachon chop etilmaydi, faqat ogohlantirish
if ((process.env.JWT_SECRET || '').length < MIN_JWT_SECRET_LENGTH) {
    console.warn(`OGOHLANTIRISH: JWT_SECRET ${MIN_JWT_SECRET_LENGTH} belgidan qisqa yoki o'rnatilmagan. Uzunroq tasodifiy kalit qo'ying.`);
}

async function start() {
    try {
        await initDB();
        app.listen(PORT, () => {
            console.log(`Server ${PORT}-portda ishga tushdi: http://localhost:${PORT}`);
        });
    } catch (err) {
        console.error('Serverni ishga tushirishda xatolik:', err);
        process.exit(1);
    }
}

start();
