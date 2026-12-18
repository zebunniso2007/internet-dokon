const router = require('express').Router();
const { parseUpload, uploadImage } = require('../controllers/uploadController');
const { requireAuth, requireSellerOrAdmin } = require('../middleware/auth');
const { uploadLimit, uploadGlobalLimit } = require('../middleware/rateLimit');

// Tartib: avval autentifikatsiya va rol, keyin limitlar (foydalanuvchi, so'ng umumiy sutkalik), oxirida fayl tahlili
router.post('/', requireAuth, requireSellerOrAdmin, uploadLimit.middleware, uploadGlobalLimit.middleware, parseUpload, uploadImage);

module.exports = router;
