const router = require('express').Router();
const { getCart, addItem, removeItem } = require('../controllers/cartController');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

router.get('/', getCart);
router.post('/', addItem);
router.delete('/:id', removeItem);

module.exports = router;
