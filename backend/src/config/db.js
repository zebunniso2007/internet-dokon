// MySQL bilan ulanish (connection pool)
const mysql = require('mysql2/promise');

let pool;

// MySQL connection pool'ini yaratadi va bir marta ulanib tekshiradi.
// Kirish: yo'q (DB_* muhit o'zgaruvchilari). Chiqish: yo'q; ulanish xato bo'lsa throw qiladi.
async function initDB() {
    pool = mysql.createPool({
        host: process.env.DB_HOST,
        port: process.env.DB_PORT || 3306,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 100,      // navbat to'lsa so'rov xato bilan rad etiladi (cheksiz osilib qolmaydi)
        connectTimeout: 10000
    });
    // ulanishni sinab ko'ramiz
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
    console.log('MySQL pool yaratildi.');
}

// sql: "SELECT * FROM products WHERE id = ?", params: [id]
async function execute(sql, params = []) {
    const [rows] = await pool.execute(sql, params);
    return rows;
}

// Tranzaksiya: bitta connection olib, fn(conn) ni ichida bajaradi.
// Hammasi muvaffaqiyatli bo'lsa commit, xato bo'lsa rollback; connection har doim qaytariladi.
// MySQL deadlock (1213) topsa tranzaksiya to'liq qaytadan bajariladi (fn butunlay tranzaksiya ichida
// ishlashi, tashqi holatni o'zgartirmasligi shart).
// Ishlatish: await withTransaction(async (conn) => { await conn.execute(sql, params); ... })
const MAX_DEADLOCK_RETRIES = 2;

// Bitta connection'da tranzaksiya ochadi, fn(conn) ni bajaradi va commit yoki rollback qiladi.
// Kirish: fn(conn) funksiyasi. Chiqish: fn qaytargan natija; xatoda rollback qilib xatoni qayta tashlaydi.
async function runTransaction(fn) {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const result = await fn(conn);
        await conn.commit();
        return result;
    } catch (err) {
        try {
            await conn.rollback();
        } catch (rollbackErr) {
            console.error('Rollback xatosi:', rollbackErr);
        }
        throw err;
    } finally {
        conn.release();
    }
}

// runTransaction ni MySQL deadlock (1213) bo'lganda MAX_DEADLOCK_RETRIES marta qayta urinadi.
// Kirish: fn(conn) funksiyasi. Chiqish: tranzaksiya natijasi; boshqa xato yoki urinishlar tugasa throw.
async function withTransaction(fn) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await runTransaction(fn);
        } catch (err) {
            const deadlock = err && (err.errno === 1213 || err.code === 'ER_LOCK_DEADLOCK');
            if (!deadlock || attempt >= MAX_DEADLOCK_RETRIES) throw err;
        }
    }
}

// Salomatlik tekshiruvi uchun: ulanish bor-yo'qligini sinaydi (xato bo'lsa throw qiladi)
async function pingDB(timeoutMs = 2000) {
    await pool.query({ sql: 'SELECT 1', timeout: timeoutMs });
}

// Pool'ni to'xtatadi (graceful shutdown). Qayta chaqirilsa zarar yo'q.
async function closeDB() {
    if (!pool) return;
    const p = pool;
    pool = undefined;
    await p.end();
}

module.exports = { initDB, execute, withTransaction, pingDB, closeDB };
