// MySQL bilan ulanish (connection pool)
const mysql = require('mysql2/promise');

let pool;

async function initDB() {
    pool = mysql.createPool({
        host: process.env.DB_HOST,
        port: process.env.DB_PORT || 3306,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        waitForConnections: true,
        connectionLimit: 10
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

module.exports = { initDB, execute };
