const router = require('express').Router();
router.param('id', require('../middleware/validateId'));
const { createOrder, getMyOrders, getAllOrders, updateStatus, cancelOrder, getSellerOrders, getOrderById } = require('../controllers/orderController');
const { requireAuth, requireAdmin, requireSellerOrAdmin } = require('../middleware/auth');

router.use(requireAuth);

router.post('/', createOrder);
router.get('/my', getMyOrders);
router.get('/seller', requireSellerOrAdmin, getSellerOrders);
router.get('/:id', getOrderById);
router.put('/:id/cancel', cancelOrder);
router.get('/', requireAdmin, getAllOrders);
router.put('/:id/status', requireAdmin, updateStatus);

module.exports = router;
