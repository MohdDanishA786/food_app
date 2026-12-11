const express = require('express');
const { User } = require('../models');
const { authenticate, requireRole } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');
const { listPartnerOrders, advanceOrderByPartner } = require('../services/orderService');

const router = express.Router();

router.use(authenticate, requireRole('delivery_partner'));

router.get('/orders', async (req, res, next) => {
  try {
    const orders = await listPartnerOrders(req.user.id);
    res.json({
      isAvailable: req.user.partnerProfile.isAvailable,
      vehicleInfo: req.user.partnerProfile.vehicleInfo,
      orders,
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/availability', async (req, res, next) => {
  try {
    const { isAvailable } = req.body || {};
    if (typeof isAvailable !== 'boolean') {
      throw new HttpError(400, 'isAvailable must be a boolean');
    }

    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $set: { 'partnerProfile.isAvailable': isAvailable } },
      { new: true }
    ).lean();

    res.json({
      isAvailable: updated.partnerProfile?.isAvailable !== false,
      vehicleInfo: updated.partnerProfile?.vehicleInfo || 'Two-Wheeler',
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/orders/:id/status', async (req, res, next) => {
  try {
    const { targetStatus } = req.body || {};
    const order = await advanceOrderByPartner({
      orderId: req.params.id,
      partnerUser: req.user,
      targetStatus,
    });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
