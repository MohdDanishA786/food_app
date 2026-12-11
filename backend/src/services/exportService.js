const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { env } = require('../config/env');
const {
  User,
  Restaurant,
  Address,
  StaffMembership,
  MenuItem,
  Coupon,
  Order,
  OrderItem,
  DeliveryAssignment,
  OrderEvent,
  Review,
} = require('../models');

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // short spin for Windows file rename retry
  }
}

function replaceFileAtomically(tempPath, targetPath) {
  let lastErr = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.renameSync(tempPath, targetPath);
      return;
    } catch (err) {
      lastErr = err;
      if (err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES') {
        sleepSync(60);
      } else {
        throw err;
      }
    }
  }
  throw lastErr;
}

async function exportMongoToSqlite() {
  const schemaSql = fs.readFileSync(env.schemaSqlPath, 'utf8');
  const targetPath = env.sqliteDbPath;
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const tempPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;

  // Fetch complete consistent snapshot from MongoDB before touching SQLite files
  const [
    users,
    addresses,
    restaurants,
    memberships,
    menuItems,
    coupons,
    orders,
    orderItems,
    assignments,
    orderEvents,
    reviews,
  ] = await Promise.all([
    User.find({}).lean(),
    Address.find({}).lean(),
    Restaurant.find({}).lean(),
    StaffMembership.find({ isActive: { $ne: false } }).lean(),
    MenuItem.find({}).lean(),
    Coupon.find({}).lean(),
    Order.find({}).lean(),
    OrderItem.find({}).lean(),
    DeliveryAssignment.find({}).lean(),
    OrderEvent.find({}).lean(),
    Review.find({}).lean(),
  ]);

  const exportedAtUtc = new Date().toISOString();
  let tempDb = null;

  try {
    tempDb = new DatabaseSync(tempPath);
    tempDb.exec('PRAGMA foreign_keys = ON;');
    tempDb.exec(schemaSql);

    tempDb.exec('BEGIN IMMEDIATE;');
    try {
      const insertUser = tempDb.prepare(`
        INSERT INTO users (user_id, full_name, email, phone, role, default_address, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const u of users) {
        insertUser.run(
          u._id.toString(),
          u.fullName,
          u.email,
          u.phone,
          u.role,
          u.defaultAddress || null,
          new Date(u.createdAt).toISOString()
        );
      }

      const insertAddress = tempDb.prepare(`
        INSERT INTO addresses (address_id, user_id, label, street, locality, pincode, is_default, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const a of addresses) {
        insertAddress.run(a._id.toString(), a.userId.toString(), a.label, a.street, a.locality,
          a.pincode, a.isDefault ? 1 : 0, new Date(a.createdAt).toISOString());
      }

      const insertRestaurant = tempDb.prepare(`
        INSERT INTO restaurants (restaurant_id, name, cuisine_type, neighborhood, address, delivery_fee_paise, is_open, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of restaurants) {
        insertRestaurant.run(
          r._id.toString(),
          r.name,
          r.cuisineType,
          r.neighborhood,
          r.address,
          r.deliveryFeePaise,
          r.isOpen ? 1 : 0,
          new Date(r.createdAt).toISOString()
        );
      }

      const insertCategory = tempDb.prepare(`
        INSERT INTO menu_categories (category_id, restaurant_id, name, display_order) VALUES (?, ?, ?, ?)
      `);
      const categoryIds = new Map();
      for (const item of menuItems) {
        const restaurantId = item.restaurantId.toString();
        const key = `${restaurantId}:${item.category}`;
        if (!categoryIds.has(key)) {
          const categoryId = key;
          categoryIds.set(key, categoryId);
          insertCategory.run(categoryId, restaurantId, item.category, categoryIds.size);
        }
      }

      const insertMembership = tempDb.prepare(`
        INSERT INTO staff_memberships (membership_id, user_id, restaurant_id, staff_role, joined_at_utc)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const m of memberships) {
        insertMembership.run(
          m._id.toString(),
          m.userId.toString(),
          m.restaurantId.toString(),
          m.staffRole,
          new Date(m.joinedAt).toISOString()
        );
      }

      const insertMenuItem = tempDb.prepare(`
        INSERT INTO menu_items (menu_item_id, restaurant_id, category_id, name, category, description, price_paise, is_veg, is_available, created_at_utc)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertCustomization = tempDb.prepare(`
        INSERT INTO menu_item_customizations (customization_id, menu_item_id, option_type, option_name, price_delta_paise, is_required)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const item of menuItems) {
        const itemId = item._id.toString();
        insertMenuItem.run(
          itemId,
          item.restaurantId.toString(),
          categoryIds.get(`${item.restaurantId.toString()}:${item.category}`),
          item.name,
          item.category,
          item.description || '',
          item.pricePaise,
          item.isVeg ? 1 : 0,
          item.isAvailable ? 1 : 0,
          new Date(item.createdAt).toISOString()
        );
        for (const [index, variant] of (item.variants || []).entries()) {
          insertCustomization.run(`${itemId}:variant:${index}`, itemId, 'variant', variant.name, variant.priceDeltaPaise, (item.variants || []).length === 1 ? 1 : 0);
        }
        for (const [index, addon] of (item.addons || []).entries()) {
          insertCustomization.run(`${itemId}:addon:${index}`, itemId, 'addon', addon.name, addon.pricePaise, 0);
        }
      }

      const insertCoupon = tempDb.prepare(`
        INSERT INTO coupons (coupon_id, code, description, discount_type, discount_value, max_discount_paise, min_order_paise, max_uses_per_user, expires_at_utc, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const c of coupons) insertCoupon.run(c._id.toString(), c.code, c.description || '', c.discountType,
        c.discountValue, c.maxDiscountPaise, c.minOrderPaise, c.maxUsesPerUser, new Date(c.expiresAt).toISOString(), c.isActive ? 1 : 0);

      const insertOrder = tempDb.prepare(`
        INSERT INTO orders (
          order_id, order_code, customer_id, restaurant_id, delivery_address, delivery_locality, delivery_pincode,
          kitchen_instructions, delivery_instructions, items_subtotal_paise, addons_total_paise, food_subtotal_paise,
          delivery_fee_paise, packaging_fee_paise, coupon_code, discount_paise, total_paise, payment_method, cod_collected,
          current_status, estimated_prep_minutes, rejection_reason, cancellation_reason, placed_at_utc, delivered_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const o of orders) {
        insertOrder.run(
          o._id.toString(),
          o.orderCode,
          o.customerId.toString(),
          o.restaurantId.toString(),
          o.deliveryAddress,
          o.deliveryLocality || '', o.deliveryPincode || '', o.kitchenInstructions || '', o.deliveryInstructions || '',
          o.itemsSubtotalPaise ?? o.foodSubtotalPaise,
          o.addonsTotalPaise || 0,
          o.foodSubtotalPaise,
          o.deliveryFeePaise,
          o.packagingFeePaise || 0,
          o.couponCode || null,
          o.discountPaise || 0,
          o.totalPaise,
          o.paymentMethod,
          o.codCollected ? 1 : 0,
          o.currentStatus,
          o.estimatedPrepMinutes || null,
          o.rejectionReason || '', o.cancellationReason || '',
          new Date(o.placedAt).toISOString(),
          o.deliveredAt ? new Date(o.deliveredAt).toISOString() : null
        );
      }

      const insertOrderItem = tempDb.prepare(`
        INSERT INTO order_items (
          order_item_id, order_id, menu_item_id, customization_key, dish_name_snapshot,
          base_unit_price_paise, addons_unit_price_paise, unit_price_paise, quantity, line_total_paise
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const oi of orderItems) {
        insertOrderItem.run(
          oi._id.toString(),
          oi.orderId.toString(),
          oi.menuItemId.toString(),
          oi.customizationKey || 'default',
          oi.dishNameSnapshot,
          oi.baseUnitPricePaise || oi.unitPricePaise,
          oi.addonsUnitPricePaise || 0,
          oi.unitPricePaise,
          oi.quantity,
          oi.lineTotalPaise
        );
      }

      const insertItemCustomization = tempDb.prepare(`
        INSERT INTO order_item_customizations (order_item_customization_id, order_item_id, option_type, option_name_snapshot, price_delta_paise_snapshot)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const oi of orderItems) {
        const itemId = oi._id.toString();
        if (oi.selectedVariant?.name) insertItemCustomization.run(`${itemId}:variant`, itemId, 'variant', oi.selectedVariant.name, oi.selectedVariant.priceDeltaPaise || 0);
        for (const [index, addon] of (oi.selectedAddons || []).entries()) insertItemCustomization.run(`${itemId}:addon:${index}`, itemId, 'addon', addon.name, addon.pricePaise || 0);
      }

      const insertAssignment = tempDb.prepare(`
        INSERT INTO delivery_assignments (
          assignment_id, order_id, partner_id, assigned_by_user_id, assigned_at_utc
        ) VALUES (?, ?, ?, ?, ?)
      `);
      for (const a of assignments) {
        insertAssignment.run(
          a._id.toString(),
          a.orderId.toString(),
          a.partnerId.toString(),
          a.assignedByUserId.toString(),
          new Date(a.assignedAt).toISOString()
        );
      }

      const insertEvent = tempDb.prepare(`
        INSERT INTO order_events (
          event_id, order_id, status, actor_user_id, occurred_at_utc, note
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const ev of orderEvents) {
        insertEvent.run(
          ev._id.toString(),
          ev.orderId.toString(),
          ev.status,
          ev.actorUserId.toString(),
          new Date(ev.occurredAt).toISOString(),
          ev.note || ''
        );
      }

      const insertReview = tempDb.prepare(`
        INSERT INTO reviews (review_id, order_id, customer_id, restaurant_id, rating, comment, created_at_utc) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const review of reviews) insertReview.run(review._id.toString(), review.orderId.toString(), review.customerId.toString(),
        review.restaurantId.toString(), review.rating, review.comment || '', new Date(review.createdAt).toISOString());

      const dbName = env.mongodbUri.split('/').pop()?.split('?')[0] || 'online_food_delivery';
      tempDb
        .prepare(
          `INSERT INTO export_metadata (export_id, exported_at_utc, source_database, orders_count, order_items_count, order_events_count)
           VALUES (1, ?, ?, ?, ?, ?)`
        )
        .run(exportedAtUtc, dbName, orders.length, orderItems.length, orderEvents.length);

      const fkViolations = tempDb.prepare('PRAGMA foreign_key_check;').all();
      if (fkViolations.length > 0) {
        throw new Error(`Foreign key check failed with ${fkViolations.length} violation(s)`);
      }

      tempDb.exec('COMMIT;');
    } catch (txErr) {
      try {
        tempDb.exec('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      throw txErr;
    }

    tempDb.close();
    tempDb = null;

    replaceFileAtomically(tempPath, targetPath);

    return {
      exportedAtUtc,
      sqliteDbPath: targetPath,
      counts: {
        users: users.length,
        restaurants: restaurants.length,
        staffMemberships: memberships.length,
        menuItems: menuItems.length,
        orders: orders.length,
        orderItems: orderItems.length,
        deliveryAssignments: assignments.length,
        orderEvents: orderEvents.length,
      },
    };
  } catch (err) {
    if (tempDb) {
      try {
        tempDb.close();
      } catch {
        // ignore close error
      }
    }
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {
        // ignore cleanup error
      }
    }
    throw err;
  }
}

module.exports = { exportMongoToSqlite };
