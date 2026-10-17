const router = require('express').Router();
const { register, login, becomeSeller } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

router.post('/register', register);
router.post('/login', login);
router.put('/become-seller', requireAuth, becomeSeller);

module.exports = router;