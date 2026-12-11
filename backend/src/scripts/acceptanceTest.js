const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { env } = require('../config/env');
const { connectMongo, disconnectMongo } = require('../config/db');
const { app } = require('../app');
const { exportMongoToSqlite } = require('../services/exportService');

async function apiRequest(baseUrl, path, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function queryRestaurantMetrics(restaurantId) {
  const db = new DatabaseSync(env.sqliteDbPath, { readOnly: true });
  try {
    return db
      .prepare(
        `SELECT
           COUNT(*) AS delivered_orders,
           COALESCE(SUM(food_subtotal_paise), 0) AS delivered_food_sales_paise
         FROM orders
         WHERE restaurant_id = ? AND current_status = 'Delivered'`
      )
      .get(restaurantId);
  } finally {
    db.close();
  }
}

async function run() {
  if (!env.jwtSecret) {
    process.env.JWT_SECRET = 'acceptance-test-secret-key';
    env.jwtSecret = process.env.JWT_SECRET;
  }

  await connectMongo();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await exportMongoToSqlite();

    const listRes = await apiRequest(baseUrl, '/api/restaurants');
    assert.equal(listRes.status, 200);
    const restA = listRes.data.restaurants.find((r) => r.name === 'Indiranagar Spice Route');
    const restB = listRes.data.restaurants.find((r) => r.name === 'Koramangala Biryani House');
    assert.ok(restA && restB);

    const baseline = queryRestaurantMetrics(restA.id);
    console.log('1. Baseline SQLite metrics for Indiranagar Spice Route:', baseline);

    // Check A: Unauthenticated access returns 401
    const unauthAdmin = await apiRequest(baseUrl, '/api/admin/overview');
    assert.equal(unauthAdmin.status, 401);

    // Check B: Public signup with role="admin" is rejected (403)
    const badSignup = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Attacker',
        email: `attacker.${Date.now()}@example.com`,
        phone: '+91-9000000000',
        password: 'Password123!',
        role: 'admin',
      },
    });
    assert.equal(badSignup.status, 403, 'Signup with role="admin" must be rejected');
    console.log('2. Verified signup role="admin" rejected with 403');

    // Check C: Customer cannot access /api/admin/* (403)
    const custLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'customer1@bengalurubites.in', password: 'DemoPassword@2026' },
    });
    assert.equal(custLogin.status, 200);
    const customerToken = custLogin.data.token;
    const custAdminAttempt = await apiRequest(baseUrl, '/api/admin/overview', {
      token: customerToken,
    });
    assert.equal(custAdminAttempt.status, 403, 'Customer calling admin API must get 403');
    console.log('3. Verified customer calling /api/admin/overview gets 403');

    // Check D: Pending applicant -> Approved -> Suspended lifecycle
    const applicantEmail = `applicant.${Date.now()}@bengalurubites.in`;
    const signupRes = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Test Applicant',
        email: applicantEmail,
        phone: '+91-9845099887',
        password: 'Password123!',
      },
    });
    assert.equal(signupRes.status, 201);
    assert.deepEqual(signupRes.data.user.roles, ['customer']);
    const applicantToken = signupRes.data.token;

    const applyRes = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: applicantToken,
      body: {
        requestedRole: 'delivery_partner',
        vehicleInfo: 'Ather 450X',
        note: 'Acceptance test application',
      },
    });
    assert.equal(applyRes.status, 201);
    const appId = applyRes.data.application.id;

    // While pending, applicant keeps Customer access but cannot enter Delivery Partner API
    const pendingPartnerTry = await apiRequest(baseUrl, '/api/partner/orders', {
      token: applicantToken,
    });
    assert.equal(pendingPartnerTry.status, 403, 'Pending applicant must be denied partner API');

    // Admin approves application
    const adminLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@bengalurubites.in', password: 'DemoPassword@2026' },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const approveRes = await apiRequest(baseUrl, `/api/admin/applications/${appId}/approve`, {
      method: 'POST',
      token: adminToken,
      body: { reviewNote: 'Approved for test' },
    });
    assert.equal(approveRes.status, 200);

    // Same token now has delivery_partner role via live DB check on /me & /partner/orders
    const meAfterApprove = await apiRequest(baseUrl, '/api/auth/me', { token: applicantToken });
    assert.equal(meAfterApprove.status, 200);
    assert.ok(meAfterApprove.data.user.roles.includes('delivery_partner'));
    const approvedPartnerTry = await apiRequest(baseUrl, '/api/partner/orders', {
      token: applicantToken,
    });
    assert.equal(approvedPartnerTry.status, 200);

    // Admin suspends user -> existing signed-in token immediately gets 403
    const suspendRes = await apiRequest(
      baseUrl,
      `/api/admin/users/${signupRes.data.user.id}/suspension`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { isSuspended: true, reason: 'Revocation test' },
      }
    );
    assert.equal(suspendRes.status, 200);
    const revokedTry = await apiRequest(baseUrl, '/api/partner/orders', {
      token: applicantToken,
    });
    assert.equal(revokedTry.status, 403, 'Suspended user must immediately lose API access');
    console.log('4. Verified pending -> approved -> suspended access lifecycle');

    // Check E: Multi-role user has both customer + restaurant_staff and 2 restaurants
    const multiLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'owner.multi@bengalurubites.in', password: 'DemoPassword@2026' },
    });
    assert.equal(multiLogin.status, 200);
    assert.ok(multiLogin.data.user.roles.includes('customer'));
    assert.ok(multiLogin.data.user.roles.includes('restaurant_staff'));
    assert.equal(multiLogin.data.user.restaurants.length, 2);
    console.log('5. Verified multi-role & multi-restaurant user context');

    // Check F: Restaurant A manager cannot read or update Restaurant B orders
    const staffALogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff.indiranagar@bengalurubites.in', password: 'DemoPassword@2026' },
    });
    assert.equal(staffALogin.status, 200);
    const staffAToken = staffALogin.data.token;

    const crossRestRead = await apiRequest(
      baseUrl,
      `/api/staff/orders?restaurantId=${restB.id}`,
      { token: staffAToken }
    );
    assert.equal(crossRestRead.status, 403, 'Manager A reading Restaurant B orders must return 403');

    const staffBLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'staff.koramangala@bengalurubites.in', password: 'DemoPassword@2026' },
    });
    const staffBOrders = await apiRequest(baseUrl, '/api/staff/orders', {
      token: staffBLogin.data.token,
    });
    const orderInRestB = staffBOrders.data.orders.find((o) => o.currentStatus === 'Placed');
    if (orderInRestB) {
      const crossRestUpdate = await apiRequest(
        baseUrl,
        `/api/staff/orders/${orderInRestB.id}/status`,
        {
          method: 'PATCH',
          token: staffAToken,
          body: { targetStatus: 'Accepted' },
        }
      );
      assert.equal(
        crossRestUpdate.status,
        403,
        'Manager A updating Restaurant B order must return 403'
      );
    }
    console.log('6. Verified cross-restaurant isolation (403)');

    // Check G: Complete 6-stage order journey across Customer -> Staff A -> Partner 1 -> Admin
    const menuRes = await apiRequest(baseUrl, `/api/restaurants/${restA.id}`);
    const [dish1, dish2] = menuRes.data.menuItems;
    const expectedFoodSubtotal = dish1.pricePaise * 2 + dish2.pricePaise * 1;

    const createOrderRes = await apiRequest(baseUrl, '/api/orders', {
      method: 'POST',
      token: customerToken,
      body: {
        restaurantId: restA.id,
        deliveryAddress: '42, 12th Main Road, Indiranagar, Bengaluru 560038',
        items: [
          { menuItemId: dish1.id, quantity: 2 },
          { menuItemId: dish2.id, quantity: 1 },
        ],
      },
    });
    assert.equal(createOrderRes.status, 201, JSON.stringify(createOrderRes.data));
    const newOrder = createOrderRes.data.order;
    assert.equal(newOrder.foodSubtotalPaise, expectedFoodSubtotal);

    // Concurrent duplicate accept test
    const [acc1, acc2] = await Promise.all([
      apiRequest(baseUrl, `/api/staff/orders/${newOrder.id}/status`, {
        method: 'PATCH',
        token: staffAToken,
        body: { targetStatus: 'Accepted' },
      }),
      apiRequest(baseUrl, `/api/staff/orders/${newOrder.id}/status`, {
        method: 'PATCH',
        token: staffAToken,
        body: { targetStatus: 'Accepted' },
      }),
    ]);
    assert.deepEqual([acc1.status, acc2.status].sort(), [200, 409]);

    await apiRequest(baseUrl, `/api/staff/orders/${newOrder.id}/status`, {
      method: 'PATCH',
      token: staffAToken,
      body: { targetStatus: 'Preparing' },
    });
    await apiRequest(baseUrl, `/api/staff/orders/${newOrder.id}/status`, {
      method: 'PATCH',
      token: staffAToken,
      body: { targetStatus: 'Ready for Pickup' },
    });

    const partnersList = await apiRequest(baseUrl, '/api/staff/partners', { token: staffAToken });
    const partner1 = partnersList.data.partners.find(
      (p) => p.isAvailable && !p.hasActiveDelivery && p.email !== 'partner2@bengalurubites.in'
    );
    assert.ok(partner1);

    const assignRes = await apiRequest(baseUrl, `/api/staff/orders/${newOrder.id}/assign`, {
      method: 'POST',
      token: staffAToken,
      body: { partnerId: partner1.id },
    });
    assert.equal(assignRes.status, 200);

    // Unassigned partner2 cannot pick up
    const p2Login = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'partner2@bengalurubites.in', password: 'DemoPassword@2026' },
    });
    const wrongPickup = await apiRequest(baseUrl, `/api/partner/orders/${newOrder.id}/status`, {
      method: 'PATCH',
      token: p2Login.data.token,
      body: { targetStatus: 'Picked Up' },
    });
    assert.equal(wrongPickup.status, 403);

    // Assigned partner1 completes pickup & delivery
    const p1Login = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: partner1.email, password: 'DemoPassword@2026' },
    });
    const pickRes = await apiRequest(baseUrl, `/api/partner/orders/${newOrder.id}/status`, {
      method: 'PATCH',
      token: p1Login.data.token,
      body: { targetStatus: 'Picked Up' },
    });
    assert.equal(pickRes.status, 200);

    const delivRes = await apiRequest(baseUrl, `/api/partner/orders/${newOrder.id}/status`, {
      method: 'PATCH',
      token: p1Login.data.token,
      body: { targetStatus: 'Delivered' },
    });
    assert.equal(delivRes.status, 200);

    // Verify all 4 views see the Delivered order with 6 chronological events
    const [custView, staffView, partnerView, adminView] = await Promise.all([
      apiRequest(baseUrl, `/api/orders/${newOrder.id}`, { token: customerToken }),
      apiRequest(baseUrl, '/api/staff/orders', { token: staffAToken }),
      apiRequest(baseUrl, '/api/partner/orders', { token: p1Login.data.token }),
      apiRequest(baseUrl, `/api/admin/orders/${newOrder.id}`, { token: adminToken }),
    ]);

    assert.equal(custView.data.order.events.length, 6);
    assert.equal(adminView.data.order.events.length, 6);
    assert.ok(staffView.data.orders.some((o) => o.id === newOrder.id && o.currentStatus === 'Delivered'));
    assert.ok(partnerView.data.orders.some((o) => o.id === newOrder.id && o.currentStatus === 'Delivered'));
    console.log('7. Verified 6-stage order visible consistently across all 4 panels');

    // Check H: SQLite export & idempotency
    await exportMongoToSqlite();
    const afterFirst = queryRestaurantMetrics(restA.id);
    assert.equal(afterFirst.delivered_orders, baseline.delivered_orders + 1);
    assert.equal(
      afterFirst.delivered_food_sales_paise,
      baseline.delivered_food_sales_paise + expectedFoodSubtotal
    );
    await exportMongoToSqlite();
    const afterSecond = queryRestaurantMetrics(restA.id);
    assert.deepEqual(afterSecond, afterFirst);
    console.log('8. Verified SQLite export (+1 order, +exact food subtotal, idempotent repeat)');

    console.log('\nALL RBAC & END-TO-END ACCEPTANCE CHECKS PASSED!');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await disconnectMongo();
  }
}

run().catch((err) => {
  console.error('ACCEPTANCE TEST FAILED:', err);
  process.exit(1);
});
