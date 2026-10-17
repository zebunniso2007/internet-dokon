const jwt = require('jsonwebtoken');

function requireAuth(req, res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Token topilmadi, avval login qiling' });
    }
    const token = header.split(' ')[1];
    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ message: 'Token yaroqsiz yoki muddati tugagan' });
    }
}

function requireAdmin(req, res, next) {
    if (req.user?.role !== 'admin') {
        return res.status(403).json({ message: 'Faqat admin uchun ruxsat berilgan' });
    }
    next();
}

function requireSellerOrAdmin(req, res, next) {
    if (req.user?.role !== 'seller' && req.user?.role !== 'admin') {
        return res.status(403).json({ message: 'Faqat sotuvchi yoki admin uchun ruxsat berilgan' });
    }
    next();
}

module.exports = { requireAuth, requireAdmin, requireSellerOrAdmin };