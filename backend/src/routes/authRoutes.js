const router = require('express').Router();
const {
    register, login, me, updateProfile, changePassword, becomeSeller,
    listSellerRequests, approveSeller, rejectSeller
} = require('../controllers/authController');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { loginRateLimit } = require('../middleware/loginRateLimit');
const { registerLimit, passwordLimit, tempPasswordLimit } = require('../middleware/rateLimit');

router.post('/register', registerLimit.middleware, register);
router.post('/login', loginRateLimit, login);
router.get('/me', requireAuth, me);
router.put('/profile', requireAuth, updateProfile);
router.put('/password', requireAuth, passwordLimit.middleware, changePassword);
router.put('/become-seller', requireAuth, becomeSeller);

// Sotuvchi arizalarini faqat admin ko'radi va hal qiladi
router.get('/seller-requests', requireAuth, requireAdmin, listSellerRequests);
router.put('/seller-requests/:id/approve', requireAuth, requireAdmin, approveSeller);
router.put('/seller-requests/:id/reject', requireAuth, requireAdmin, rejectSeller);

// Sotuvchilarni boshqarish (admin)
const { listSellers, revokeSeller, reconsiderSeller, issueTempPassword, searchUsers } = require('../controllers/adminController');
router.get('/sellers', requireAuth, requireAdmin, listSellers);
router.get('/users', requireAuth, requireAdmin, searchUsers);
router.put('/sellers/:id/revoke', requireAuth, requireAdmin, revokeSeller);
router.put('/sellers/:id/reconsider', requireAuth, requireAdmin, reconsiderSeller);

// Parol tiklash (email yo'q): admin vaqtinchalik parol beradi, foydalanuvchi keyin almashtiradi
router.post('/users/:id/temp-password', requireAuth, requireAdmin, tempPasswordLimit.middleware, issueTempPassword);

module.exports = router;
