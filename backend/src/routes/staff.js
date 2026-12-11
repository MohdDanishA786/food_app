const express = require('express');
const mongoose = require('mongoose');
const { User, Restaurant, MenuItem, Order, DeliveryAssignment } = require('../models');
const {
  authenticate,
  requireRole,
  resolveScopedRestaurantId,
} = require('../middleware/auth');
const { ACTIVE_STATUSES } = require('../utils/constants');
const { HttpError } = require('../utils/errors');
const {
  listRestaurantOrders,
  advanceOrderByStaff,
  assignPartnerByStaff,
} = require('../services/orderService');

const router = express.Router();

router.use(authenticate, requireRole('restaurant_staff'));

router.get('/orders', async (req, res, next) => {
  try {
    const requestedRestaurantId = req.query.restaurantId;
    const { scopedRestaurantId, dailyMetrics, orders } = await listRestaurantOrders(
      req.user,
      requestedRestaurantId
    );
    const restaurant = await Restaurant.findById(scopedRestaurantId).lean();

    res.json({
      restaurant: restaurant
        ? {
            id: restaurant._id.toString(),
            name: restaurant.name,
            neighborhood: restaurant.neighborhood,
            isOpen: restaurant.isOpen,
          }
        : null,
      restaurants: req.user.restaurants,
      dailyMetrics,
      orders,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/partners', async (req, res, next) => {
  try {
    const partners = await User.find({
      isSuspended: { $ne: true },
      $or: [{ roles: 'delivery_partner' }, { role: 'delivery_partner' }],
    })
      .select('fullName phone email partnerProfile')
      .sort({ fullName: 1 })
      .lean();

    const activeOrders = await Order.find({ currentStatus: { $in: ACTIVE_STATUSES } })
      .select('_id orderCode currentStatus')
      .lean();
    const activeOrderIds = activeOrders.map((o) => o._id);
    const activeAssignments =
      activeOrderIds.length > 0
        ? await DeliveryAssignment.find({ orderId: { $in: activeOrderIds } }).lean()
        : [];

    const activeOrderMap = new Map(activeOrders.map((o) => [o._id.toString(), o]));
    const busyPartnerMap = new Map();
    for (const a of activeAssignments) {
      busyPartnerMap.set(a.partnerId.toString(), activeOrderMap.get(a.orderId.toString()));
    }

    res.json({
      partners: partners.map((p) => {
        const id = p._id.toString();
        const activeOrder = busyPartnerMap.get(id) || null;
        return {
          id,
          fullName: p.fullName,
          phone: p.phone,
          email: p.email,
          isAvailable: p.partnerProfile?.isAvailable !== false,
          vehicleInfo: p.partnerProfile?.vehicleInfo || 'Two-Wheeler',
          activeOrderCode: activeOrder ? activeOrder.orderCode : null,
          hasActiveDelivery: Boolean(activeOrder),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/orders/:id/status', async (req, res, next) => {
  try {
    const { targetStatus } = req.body || {};
    const order = await advanceOrderByStaff({
      orderId: req.params.id,
      staffUser: req.user,
      targetStatus,
    });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:id/assign', async (req, res, next) => {
  try {
    const { partnerId } = req.body || {};
    const order = await assignPartnerByStaff({
      orderId: req.params.id,
      staffUser: req.user,
      partnerId,
    });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

// Scoped Menu Management for authorized restaurant staff
router.get('/menu', async (req, res, next) => {
  try {
    const restaurantId = resolveScopedRestaurantId(req.user, req.query.restaurantId);
    const items = await MenuItem.find({ restaurantId }).sort({ category: 1, name: 1 }).lean();
    res.json({
      restaurantId,
      menuItems: items.map((m) => ({
        id: m._id.toString(),
        restaurantId: m.restaurantId.toString(),
        name: m.name,
        category: m.category,
        description: m.description,
        pricePaise: m.pricePaise,
        isVeg: m.isVeg,
        isAvailable: m.isAvailable,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/menu', async (req, res, next) => {
  try {
    const { restaurantId: requestedRestId, name, category, description, pricePaise, isVeg, isAvailable } =
      req.body || {};
    const restaurantId = resolveScopedRestaurantId(req.user, requestedRestId);

    const parsedPrice = Number(pricePaise);
    if (!name || !String(name).trim() || !category || !String(category).trim()) {
      throw new HttpError(400, 'Dish name and category are required');
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 100) {
      throw new HttpError(400, 'pricePaise must be a positive integer (at least 100 paise / ₹1)');
    }

    const created = await MenuItem.create({
      restaurantId,
      name: String(name).trim(),
      category: String(category).trim(),
      description: description ? String(description).trim() : '',
      pricePaise: parsedPrice,
      isVeg: isVeg !== false,
      isAvailable: isAvailable !== false,
    });

    res.status(201).json({
      menuItem: {
        id: created._id.toString(),
        restaurantId: created.restaurantId.toString(),
        name: created.name,
        category: created.category,
        description: created.description,
        pricePaise: created.pricePaise,
        isVeg: created.isVeg,
        isAvailable: created.isAvailable,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/menu/:itemId', async (req, res, next) => {
  try {
    const { itemId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(itemId)) {
      throw new HttpError(400, 'Invalid menu item ID');
    }

    const existing = await MenuItem.findById(itemId).lean();
    if (!existing) {
      throw new HttpError(404, 'Menu item not found');
    }
    if (!req.user.restaurantIds.includes(existing.restaurantId.toString())) {
      throw new HttpError(403, 'Forbidden: you cannot modify menu items for another restaurant');
    }

    const updates = {};
    const body = req.body || {};
    if (typeof body.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim();
    }
    if (typeof body.category === 'string' && body.category.trim()) {
      updates.category = body.category.trim();
    }
    if (typeof body.description === 'string') {
      updates.description = body.description.trim();
    }
    if (body.pricePaise !== undefined) {
      const parsedPrice = Number(body.pricePaise);
      if (!Number.isInteger(parsedPrice) || parsedPrice < 100) {
        throw new HttpError(400, 'pricePaise must be an integer >= 100');
      }
      updates.pricePaise = parsedPrice;
    }
    if (typeof body.isVeg === 'boolean') {
      updates.isVeg = body.isVeg;
    }
    if (typeof body.isAvailable === 'boolean') {
      updates.isAvailable = body.isAvailable;
    }

    const updated = await MenuItem.findByIdAndUpdate(
      itemId,
      { $set: updates },
      { new: true }
    ).lean();

    res.json({
      menuItem: {
        id: updated._id.toString(),
        restaurantId: updated.restaurantId.toString(),
        name: updated.name,
        category: updated.category,
        description: updated.description,
        pricePaise: updated.pricePaise,
        isVeg: updated.isVeg,
        isAvailable: updated.isAvailable,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
