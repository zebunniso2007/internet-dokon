require('dotenv').config();
const app = require('./src/app');
const { initDB } = require('./src/config/db');

const PORT = process.env.PORT || 5000;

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
