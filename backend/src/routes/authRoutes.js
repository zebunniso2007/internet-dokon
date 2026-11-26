const router = require('express').Router();
const {
    register, login, me, updateProfile, changePassword, becomeSeller,
    listSellerRequests, approveSeller, rejectSeller
} = require('../controllers/authController');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { loginRateLimit } = require('../middleware/loginRateLimit');

router.post('/register', register);
router.post('/login', loginRateLimit, login);
router.get('/me', requireAuth, me);
router.put('/profile', requireAuth, updateProfile);
router.put('/password', requireAuth, changePassword);
router.put('/become-seller', requireAuth, becomeSeller);

// Sotuvchi arizalarini faqat admin ko'radi va hal qiladi
router.get('/seller-requests', requireAuth, requireAdmin, listSellerRequests);
router.put('/seller-requests/:id/approve', requireAuth, requireAdmin, approveSeller);
router.put('/seller-requests/:id/reject', requireAuth, requireAdmin, rejectSeller);

module.exports = router;
