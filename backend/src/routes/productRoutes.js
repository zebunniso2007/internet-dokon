const router = require('express').Router();
router.param('id', require('../middleware/validateId'));
const { getAll, getMine, getById, create, update, remove } = require('../controllers/productController');
const { requireAuth, requireSellerOrAdmin } = require('../middleware/auth');

router.get('/', getAll);
router.get('/mine', requireAuth, requireSellerOrAdmin, getMine);
// Admin uchun ro'yxat (/:id dan OLDIN bo'lishi shart)
const { listProductsAdmin } = require('../controllers/adminController');
const { requireAdmin } = require('../middleware/auth');
router.get('/admin/list', requireAuth, requireAdmin, listProductsAdmin);
router.get('/:id', getById);
router.post('/', requireAuth, requireSellerOrAdmin, create);
router.put('/:id', requireAuth, requireSellerOrAdmin, update);
router.delete('/:id', requireAuth, requireSellerOrAdmin, remove);

module.exports = router;