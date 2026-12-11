const express = require('express');
const mongoose = require('mongoose');
const {
  User,
  Restaurant,
  StaffMembership,
  Order,
  RoleApplication,
  AuditLog,
} = require('../models');
const { authenticate, requireRole } = require('../middleware/auth');
const { ACTIVE_STATUSES } = require('../utils/constants');
const { HttpError } = require('../utils/errors');
const {
  hydrateOrders,
  getOrderForUser,
  reassignPartnerByAdmin,
} = require('../services/orderService');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/overview', async (req, res, next) => {
  try {
    const [
      totalOrders,
      activeOrders,
      deliveredOrders,
      activeRestaurantsCount,
      partners,
      pendingApplicationsCount,
      recentOrdersRaw,
      auditLogsRaw,
    ] = await Promise.all([
      Order.countDocuments({}),
      Order.countDocuments({ currentStatus: { $in: ACTIVE_STATUSES } }),
      Order.find({ currentStatus: 'Delivered' }).select('foodSubtotalPaise placedAt deliveredAt').lean(),
      Restaurant.countDocuments({ isOpen: true }),
      User.find({
        isSuspended: { $ne: true },
        $or: [{ roles: 'delivery_partner' }, { role: 'delivery_partner' }],
      })
        .select('fullName phone email partnerProfile')
        .lean(),
      RoleApplication.countDocuments({ status: 'pending' }),
      Order.find({}).sort({ placedAt: -1 }).limit(30).lean(),
      AuditLog.find({}).sort({ occurredAt: -1 }).limit(30).lean(),
    ]);

    const deliveredFoodSalesPaise = deliveredOrders.reduce(
      (sum, o) => sum + o.foodSubtotalPaise,
      0
    );

    const actorIds = [
      ...new Set(
        auditLogsRaw.flatMap((a) => [a.actorUserId, a.targetUserId].filter(Boolean)).map(String)
      ),
    ];
    const logUsers =
      actorIds.length > 0
        ? await User.find({ _id: { $in: actorIds } }).select('fullName email').lean()
        : [];
    const logUserMap = new Map(logUsers.map((u) => [u._id.toString(), u]));

    const availablePartners = partners.filter((p) => p.partnerProfile?.isAvailable !== false);

    res.json({
      metrics: {
        totalOrders,
        activeOrders,
        deliveredOrdersCount: deliveredOrders.length,
        deliveredFoodSalesPaise,
        activeRestaurantsCount,
        totalPartnersCount: partners.length,
        availablePartnersCount: availablePartners.length,
        pendingApplicationsCount,
      },
      partners: partners.map((p) => ({
        id: p._id.toString(),
        fullName: p.fullName,
        phone: p.phone,
        email: p.email,
        isAvailable: p.partnerProfile?.isAvailable !== false,
        vehicleInfo: p.partnerProfile?.vehicleInfo || 'Two-Wheeler',
      })),
      recentOrders: await hydrateOrders(recentOrdersRaw),
      auditLogs: auditLogsRaw.map((log) => ({
        id: log._id.toString(),
        action: log.action,
        details: log.details,
        occurredAt: log.occurredAt,
        actorName: logUserMap.get(log.actorUserId.toString())?.fullName || 'Admin',
        targetName: log.targetUserId
          ? logUserMap.get(log.targetUserId.toString())?.fullName || null
          : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'All') {
      filter.currentStatus = req.query.status;
    }
    if (req.query.restaurantId && mongoose.Types.ObjectId.isValid(req.query.restaurantId)) {
      filter.restaurantId = req.query.restaurantId;
    }
    const orders = await Order.find(filter).sort({ placedAt: -1 }).limit(100).lean();
    res.json({ orders: await hydrateOrders(orders) });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    const order = await getOrderForUser({ orderId: req.params.id, user: req.user });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:id/reassign', async (req, res, next) => {
  try {
    const { partnerId, reason } = req.body || {};
    const order = await reassignPartnerByAdmin({
      orderId: req.params.id,
      adminUser: req.user,
      partnerId,
      reason: reason ? String(reason).trim() : '',
    });
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

router.get('/applications', async (req, res, next) => {
  try {
    const apps = await RoleApplication.find({}).sort({ createdAt: -1 }).lean();
    const userIds = [
      ...new Set(apps.flatMap((a) => [a.userId, a.reviewedBy].filter(Boolean)).map(String)),
    ];
    const restIds = [...new Set(apps.map((a) => a.restaurantId).filter(Boolean).map(String))];

    const [users, restaurants] = await Promise.all([
      User.find({ _id: { $in: userIds } }).select('fullName email phone roles isSuspended').lean(),
      restIds.length > 0 ? Restaurant.find({ _id: { $in: restIds } }).lean() : [],
    ]);
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const restMap = new Map(restaurants.map((r) => [r._id.toString(), r]));

    res.json({
      applications: apps.map((a) => {
        const applicant = userMap.get(a.userId.toString());
        const reviewer = a.reviewedBy ? userMap.get(a.reviewedBy.toString()) : null;
        const rest = a.restaurantId ? restMap.get(a.restaurantId.toString()) : null;
        return {
          id: a._id.toString(),
          userId: a.userId.toString(),
          applicantName: applicant?.fullName || 'Unknown',
          applicantEmail: applicant?.email || '',
          applicantPhone: applicant?.phone || '',
          requestedRole: a.requestedRole,
          status: a.status,
          restaurantId: a.restaurantId ? a.restaurantId.toString() : null,
          restaurantName: rest?.name || a.proposedRestaurant?.name || null,
          proposedRestaurant: a.proposedRestaurant || null,
          vehicleInfo: a.vehicleInfo,
          note: a.note,
          reviewedByName: reviewer?.fullName || null,
          reviewedAt: a.reviewedAt,
          reviewNote: a.reviewNote,
          createdAt: a.createdAt,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/approve', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new HttpError(400, 'Invalid application ID');
    }

    const appDoc = await RoleApplication.findById(id);
    if (!appDoc) {
      throw new HttpError(404, 'Application not found');
    }
    if (appDoc.status !== 'pending') {
      throw new HttpError(409, `Application is already "${appDoc.status}"`);
    }

    const targetUser = await User.findById(appDoc.userId);
    if (!targetUser) {
      throw new HttpError(404, 'Applicant user no longer exists');
    }

    const reviewNote = req.body?.reviewNote ? String(req.body.reviewNote).trim() : 'Approved';
    let grantedRestaurantId = appDoc.restaurantId;

    if (appDoc.requestedRole === 'restaurant_staff') {
      if (!grantedRestaurantId && appDoc.proposedRestaurant?.name) {
        const newRest = await Restaurant.create({
          name: appDoc.proposedRestaurant.name,
          cuisineType: appDoc.proposedRestaurant.cuisineType,
          neighborhood: appDoc.proposedRestaurant.neighborhood,
          address: appDoc.proposedRestaurant.address,
          deliveryFeePaise: appDoc.proposedRestaurant.deliveryFeePaise || 3000,
          isOpen: true,
        });
        grantedRestaurantId = newRest._id;
      }

      if (grantedRestaurantId) {
        await StaffMembership.findOneAndUpdate(
          { userId: targetUser._id, restaurantId: grantedRestaurantId },
          {
            $set: {
              staffRole: 'manager',
              isActive: true,
              grantedBy: req.user.id,
              updatedBy: req.user.id,
              updatedAt: new Date(),
            },
            $setOnInsert: { joinedAt: new Date() },
          },
          { upsert: true, new: true }
        );
      }
    } else if (appDoc.requestedRole === 'delivery_partner') {
      targetUser.partnerProfile = {
        isAvailable: true,
        vehicleInfo: appDoc.vehicleInfo || targetUser.partnerProfile?.vehicleInfo || 'Two-Wheeler',
      };
    }

    const currentRoles =
      Array.isArray(targetUser.roles) && targetUser.roles.length > 0
        ? targetUser.roles
        : [targetUser.role];
    if (!currentRoles.includes(appDoc.requestedRole)) {
      targetUser.roles = [...currentRoles, appDoc.requestedRole];
    }
    await targetUser.save();

    appDoc.status = 'approved';
    appDoc.restaurantId = grantedRestaurantId;
    appDoc.reviewedBy = req.user.id;
    appDoc.reviewedAt = new Date();
    appDoc.reviewNote = reviewNote;
    await appDoc.save();

    await AuditLog.create({
      action: 'application_approved',
      actorUserId: req.user.id,
      targetUserId: targetUser._id,
      targetRestaurantId: grantedRestaurantId || null,
      details: `Approved ${appDoc.requestedRole} access for ${targetUser.fullName} (${targetUser.email})`,
    });

    res.json({ application: { id: appDoc._id.toString(), status: appDoc.status } });
  } catch (err) {
    next(err);
  }
});

router.post('/applications/:id/reject', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new HttpError(400, 'Invalid application ID');
    }

    const appDoc = await RoleApplication.findById(id);
    if (!appDoc) {
      throw new HttpError(404, 'Application not found');
    }
    if (appDoc.status !== 'pending') {
      throw new HttpError(409, `Application is already "${appDoc.status}"`);
    }

    const reviewNote = req.body?.reviewNote ? String(req.body.reviewNote).trim() : 'Rejected';
    appDoc.status = 'rejected';
    appDoc.reviewedBy = req.user.id;
    appDoc.reviewedAt = new Date();
    appDoc.reviewNote = reviewNote;
    await appDoc.save();

    const targetUser = await User.findById(appDoc.userId).select('fullName email').lean();
    await AuditLog.create({
      action: 'application_rejected',
      actorUserId: req.user.id,
      targetUserId: appDoc.userId,
      details: `Rejected ${appDoc.requestedRole} application for ${
        targetUser?.email || appDoc.userId
      } — ${reviewNote}`,
    });

    res.json({ application: { id: appDoc._id.toString(), status: appDoc.status } });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const [users, memberships, restaurants] = await Promise.all([
      User.find({}).select('-passwordHash').sort({ createdAt: 1 }).lean(),
      StaffMembership.find({}).lean(),
      Restaurant.find({}).sort({ name: 1 }).lean(),
    ]);

    const restMap = new Map(restaurants.map((r) => [r._id.toString(), r]));
    const membershipsByUser = new Map();
    for (const m of memberships) {
      const key = m.userId.toString();
      if (!membershipsByUser.has(key)) membershipsByUser.set(key, []);
      const rest = restMap.get(m.restaurantId.toString());
      membershipsByUser.get(key).push({
        id: m._id.toString(),
        restaurantId: m.restaurantId.toString(),
        restaurantName: rest?.name || 'Unknown',
        staffRole: m.staffRole,
        isActive: m.isActive !== false,
      });
    }

    res.json({
      restaurants: restaurants.map((r) => ({
        id: r._id.toString(),
        name: r.name,
        neighborhood: r.neighborhood,
        isOpen: r.isOpen,
      })),
      users: users.map((u) => ({
        id: u._id.toString(),
        fullName: u.fullName,
        email: u.email,
        phone: u.phone,
        role: u.role,
        roles: Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : [u.role],
        isSuspended: Boolean(u.isSuspended),
        suspendedAt: u.suspendedAt,
        suspensionReason: u.suspensionReason || '',
        partnerAvailable: u.partnerProfile?.isAvailable !== false,
        memberships: membershipsByUser.get(u._id.toString()) || [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/suspension', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new HttpError(400, 'Invalid user ID');
    }
    if (id === req.user.id) {
      throw new HttpError(400, 'You cannot suspend your own administrator account');
    }

    const { isSuspended, reason } = req.body || {};
    if (typeof isSuspended !== 'boolean') {
      throw new HttpError(400, 'isSuspended must be a boolean');
    }

    const target = await User.findByIdAndUpdate(
      id,
      {
        $set: {
          isSuspended,
          suspendedAt: isSuspended ? new Date() : null,
          suspendedBy: isSuspended ? req.user.id : null,
          suspensionReason: isSuspended && reason ? String(reason).trim() : '',
        },
      },
      { new: true }
    )
      .select('-passwordHash')
      .lean();

    if (!target) {
      throw new HttpError(404, 'User not found');
    }

    await AuditLog.create({
      action: isSuspended ? 'user_suspended' : 'user_reactivated',
      actorUserId: req.user.id,
      targetUserId: target._id,
      details: `${isSuspended ? 'Suspended' : 'Reactivated'} ${target.fullName} (${target.email})${
        reason ? ` — ${reason}` : ''
      }`,
    });

    res.json({
      user: {
        id: target._id.toString(),
        isSuspended: Boolean(target.isSuspended),
        suspendedAt: target.suspendedAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/memberships', async (req, res, next) => {
  try {
    const { userId, restaurantId, staffRole = 'manager' } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(restaurantId)) {
      throw new HttpError(400, 'Valid userId and restaurantId are required');
    }

    const [targetUser, rest] = await Promise.all([
      User.findById(userId),
      Restaurant.findById(restaurantId).lean(),
    ]);
    if (!targetUser) throw new HttpError(404, 'User not found');
    if (!rest) throw new HttpError(404, 'Restaurant not found');

    const membership = await StaffMembership.findOneAndUpdate(
      { userId: targetUser._id, restaurantId: rest._id },
      {
        $set: {
          staffRole: staffRole === 'kitchen_staff' ? 'kitchen_staff' : 'manager',
          isActive: true,
          grantedBy: req.user.id,
          updatedBy: req.user.id,
          updatedAt: new Date(),
        },
        $setOnInsert: { joinedAt: new Date() },
      },
      { upsert: true, new: true }
    );

    const currentRoles =
      Array.isArray(targetUser.roles) && targetUser.roles.length > 0
        ? targetUser.roles
        : [targetUser.role];
    if (!currentRoles.includes('restaurant_staff')) {
      targetUser.roles = [...currentRoles, 'restaurant_staff'];
      await targetUser.save();
    }

    await AuditLog.create({
      action: 'membership_granted',
      actorUserId: req.user.id,
      targetUserId: targetUser._id,
      targetRestaurantId: rest._id,
      details: `Granted ${membership.staffRole} membership at ${rest.name} to ${targetUser.email}`,
    });

    res.status(201).json({
      membership: {
        id: membership._id.toString(),
        userId: targetUser._id.toString(),
        restaurantId: rest._id.toString(),
        restaurantName: rest.name,
        staffRole: membership.staffRole,
        isActive: membership.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/memberships/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new HttpError(400, 'Invalid membership ID');
    }
    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      throw new HttpError(400, 'isActive must be a boolean');
    }

    const updated = await StaffMembership.findByIdAndUpdate(
      id,
      {
        $set: {
          isActive,
          updatedBy: req.user.id,
          updatedAt: new Date(),
        },
      },
      { new: true }
    ).lean();

    if (!updated) {
      throw new HttpError(404, 'Membership not found');
    }

    const [targetUser, rest] = await Promise.all([
      User.findById(updated.userId).select('fullName email').lean(),
      Restaurant.findById(updated.restaurantId).select('name').lean(),
    ]);

    await AuditLog.create({
      action: isActive ? 'membership_reactivated' : 'membership_revoked',
      actorUserId: req.user.id,
      targetUserId: updated.userId,
      targetRestaurantId: updated.restaurantId,
      details: `${isActive ? 'Reactivated' : 'Revoked'} membership at ${
        rest?.name || updated.restaurantId
      } for ${targetUser?.email || updated.userId}`,
    });

    res.json({
      membership: {
        id: updated._id.toString(),
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
