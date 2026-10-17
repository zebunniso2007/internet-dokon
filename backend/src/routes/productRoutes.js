const router = require('express').Router();
const { getAll, getMine, getById, create, update, remove } = require('../controllers/productController');
const { requireAuth, requireSellerOrAdmin } = require('../middleware/auth');

router.get('/', getAll);
router.get('/mine', requireAuth, requireSellerOrAdmin, getMine);
router.get('/:id', getById);
router.post('/', requireAuth, requireSellerOrAdmin, create);
router.put('/:id', requireAuth, requireSellerOrAdmin, update);
router.delete('/:id', requireAuth, requireSellerOrAdmin, remove);

module.exports = router;