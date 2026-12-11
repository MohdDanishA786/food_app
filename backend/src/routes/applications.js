const express = require('express');
const mongoose = require('mongoose');
const { RoleApplication, Restaurant } = require('../models');
const { authenticate } = require('../middleware/auth');
const { HttpError } = require('../utils/errors');

const router = express.Router();

router.use(authenticate);

router.get('/my', async (req, res, next) => {
  try {
    const apps = await RoleApplication.find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .lean();
    const restIds = apps.map((a) => a.restaurantId).filter(Boolean);
    const rests = restIds.length > 0 ? await Restaurant.find({ _id: { $in: restIds } }).lean() : [];
    const restMap = new Map(rests.map((r) => [r._id.toString(), r]));

    res.json({
      applications: apps.map((a) => ({
        id: a._id.toString(),
        requestedRole: a.requestedRole,
        status: a.status,
        restaurantId: a.restaurantId ? a.restaurantId.toString() : null,
        restaurantName: a.restaurantId
          ? restMap.get(a.restaurantId.toString())?.name || null
          : a.proposedRestaurant?.name || null,
        proposedRestaurant: a.proposedRestaurant || null,
        vehicleInfo: a.vehicleInfo,
        note: a.note,
        reviewNote: a.reviewNote,
        reviewedAt: a.reviewedAt,
        createdAt: a.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { requestedRole, restaurantId, proposedRestaurant, vehicleInfo, note } = req.body || {};
    if (!['restaurant_staff', 'delivery_partner'].includes(requestedRole)) {
      throw new HttpError(
        400,
        'requestedRole must be either "restaurant_staff" or "delivery_partner"'
      );
    }

    const existingPending = await RoleApplication.findOne({
      userId: req.user.id,
      requestedRole,
      status: 'pending',
    }).lean();

    if (existingPending) {
      throw new HttpError(
        409,
        `You already have a pending application for "${requestedRole}"`
      );
    }

    let validRestaurantId = null;
    let cleanProposed = undefined;

    if (requestedRole === 'restaurant_staff') {
      if (restaurantId) {
        if (!mongoose.Types.ObjectId.isValid(restaurantId)) {
          throw new HttpError(400, 'Invalid restaurantId');
        }
        const rest = await Restaurant.findById(restaurantId).lean();
        if (!rest) {
          throw new HttpError(404, 'Selected restaurant does not exist');
        }
        validRestaurantId = rest._id;
      } else if (proposedRestaurant && proposedRestaurant.name) {
        if (
          !proposedRestaurant.cuisineType ||
          !proposedRestaurant.neighborhood ||
          !proposedRestaurant.address
        ) {
          throw new HttpError(
            400,
            'Proposed restaurant requires name, cuisineType, neighborhood, and address'
          );
        }
        cleanProposed = {
          name: String(proposedRestaurant.name).trim(),
          cuisineType: String(proposedRestaurant.cuisineType).trim(),
          neighborhood: String(proposedRestaurant.neighborhood).trim(),
          address: String(proposedRestaurant.address).trim(),
          deliveryFeePaise: Number.isInteger(Number(proposedRestaurant.deliveryFeePaise))
            ? Math.max(0, Number(proposedRestaurant.deliveryFeePaise))
            : 3000,
        };
      } else {
        throw new HttpError(
          400,
          'Select an existing restaurant or provide new restaurant details'
        );
      }
    }

    const created = await RoleApplication.create({
      userId: req.user.id,
      requestedRole,
      status: 'pending',
      restaurantId: validRestaurantId,
      proposedRestaurant: cleanProposed,
      vehicleInfo: vehicleInfo ? String(vehicleInfo).trim() : '',
      note: note ? String(note).trim() : '',
    });

    res.status(201).json({
      application: {
        id: created._id.toString(),
        requestedRole: created.requestedRole,
        status: created.status,
        restaurantId: created.restaurantId ? created.restaurantId.toString() : null,
        proposedRestaurant: created.proposedRestaurant || null,
        vehicleInfo: created.vehicleInfo,
        note: created.note,
        createdAt: created.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
