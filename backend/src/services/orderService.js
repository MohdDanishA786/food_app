const mongoose = require('mongoose');
const {
  User,
  Restaurant,
  MenuItem,
  Order,
  OrderItem,
  DeliveryAssignment,
  OrderEvent,
  AuditLog,
} = require('../models');
const {
  NEXT_STATUS,
  STAFF_TRANSITIONS,
  PARTNER_TRANSITIONS,
  ASSIGNABLE_STATUSES,
  ACTIVE_STATUSES,
} = require('../utils/constants');
const { HttpError } = require('../utils/errors');
const { resolveScopedRestaurantId } = require('../middleware/auth');

function assertValidObjectId(id, label = 'ID') {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `Invalid ${label}`);
  }
}

async function generateUniqueOrderCode() {
  for (let i = 0; i < 5; i += 1) {
    const suffix = `${Date.now().toString().slice(-5)}${Math.floor(100 + Math.random() * 900)}`;
    const code = `ORD-${suffix}`;
    const exists = await Order.exists({ orderCode: code });
    if (!exists) return code;
  }
  return `ORD-${new mongoose.Types.ObjectId().toString().slice(-8).toUpperCase()}`;
}

async function placeOrder({ customerId, restaurantId, deliveryAddress, items }) {
  assertValidObjectId(restaurantId, 'restaurantId');

  const trimmedAddress = typeof deliveryAddress === 'string' ? deliveryAddress.trim() : '';
  if (trimmedAddress.length < 5) {
    throw new HttpError(400, 'Please enter a complete delivery address (at least 5 characters)');
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Order must contain at least one dish');
  }

  const quantityMap = new Map();
  for (const entry of items) {
    if (!entry || !entry.menuItemId) {
      throw new HttpError(400, 'Each order item must specify a menuItemId');
    }
    assertValidObjectId(entry.menuItemId, 'menuItemId');
    const qty = Number(entry.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new HttpError(400, 'Item quantity must be an integer between 1 and 50');
    }
    const key = String(entry.menuItemId);
    const merged = (quantityMap.get(key) || 0) + qty;
    if (merged > 50) {
      throw new HttpError(400, 'Merged item quantity cannot exceed 50');
    }
    quantityMap.set(key, merged);
  }

  const restaurant = await Restaurant.findById(restaurantId).lean();
  if (!restaurant) {
    throw new HttpError(404, 'Restaurant not found');
  }
  if (!restaurant.isOpen) {
    throw new HttpError(400, 'This restaurant is currently closed for orders');
  }

  const menuItemIds = Array.from(quantityMap.keys());
  const menuItems = await MenuItem.find({
    _id: { $in: menuItemIds },
    restaurantId: restaurant._id,
  }).lean();

  if (menuItems.length !== menuItemIds.length) {
    throw new HttpError(400, 'One or more dishes do not belong to the selected restaurant');
  }

  const menuById = new Map(menuItems.map((m) => [m._id.toString(), m]));
  let foodSubtotalPaise = 0;
  const lineDocs = [];

  for (const [menuItemId, quantity] of quantityMap.entries()) {
    const dish = menuById.get(menuItemId);
    if (!dish.isAvailable) {
      throw new HttpError(400, `"${dish.name}" is currently unavailable`);
    }
    const lineTotalPaise = dish.pricePaise * quantity;
    foodSubtotalPaise += lineTotalPaise;
    lineDocs.push({
      menuItemId: dish._id,
      dishNameSnapshot: dish.name,
      baseUnitPricePaise: dish.pricePaise,
      addonsUnitPricePaise: 0,
      unitPricePaise: dish.pricePaise,
      quantity,
      lineTotalPaise,
    });
  }

  const deliveryFeePaise = restaurant.deliveryFeePaise;
  const totalPaise = foodSubtotalPaise + deliveryFeePaise;
  const now = new Date();
  const orderCode = await generateUniqueOrderCode();

  const order = await Order.create({
    orderCode,
    customerId,
    restaurantId: restaurant._id,
    deliveryAddress: trimmedAddress,
    itemsSubtotalPaise: foodSubtotalPaise,
    addonsTotalPaise: 0,
    foodSubtotalPaise,
    deliveryFeePaise,
    packagingFeePaise: 0,
    discountPaise: 0,
    totalPaise,
    paymentMethod: 'COD',
    currentStatus: 'Placed',
    placedAt: now,
    deliveredAt: null,
  });

  try {
    await OrderItem.insertMany(
      lineDocs.map((line) => ({
        ...line,
        orderId: order._id,
      }))
    );

    await OrderEvent.create({
      orderId: order._id,
      status: 'Placed',
      actorUserId: customerId,
      occurredAt: now,
      note: 'Order placed via Cash on Delivery',
    });
  } catch (err) {
    await Promise.all([
      OrderItem.deleteMany({ orderId: order._id }),
      OrderEvent.deleteMany({ orderId: order._id }),
      Order.deleteOne({ _id: order._id }),
    ]);
    throw err;
  }

  return hydrateOrder(order.toObject());
}

async function hydrateOrders(orders) {
  if (orders.length === 0) return [];
  const orderIds = orders.map((o) => o._id);
  const restaurantIds = [...new Set(orders.map((o) => o.restaurantId.toString()))];
  const customerIds = [...new Set(orders.map((o) => o.customerId.toString()))];

  const [restaurants, customers, items, assignments, events] = await Promise.all([
    Restaurant.find({ _id: { $in: restaurantIds } }).lean(),
    User.find({ _id: { $in: customerIds } }).select('fullName phone email').lean(),
    OrderItem.find({ orderId: { $in: orderIds } }).lean(),
    DeliveryAssignment.find({ orderId: { $in: orderIds } }).lean(),
    OrderEvent.find({ orderId: { $in: orderIds } }).sort({ occurredAt: 1 }).lean(),
  ]);

  const partnerIds = [...new Set(assignments.map((a) => a.partnerId.toString()))];
  const actorIds = [...new Set(events.map((e) => e.actorUserId.toString()))];
  const extraUsers = await User.find({ _id: { $in: [...new Set([...partnerIds, ...actorIds])] } })
    .select('fullName phone role roles')
    .lean();

  const restaurantMap = new Map(restaurants.map((r) => [r._id.toString(), r]));
  const customerMap = new Map(customers.map((c) => [c._id.toString(), c]));
  const extraUserMap = new Map(extraUsers.map((u) => [u._id.toString(), u]));
  const assignmentMap = new Map(assignments.map((a) => [a.orderId.toString(), a]));

  const itemsByOrder = new Map();
  for (const item of items) {
    const key = item.orderId.toString();
    if (!itemsByOrder.has(key)) itemsByOrder.set(key, []);
    itemsByOrder.get(key).push({
      id: item._id.toString(),
      menuItemId: item.menuItemId.toString(),
      dishNameSnapshot: item.dishNameSnapshot,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
    });
  }

  const eventsByOrder = new Map();
  for (const ev of events) {
    const key = ev.orderId.toString();
    if (!eventsByOrder.has(key)) eventsByOrder.set(key, []);
    const actor = extraUserMap.get(ev.actorUserId.toString());
    eventsByOrder.get(key).push({
      id: ev._id.toString(),
      status: ev.status,
      occurredAt: ev.occurredAt,
      note: ev.note,
      actorName: actor ? actor.fullName : 'System',
      actorRole: actor ? actor.role : null,
    });
  }

  return orders.map((order) => {
    const id = order._id.toString();
    const rest = restaurantMap.get(order.restaurantId.toString());
    const cust = customerMap.get(order.customerId.toString());
    const assign = assignmentMap.get(id);
    const partner = assign ? extraUserMap.get(assign.partnerId.toString()) : null;

    return {
      id,
      orderCode: order.orderCode,
      customerId: order.customerId.toString(),
      customer: cust
        ? { id: cust._id.toString(), fullName: cust.fullName, phone: cust.phone }
        : null,
      restaurantId: order.restaurantId.toString(),
      restaurant: rest
        ? {
            id: rest._id.toString(),
            name: rest.name,
            neighborhood: rest.neighborhood,
            cuisineType: rest.cuisineType,
            address: rest.address,
          }
        : null,
      deliveryAddress: order.deliveryAddress,
      foodSubtotalPaise: order.foodSubtotalPaise,
      deliveryFeePaise: order.deliveryFeePaise,
      totalPaise: order.totalPaise,
      paymentMethod: order.paymentMethod,
      currentStatus: order.currentStatus,
      nextStatus: NEXT_STATUS[order.currentStatus] || null,
      placedAt: order.placedAt,
      deliveredAt: order.deliveredAt,
      items: itemsByOrder.get(id) || [],
      assignment: assign
        ? {
            id: assign._id.toString(),
            partnerId: assign.partnerId.toString(),
            assignedAt: assign.assignedAt,
            partner: partner
              ? { id: partner._id.toString(), fullName: partner.fullName, phone: partner.phone }
              : null,
          }
        : null,
      events: eventsByOrder.get(id) || [],
    };
  });
}

async function hydrateOrder(orderDoc) {
  const [hydrated] = await hydrateOrders([orderDoc]);
  return hydrated;
}

async function getOrderForUser({ orderId, user }) {
  assertValidObjectId(orderId, 'orderId');
  const order = await Order.findById(orderId).lean();
  if (!order) {
    throw new HttpError(404, 'Order not found');
  }

  const roles = Array.isArray(user.roles) ? user.roles : [user.role];
  if (roles.includes('admin')) {
    return hydrateOrder(order);
  }

  let authorized = false;
  if (roles.includes('customer') && order.customerId.toString() === user.id) {
    authorized = true;
  }
  if (
    !authorized &&
    roles.includes('restaurant_staff') &&
    Array.isArray(user.restaurantIds) &&
    user.restaurantIds.includes(order.restaurantId.toString())
  ) {
    authorized = true;
  }
  if (!authorized && roles.includes('delivery_partner')) {
    const assign = await DeliveryAssignment.findOne({ orderId: order._id }).lean();
    if (assign && assign.partnerId.toString() === user.id) {
      authorized = true;
    }
  }

  if (!authorized) {
    throw new HttpError(403, 'You do not have permission to view this order');
  }

  return hydrateOrder(order);
}

async function listCustomerOrders(customerId) {
  const orders = await Order.find({ customerId }).sort({ placedAt: -1 }).lean();
  return hydrateOrders(orders);
}

function getIstDayStartUtc(date = new Date()) {
  // Shift UTC ms by +330m to find IST calendar day, then return UTC midnight of that IST day
  const istMs = date.getTime() + 330 * 60 * 1000;
  const istDate = new Date(istMs);
  const utcMidnightOfIst = Date.UTC(
    istDate.getUTCFullYear(),
    istDate.getUTCMonth(),
    istDate.getUTCDate(),
    0,
    0,
    0
  );
  return new Date(utcMidnightOfIst - 330 * 60 * 1000);
}

async function listRestaurantOrders(staffUser, requestedRestaurantId) {
  const scopedRestaurantId = resolveScopedRestaurantId(staffUser, requestedRestaurantId);
  const orders = await Order.find({ restaurantId: scopedRestaurantId })
    .sort({ placedAt: -1 })
    .lean();

  const istTodayStart = getIstDayStartUtc();
  const todayPlacedCount = orders.filter((o) => new Date(o.placedAt) >= istTodayStart).length;
  const todayDelivered = orders.filter(
    (o) => o.currentStatus === 'Delivered' && o.deliveredAt && new Date(o.deliveredAt) >= istTodayStart
  );
  const todayFoodSalesPaise = todayDelivered.reduce((sum, o) => sum + o.foodSubtotalPaise, 0);
  const totalDelivered = orders.filter((o) => o.currentStatus === 'Delivered');
  const totalFoodSalesPaise = totalDelivered.reduce((sum, o) => sum + o.foodSubtotalPaise, 0);

  return {
    scopedRestaurantId,
    dailyMetrics: {
      todayOrdersPlaced: todayPlacedCount,
      todayDeliveredOrders: todayDelivered.length,
      todayFoodSalesPaise,
      totalOrdersCount: orders.length,
      totalDeliveredCount: totalDelivered.length,
      totalFoodSalesPaise,
      activeOrdersCount: orders.filter((o) => o.currentStatus !== 'Delivered').length,
    },
    orders: await hydrateOrders(orders),
  };
}

async function listPartnerOrders(partnerId) {
  const assignments = await DeliveryAssignment.find({ partnerId }).lean();
  if (assignments.length === 0) return [];
  const orderIds = assignments.map((a) => a.orderId);
  const orders = await Order.find({ _id: { $in: orderIds } }).sort({ placedAt: -1 }).lean();
  return hydrateOrders(orders);
}

async function advanceOrderByStaff({ orderId, staffUser, targetStatus }) {
  assertValidObjectId(orderId, 'orderId');

  const expectedPrev = STAFF_TRANSITIONS[targetStatus];
  if (!expectedPrev) {
    throw new HttpError(
      400,
      `Restaurant staff can only transition to: ${Object.keys(STAFF_TRANSITIONS).join(', ')}`
    );
  }

  const existing = await Order.findById(orderId).lean();
  if (!existing) {
    throw new HttpError(404, 'Order not found');
  }
  if (!staffUser.restaurantIds.includes(existing.restaurantId.toString())) {
    throw new HttpError(403, 'Forbidden: you can only manage orders for your assigned restaurant(s)');
  }

  const updated = await Order.findOneAndUpdate(
    {
      _id: orderId,
      restaurantId: existing.restaurantId,
      currentStatus: expectedPrev,
    },
    { $set: { currentStatus: targetStatus } },
    { new: true }
  ).lean();

  if (!updated) {
    throw new HttpError(
      409,
      `Invalid transition: order is currently "${existing.currentStatus}", expected "${expectedPrev}" to move to "${targetStatus}"`
    );
  }

  try {
    await OrderEvent.create({
      orderId: updated._id,
      status: targetStatus,
      actorUserId: staffUser.id,
      occurredAt: new Date(),
      note: `Marked as ${targetStatus} by restaurant staff`,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new HttpError(409, `Order already recorded "${targetStatus}" event`);
    }
    throw err;
  }

  return hydrateOrder(updated);
}

async function assertPartnerCanTakeOrder(partnerId, excludeOrderId) {
  const partner = await User.findOne({
    _id: partnerId,
    isSuspended: { $ne: true },
    $or: [{ roles: 'delivery_partner' }, { role: 'delivery_partner' }],
  }).lean();

  if (!partner) {
    throw new HttpError(400, 'Selected delivery partner is not active or approved');
  }
  if (partner.partnerProfile?.isAvailable === false) {
    throw new HttpError(409, `${partner.fullName} is currently marked Offline / Unavailable`);
  }

  // Prevent conflicting active assignments
  const partnerAssignments = await DeliveryAssignment.find({
    partnerId: partner._id,
    orderId: { $ne: excludeOrderId },
  }).lean();

  if (partnerAssignments.length > 0) {
    const activeConflict = await Order.findOne({
      _id: { $in: partnerAssignments.map((a) => a.orderId) },
      currentStatus: { $in: ACTIVE_STATUSES },
    })
      .select('orderCode currentStatus')
      .lean();

    if (activeConflict) {
      throw new HttpError(
        409,
        `${partner.fullName} already has an active delivery (${activeConflict.orderCode} - ${activeConflict.currentStatus})`
      );
    }
  }

  return partner;
}

async function assignPartnerByStaff({ orderId, staffUser, partnerId }) {
  assertValidObjectId(orderId, 'orderId');
  assertValidObjectId(partnerId, 'partnerId');

  const order = await Order.findById(orderId).lean();
  if (!order) {
    throw new HttpError(404, 'Order not found');
  }
  if (!staffUser.restaurantIds.includes(order.restaurantId.toString())) {
    throw new HttpError(403, 'Forbidden: you can only assign partners to your own restaurant orders');
  }
  if (!ASSIGNABLE_STATUSES.includes(order.currentStatus)) {
    throw new HttpError(
      409,
      `Cannot assign delivery partner while order is "${order.currentStatus}". Accept the order first.`
    );
  }

  await assertPartnerCanTakeOrder(partnerId, order._id);

  await DeliveryAssignment.findOneAndUpdate(
    { orderId: order._id },
    {
      $set: {
        partnerId,
        assignedByUserId: staffUser.id,
        assignedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );

  return hydrateOrder(order);
}

async function reassignPartnerByAdmin({ orderId, adminUser, partnerId, reason = '' }) {
  assertValidObjectId(orderId, 'orderId');
  assertValidObjectId(partnerId, 'partnerId');

  const order = await Order.findById(orderId).lean();
  if (!order) {
    throw new HttpError(404, 'Order not found');
  }
  if (order.currentStatus === 'Delivered') {
    throw new HttpError(409, 'Cannot reassign a delivered order');
  }
  if (order.currentStatus === 'Picked Up') {
    throw new HttpError(409, 'Cannot reassign after the partner has already picked up the order');
  }

  const partner = await assertPartnerCanTakeOrder(partnerId, order._id);
  const existingAssignment = await DeliveryAssignment.findOne({ orderId: order._id }).lean();

  await DeliveryAssignment.findOneAndUpdate(
    { orderId: order._id },
    {
      $set: {
        partnerId: partner._id,
        assignedByUserId: adminUser.id,
        assignedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  );

  await AuditLog.create({
    action: existingAssignment ? 'order_partner_reassigned' : 'order_partner_assigned',
    actorUserId: adminUser.id,
    targetUserId: partner._id,
    targetOrderId: order._id,
    targetRestaurantId: order.restaurantId,
    details: `${existingAssignment ? 'Reassigned' : 'Assigned'} ${order.orderCode} to ${
      partner.fullName
    }${reason ? ` — Reason: ${reason}` : ''}`,
  });

  return hydrateOrder(order);
}

async function advanceOrderByPartner({ orderId, partnerUser, targetStatus }) {
  assertValidObjectId(orderId, 'orderId');
  const expectedPrev = PARTNER_TRANSITIONS[targetStatus];
  if (!expectedPrev) {
    throw new HttpError(
      400,
      `Delivery partner can only transition to: ${Object.keys(PARTNER_TRANSITIONS).join(', ')}`
    );
  }

  const existing = await Order.findById(orderId).lean();
  if (!existing) {
    throw new HttpError(404, 'Order not found');
  }

  const assignment = await DeliveryAssignment.findOne({ orderId: existing._id }).lean();
  if (!assignment || assignment.partnerId.toString() !== partnerUser.id) {
    throw new HttpError(403, 'Only the assigned delivery partner can update this order');
  }

  const now = new Date();
  const updateFields = { currentStatus: targetStatus };
  if (targetStatus === 'Delivered') {
    updateFields.deliveredAt = now;
  }

  const updated = await Order.findOneAndUpdate(
    {
      _id: orderId,
      currentStatus: expectedPrev,
    },
    { $set: updateFields },
    { new: true }
  ).lean();

  if (!updated) {
    throw new HttpError(
      409,
      `Invalid transition: order is currently "${existing.currentStatus}", expected "${expectedPrev}" to move to "${targetStatus}"`
    );
  }

  try {
    await OrderEvent.create({
      orderId: updated._id,
      status: targetStatus,
      actorUserId: partnerUser.id,
      occurredAt: now,
      note:
        targetStatus === 'Picked Up'
          ? 'Picked up from restaurant by delivery partner'
          : 'Delivered to customer (Cash on Delivery collected)',
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new HttpError(409, `Order already recorded "${targetStatus}" event`);
    }
    throw err;
  }

  return hydrateOrder(updated);
}

module.exports = {
  placeOrder,
  getOrderForUser,
  listCustomerOrders,
  listRestaurantOrders,
  listPartnerOrders,
  advanceOrderByStaff,
  assignPartnerByStaff,
  reassignPartnerByAdmin,
  advanceOrderByPartner,
  hydrateOrders,
  hydrateOrder,
};
