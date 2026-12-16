const router = require('express').Router();
const { pingDB } = require('../config/db');

const PING_TIMEOUT_MS = 2000;
const CACHE_MS = 1000;

// Bir vaqtda ko'pi bilan BITTA `SELECT 1` ketadi va natija 1 soniya eslab qolinadi:
// health'ni tez-tez chaqirib bazani sekinlashtirib bo'lmaydi.
let inflight = null;
let cached = { at: 0, ok: false };

function checkDb() {
    if (Date.now() - cached.at < CACHE_MS) return Promise.resolve(cached.ok);
    if (!inflight) {
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('timeout')), PING_TIMEOUT_MS);
        });
        inflight = Promise.race([pingDB(PING_TIMEOUT_MS), timeout])
            .then(() => true, () => false)
            .then((ok) => {
                clearTimeout(timer);
                cached = { at: Date.now(), ok };
                inflight = null;
                return ok;
            });
    }
    return inflight;
}

// GET /api/health -> 200 {status:'ok', db:'ok'} yoki 503 {status:'error'} (tafsilotsiz, sirsiz)
router.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (await checkDb()) return res.json({ status: 'ok', db: 'ok' });
    res.status(503).json({ status: 'error' });
});

// Testlar uchun: eslab qolingan natijani tozalash
router.resetCache = () => { cached = { at: 0, ok: false }; };

module.exports = router;
