const router = require('express').Router();
const { parseUpload, uploadImage } = require('../controllers/uploadController');
const { requireAuth, requireSellerOrAdmin } = require('../middleware/auth');
const { uploadLimit } = require('../middleware/rateLimit');

// Tartib: avval autentifikatsiya va rol, keyin limit, oxirida fayl tahlili
router.post('/', requireAuth, requireSellerOrAdmin, uploadLimit.middleware, parseUpload, uploadImage);

module.exports = router;
