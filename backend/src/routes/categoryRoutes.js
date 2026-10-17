const router = require('express').Router();
const { getAll, create } = require('../controllers/categoryController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

router.get('/', getAll);
router.post('/', requireAuth, requireAdmin, create);

module.exports = router;
