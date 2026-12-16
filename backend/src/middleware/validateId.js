// :id parametri faqat musbat butun son bo'lishi shart (masalan "3abc" 500 emas, 404 qaytaradi)
function validateId(req, res, next, value) {
    if (!/^\d{1,10}$/.test(String(value))) {
        return res.status(404).json({ message: 'Topilmadi' });
    }
    next();
}

module.exports = validateId;
