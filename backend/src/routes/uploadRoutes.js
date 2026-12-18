const router = require('express').Router();
const { parseUpload, uploadImage } = require('../controllers/uploadController');
const { requireAuth, requireSellerOrAdmin } = require('../middleware/auth');
const { uploadLimit, uploadUserDailyQuota, uploadGlobalQuota } = require('../middleware/rateLimit');

// Tartib: avval autentifikatsiya va rol, keyin limitlar, oxirida fayl tahlili.
// Soatlik limit urinishlarni sanaydi; sutkalik kvotalar (foydalanuvchi va umumiy) faqat TEKSHIRADI,
// hisobni uploadImage fayl muvaffaqiyatli saqlangandan keyin oshiradi.
router.post('/', requireAuth, requireSellerOrAdmin, uploadLimit.middleware, uploadUserDailyQuota.check, uploadGlobalQuota.check, parseUpload, uploadImage);

module.exports = router;
