const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  placeOrder,
  listCustomerOrders,
  getOrderForUser,
} = require('../services/orderService');

const router = express.Router();

router.use(authenticate);

router.post('/', requireRole('customer'), async (req, res, next) => {
  try {
    const { restaurantId, deliveryAddress, items } = req.body || {};
    const order = await placeOrder({
      customerId: req.user.id,
      restaurantId,
      deliveryAddress,
      items,
    });
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

router.get('/my', requireRole('customer'), async (req, res, next) => {
  try {
    const orders = await listCustomerOrders(req.user.id);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const order = await getOrderForUser({
      orderId: req.params.id,
      user: req.user,
    });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
