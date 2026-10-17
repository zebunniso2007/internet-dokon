const router = require('express').Router();
const { createOrder, getMyOrders, getAllOrders, updateStatus, cancelOrder } = require('../controllers/orderController');
const { requireAuth, requireAdmin } = require('../middleware/auth');

router.use(requireAuth);

router.post('/', createOrder);
router.get('/my', getMyOrders);
router.put('/:id/cancel', cancelOrder);
router.get('/', requireAdmin, getAllOrders);
router.put('/:id/status', requireAdmin, updateStatus);

module.exports = router;
