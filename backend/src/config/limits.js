// Ro'yxat qaytaruvchi (sahifalanmagan) endpointlar uchun qattiq yuqori chegara:
// baza o'sib ketsa ham bitta so'rov butun jadvalni xotiraga yuklamasin. Javob formati (massiv) o'zgarmaydi.
const MAX_LIST_ROWS = 1000;

// Ro'yxat chegaraga yetgan bo'lsa (ehtimol kesilgan) javobga `X-Total-Truncated: 1` sarlavhasini qo'yadi.
// JSON formati o'zgarmaydi. Kirish: res, rows (massiv). Chiqish: kesilgan bo'lishi mumkinmi (true/false).
function markTruncated(res, rows) {
    if (Array.isArray(rows) && rows.length >= MAX_LIST_ROWS) {
        res.set('X-Total-Truncated', '1');
        return true;
    }
    return false;
}

module.exports = { MAX_LIST_ROWS, markTruncated };
