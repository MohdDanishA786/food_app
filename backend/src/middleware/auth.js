const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { requireJwtSecret } = require('../config/env');
const { User, Restaurant, StaffMembership } = require('../models');
const { HttpError } = require('../utils/errors');

async function buildUserAuthContext(userDoc) {
  const memberships = await StaffMembership.find({
    userId: userDoc._id,
    isActive: { $ne: false },
  }).lean();

  const restIds = memberships.map((m) => m.restaurantId);
  const restDocs =
    restIds.length > 0 ? await Restaurant.find({ _id: { $in: restIds } }).lean() : [];
  const restMap = new Map(restDocs.map((r) => [r._id.toString(), r]));

  const restaurants = memberships
    .map((m) => {
      const rest = restMap.get(m.restaurantId.toString());
      if (!rest) return null;
      return {
        id: rest._id.toString(),
        name: rest.name,
        neighborhood: rest.neighborhood,
        cuisineType: rest.cuisineType,
        isOpen: rest.isOpen,
        staffRole: m.staffRole,
        membershipId: m._id.toString(),
      };
    })
    .filter(Boolean);

  const rawRoles =
    Array.isArray(userDoc.roles) && userDoc.roles.length > 0 ? userDoc.roles : [userDoc.role];
  const uniqueRoles = [...new Set(rawRoles)].filter((role) => {
    if (role === 'restaurant_staff') {
      return restaurants.length > 0;
    }
    return true;
  });

  const savedAddresses = Array.isArray(userDoc.savedAddresses)
    ? userDoc.savedAddresses
    : userDoc.defaultAddress
    ? [userDoc.defaultAddress]
    : [];

  return {
    id: userDoc._id.toString(),
    fullName: userDoc.fullName,
    email: userDoc.email,
    phone: userDoc.phone,
    role: uniqueRoles[0] || userDoc.role,
    roles: uniqueRoles,
    defaultAddress: userDoc.defaultAddress || savedAddresses[0] || null,
    savedAddresses,
    isSuspended: Boolean(userDoc.isSuspended),
    partnerProfile: {
      isAvailable: userDoc.partnerProfile?.isAvailable !== false,
      vehicleInfo: userDoc.partnerProfile?.vehicleInfo || 'Two-Wheeler',
    },
    restaurantId: restaurants[0]?.id || null,
    restaurantIds: restaurants.map((r) => r.id),
    restaurant: restaurants[0] || null,
    restaurants,
  };
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      throw new HttpError(401, 'Authentication required');
    }

    const payload = jwt.verify(token, requireJwtSecret());
    const user = await User.findById(payload.sub).lean();
    if (!user) {
      throw new HttpError(401, 'Invalid session user');
    }

    if (user.isSuspended) {
      throw new HttpError(
        403,
        'Your account has been suspended by a platform administrator. Access denied.'
      );
    }

    req.user = await buildUserAuthContext(user);
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(new HttpError(401, 'Invalid or expired token'));
    }
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new HttpError(401, 'Authentication required'));
    }
    const userRoles = Array.isArray(req.user.roles) ? req.user.roles : [req.user.role];
    const hasAccess = allowedRoles.some((role) => userRoles.includes(role));
    if (!hasAccess) {
      return next(
        new HttpError(403, `Forbidden: requires one of [${allowedRoles.join(', ')}]`)
      );
    }
    return next();
  };
}

function resolveScopedRestaurantId(reqUser, requestedRestaurantId) {
  if (!reqUser.restaurantIds || reqUser.restaurantIds.length === 0) {
    throw new HttpError(403, 'You do not have an active restaurant membership');
  }
  if (!requestedRestaurantId) {
    return reqUser.restaurantIds[0];
  }
  if (!mongoose.Types.ObjectId.isValid(requestedRestaurantId)) {
    throw new HttpError(400, 'Invalid restaurantId');
  }
  if (!reqUser.restaurantIds.includes(String(requestedRestaurantId))) {
    throw new HttpError(403, 'Forbidden: you do not manage this restaurant');
  }
  return String(requestedRestaurantId);
}

module.exports = {
  buildUserAuthContext,
  authenticate,
  requireRole,
  resolveScopedRestaurantId,
};
