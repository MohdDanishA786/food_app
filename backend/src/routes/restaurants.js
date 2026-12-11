const express = require('express');
const mongoose = require('mongoose');
const { Restaurant, MenuItem, Order, OrderItem } = require('../models');
const { HttpError } = require('../utils/errors');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const { search, cuisine } = req.query;
    const filter = {};
    if (cuisine && cuisine !== 'All') {
      filter.cuisineType = cuisine;
    }
    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { cuisineType: rx }, { neighborhood: rx }];
    }

    const [restaurants, dishStats, orderStats] = await Promise.all([
      Restaurant.find(filter).sort({ name: 1 }).lean(),
      MenuItem.aggregate([
        {
          $group: {
            _id: '$restaurantId',
            dishCount: { $sum: { $cond: ['$isAvailable', 1, 0] } },
            nonVegCount: { $sum: { $cond: ['$isVeg', 0, 1] } },
          },
        },
      ]),
      Order.aggregate([
        { $match: { currentStatus: 'Delivered' } },
        {
          $group: {
            _id: '$restaurantId',
            deliveredOrders: { $sum: 1 },
          },
        },
      ]),
    ]);

    const dishStatMap = new Map(dishStats.map((d) => [d._id.toString(), d]));
    const orderStatMap = new Map(orderStats.map((o) => [o._id.toString(), o.deliveredOrders]));

    res.json({
      restaurants: restaurants.map((r) => {
        const id = r._id.toString();
        const ds = dishStatMap.get(id) || { dishCount: 0, nonVegCount: 0 };
        return {
          id,
          name: r.name,
          cuisineType: r.cuisineType,
          neighborhood: r.neighborhood,
          address: r.address,
          deliveryFeePaise: r.deliveryFeePaise,
          isOpen: r.isOpen,
          availableDishCount: ds.dishCount,
          isPureVeg: ds.nonVegCount === 0,
          deliveredOrderCount: orderStatMap.get(id) || 0,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new HttpError(400, 'Invalid restaurant ID');
    }

    const restaurant = await Restaurant.findById(id).lean();
    if (!restaurant) {
      throw new HttpError(404, 'Restaurant not found');
    }

    const [menuItems, deliveredOrdersCount] = await Promise.all([
      MenuItem.find({ restaurantId: restaurant._id }).sort({ category: 1, name: 1 }).lean(),
      Order.countDocuments({ restaurantId: restaurant._id, currentStatus: 'Delivered' }),
    ]);

    const menuIds = menuItems.map((m) => m._id);
    const salesAgg = await OrderItem.aggregate([
      { $match: { menuItemId: { $in: menuIds } } },
      { $group: { _id: '$menuItemId', qtySold: { $sum: '$quantity' } } },
    ]);
    const qtyMap = new Map(salesAgg.map((s) => [s._id.toString(), s.qtySold]));

    // Mark top 2 ordered dishes (with qty > 0) as Bestseller
    const sortedQtys = [...qtyMap.values()].sort((a, b) => b - a);
    const bestsellerThreshold = sortedQtys.length >= 2 ? sortedQtys[1] : sortedQtys[0] || 1;

    res.json({
      restaurant: {
        id: restaurant._id.toString(),
        name: restaurant.name,
        cuisineType: restaurant.cuisineType,
        neighborhood: restaurant.neighborhood,
        address: restaurant.address,
        deliveryFeePaise: restaurant.deliveryFeePaise,
        isOpen: restaurant.isOpen,
        deliveredOrderCount: deliveredOrdersCount,
      },
      menuItems: menuItems.map((m) => {
        const itemId = m._id.toString();
        const qtySold = qtyMap.get(itemId) || 0;
        return {
          id: itemId,
          restaurantId: m.restaurantId.toString(),
          name: m.name,
          category: m.category,
          description: m.description,
          pricePaise: m.pricePaise,
          isVeg: m.isVeg,
          isAvailable: m.isAvailable,
          qtySold,
          isBestseller: qtySold > 0 && qtySold >= bestsellerThreshold,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
