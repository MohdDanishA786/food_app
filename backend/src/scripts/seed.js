const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { connectMongo, disconnectMongo } = require('../config/db');
const {
  User,
  Restaurant,
  StaffMembership,
  MenuItem,
  Order,
  OrderItem,
  DeliveryAssignment,
  OrderEvent,
  RoleApplication,
  AuditLog,
} = require('../models');

// Deterministic 24-hex ObjectId helper
function makeId(categoryHex2, index) {
  const suffix = index.toString(16).padStart(14, '0');
  return new mongoose.Types.ObjectId(`67500000${categoryHex2}${suffix}`);
}

// Deterministic Mulberry32 PRNG
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(rng, weightedItems) {
  const total = weightedItems.reduce((acc, x) => acc + x.weight, 0);
  let r = rng() * total;
  for (const item of weightedItems) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return weightedItems[weightedItems.length - 1].value;
}

function intBetween(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Convert IST wall-clock components (YYYY-MM-DD, HH, MM, SS) to UTC Date
function istToUtcDate(dayStr, hourIst, minuteIst, secondIst = 0) {
  const [y, m, d] = dayStr.split('-').map(Number);
  const utcMs = Date.UTC(y, m - 1, d, hourIst, minuteIst, secondIst) - 330 * 60 * 1000;
  return new Date(utcMs);
}

const DEMO_PASSWORD = 'DemoPassword@2026';

const RESTAURANTS_DATA = [
  {
    name: 'Indiranagar Spice Route',
    cuisineType: 'Coastal & Chettinad',
    neighborhood: 'Indiranagar',
    address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
    deliveryFeePaise: 3000,
    staffEmail: 'staff.indiranagar@bengalurubites.in',
    staffName: 'Karthik Subramanian',
    staffPhone: '+91-9845100101',
    prepBiasMinutes: 16,
    weight: 22,
    dishes: [
      { name: 'Ghee Roast Chicken', category: 'Starters', pricePaise: 29500, isVeg: false, description: 'Slow-roasted chicken tossed in roasted Byadgi chilli and pure cow ghee.' },
      { name: 'Malabar Parotta & Veg Kurma', category: 'Mains', pricePaise: 18500, isVeg: true, description: 'Two flaky layered parottas served with coconut-cashew vegetable kurma.' },
      { name: 'Neer Dosa with Paneer Gassi', category: 'Mains', pricePaise: 22500, isVeg: true, description: 'Delicate rice crepes paired with Mangalorean spiced coconut gravy.' },
      { name: 'Chettinad Pepper Mutton', category: 'Mains', pricePaise: 36000, isVeg: false, description: 'Tender mutton simmered with freshly crushed Tellicherry black pepper.' },
      { name: 'Elaneer Payasam', category: 'Desserts', pricePaise: 13000, isVeg: true, description: 'Chilled tender coconut pudding topped with toasted cashews.' },
    ],
  },
  {
    name: 'Koramangala Biryani House',
    cuisineType: 'Biryani & Kebabs',
    neighborhood: 'Koramangala',
    address: '80 Feet Road, 4th Block, Koramangala, Bengaluru 560034',
    deliveryFeePaise: 3500,
    staffEmail: 'staff.koramangala@bengalurubites.in',
    staffName: 'Farhan Ahmed',
    staffPhone: '+91-9845100102',
    prepBiasMinutes: 19,
    weight: 26,
    dishes: [
      { name: 'Nati Chicken Donne Biryani', category: 'Biryani', pricePaise: 28000, isVeg: false, description: 'Aromatic Seeraga Samba rice cooked with mint, coriander, and tender chicken.' },
      { name: 'Subz Dum Handi Biryani', category: 'Biryani', pricePaise: 23000, isVeg: true, description: 'Saffron-infused basmati rice layered with spiced seasonal vegetables and raita.' },
      { name: 'Mutton Seekh Kebab', category: 'Starters', pricePaise: 31000, isVeg: false, description: 'Char-grilled minced lamb skewers with mint chutney.' },
      { name: 'Egg Masala Biryani', category: 'Biryani', pricePaise: 24500, isVeg: false, description: 'Dum biryani topped with spiced roasted eggs and caramelized onions.' },
      { name: 'Double Ka Meetha', category: 'Desserts', pricePaise: 12000, isVeg: true, description: 'Saffron bread pudding soaked in cardamom milk and pistachios.' },
    ],
  },
  {
    name: 'Jayanagar Tiffin Room',
    cuisineType: 'South Indian Tiffin',
    neighborhood: 'Jayanagar',
    address: '11th Main Road, 4th Block, Jayanagar, Bengaluru 560011',
    deliveryFeePaise: 2000,
    staffEmail: 'staff.jayanagar@bengalurubites.in',
    staffName: 'Lakshmi Narayanan',
    staffPhone: '+91-9845100103',
    prepBiasMinutes: 12,
    weight: 20,
    dishes: [
      { name: 'Benne Masala Dosa', category: 'Tiffin', pricePaise: 11500, isVeg: true, description: 'Crisp butter-roasted dosa filled with turmeric potato palya and red chutney.' },
      { name: 'Thatte Idli & Vada Combo', category: 'Tiffin', pricePaise: 9500, isVeg: true, description: 'Steamed plate idli and crispy medu vada with sambar and coconut chutney.' },
      { name: 'Khara Bath & Kesari Bath', category: 'Tiffin', pricePaise: 10500, isVeg: true, description: 'Classic Bengaluru chow-chow bath served hot with chutney.' },
      { name: 'Bisi Bele Bath', category: 'Mains', pricePaise: 13500, isVeg: true, description: 'Spiced lentil rice cooked with vegetables, ghee, and boondi.' },
      { name: 'Degree Filter Coffee Flask', category: 'Beverages', pricePaise: 8500, isVeg: true, description: 'Chikmagalur peaberry decoction blended with frothy farm milk (250ml).' },
    ],
  },
  {
    name: 'Malleshwaram Heritage Kitchen',
    cuisineType: 'Karnataka Meals',
    neighborhood: 'Malleshwaram',
    address: 'Sampige Road, 8th Cross, Malleshwaram, Bengaluru 560003',
    deliveryFeePaise: 2500,
    staffEmail: 'staff.malleshwaram@bengalurubites.in',
    staffName: 'Prashanth Kulkarni',
    staffPhone: '+91-9845100104',
    prepBiasMinutes: 15,
    weight: 14,
    dishes: [
      { name: 'Jolada Rotti Oota', category: 'Thalis', pricePaise: 21000, isVeg: true, description: 'Two sorghum rotis with ennegayi stuffed brinjal, jhunka, and curds.' },
      { name: 'Ragi Mudde & Bassaru', category: 'Mains', pricePaise: 19000, isVeg: true, description: 'Traditional finger millet balls with spiced greens broth and ghee.' },
      { name: 'Maddur Vada Platter', category: 'Starters', pricePaise: 9500, isVeg: true, description: 'Four crisp onion-semolina patties served with spicy green chutney.' },
      { name: 'Mysore Pak (Pure Ghee)', category: 'Desserts', pricePaise: 14500, isVeg: true, description: 'Melt-in-mouth gram flour fudge prepared with Nandini ghee.' },
      { name: 'Jackfruit Halwa Tart', category: 'Desserts', pricePaise: 17500, isVeg: true, description: 'Seasonal experimental dessert tart with caramelized jackfruit.', unsold: true },
    ],
  },
  {
    name: 'HSR Bowl & Tandoor',
    cuisineType: 'North Indian & Bowls',
    neighborhood: 'HSR Layout',
    address: '27th Main Road, Sector 1, HSR Layout, Bengaluru 560102',
    deliveryFeePaise: 3000,
    staffEmail: 'staff.hsr@bengalurubites.in',
    staffName: 'Meera Kapoor',
    staffPhone: '+91-9845100105',
    prepBiasMinutes: 17,
    weight: 11,
    dishes: [
      { name: 'Smoked Dal Makhani Bowl', category: 'Bowls', pricePaise: 24000, isVeg: true, description: '24-hour slow-simmered black lentils over jeera rice with pickled onions.' },
      { name: 'Paneer Tikka Lababdar', category: 'Mains', pricePaise: 26500, isVeg: true, description: 'Charred cottage cheese cubes in rich tomato-cashew gravy.' },
      { name: 'Old Delhi Butter Chicken', category: 'Mains', pricePaise: 31500, isVeg: false, description: 'Tandoori chicken tikka simmered in velvety fenugreek tomato makhani.' },
      { name: 'Garlic Butter Naan Basket', category: 'Breads', pricePaise: 11000, isVeg: true, description: 'Two tandoor-baked naans brushed with roasted garlic butter.' },
      { name: 'Saffron Chaas', category: 'Beverages', pricePaise: 7500, isVeg: true, description: 'Spiced churned buttermilk with roasted cumin and fresh coriander.' },
    ],
  },
  {
    name: 'Whitefield Wok & Dimsum',
    cuisineType: 'Pan-Asian',
    neighborhood: 'Whitefield',
    address: 'ITPL Main Road, Brookefield, Whitefield, Bengaluru 560037',
    deliveryFeePaise: 4000,
    staffEmail: 'staff.whitefield@bengalurubites.in',
    staffName: 'Rohan Dsouza',
    staffPhone: '+91-9845100106',
    prepBiasMinutes: 18,
    weight: 7,
    dishes: [
      { name: 'Crispy Chilli Lotus Stem', category: 'Starters', pricePaise: 23500, isVeg: true, description: 'Wok-tossed lotus root glazed in honey chilli garlic sauce.' },
      { name: 'Burnt Garlic Veg Hakka Noodles', category: 'Mains', pricePaise: 22000, isVeg: true, description: 'Hand-pulled noodles stir-fried with pok choy, shiitake, and burnt garlic.' },
      { name: 'Kung Pao Chicken Bowl', category: 'Bowls', pricePaise: 28500, isVeg: false, description: 'Diced chicken with Sichuan peppercorns, roasted peanuts, and jasmine rice.' },
      { name: 'Truffle Edamame Dimsum', category: 'Dimsum', pricePaise: 26000, isVeg: true, description: 'Six crystal dumplings filled with whipped edamame and truffle oil.' },
      { name: 'Matcha Lotus Bun', category: 'Desserts', pricePaise: 19500, isVeg: true, description: 'Steamed matcha bao filled with warm lotus seed paste.', unsold: true },
    ],
  },
];

const CUSTOMERS_DATA = [
  ['Ananya Rao', 'customer1@bengalurubites.in', '+91-9845011101', '42, 12th Main Road, Indiranagar, Bengaluru 560038'],
  ['Vikramaditya Hegde', 'customer2@bengalurubites.in', '+91-9845011102', '18, 5th Cross, Koramangala 3rd Block, Bengaluru 560034'],
  ['Shruti Deshpande', 'customer3@bengalurubites.in', '+91-9845011103', '77, 9th Main, Jayanagar 4th Block, Bengaluru 560011'],
  ['Aditya Menon', 'customer4@bengalurubites.in', '+91-9845011104', '304, Prestige Shantiniketan, Whitefield, Bengaluru 560048'],
  ['Neha Srinivas', 'customer5@bengalurubites.in', '+91-9845011105', '15, Margosa Road, Malleshwaram, Bengaluru 560003'],
  ['Siddharth Nair', 'customer6@bengalurubites.in', '+91-9845011106', '88, 19th Main, HSR Layout Sector 1, Bengaluru 560102'],
  ['Pooja Kulkarni', 'customer7@bengalurubites.in', '+91-9845011107', '21, Domlur 2nd Stage, Bengaluru 560071'],
  ['Arjun Gowda', 'customer8@bengalurubites.in', '+91-9845011108', '53, 1st Stage BTM Layout, Bengaluru 560068'],
  ['Divya Krishnan', 'customer9@bengalurubites.in', '+91-9845011109', '10, Ulsoor Lake Road, Bengaluru 560008'],
  ['Karan Malhotra', 'customer10@bengalurubites.in', '+91-9845011110', '602, Sobha Quartz, Bellandur, Bengaluru 560103'],
  ['Meghna Iyer', 'customer11@bengalurubites.in', '+91-9845011111', '14, Sadashivanagar 2nd Main, Bengaluru 560080'],
  ['Raghavendra Bhat', 'customer12@bengalurubites.in', '+91-9845011112', '29, Basavanagudi Bull Temple Road, Bengaluru 560004'],
  ['Tanvi Sharma', 'customer13@bengalurubites.in', '+91-9845011113', '91, Richmond Town Langford Road, Bengaluru 560025'],
  ['Nikhil Joshi', 'customer14@bengalurubites.in', '+91-9845011114', '44, Frazer Town Mosque Road, Bengaluru 560005'],
  ['Aishwarya Shetty', 'customer15@bengalurubites.in', '+91-9845011115', '112, JP Nagar 2nd Phase, Bengaluru 560078'],
  ['Pranav Verma', 'customer16@bengalurubites.in', '+91-9845011116', '7, Cunningham Road, Bengaluru 560052'],
  ['Sneha Murthy', 'customer17@bengalurubites.in', '+91-9845011117', '65, Banashankari 2nd Stage, Bengaluru 560070'],
  ['Varun Patil', 'customer18@bengalurubites.in', '+91-9845011118', '205, Brigade Metropolis, Mahadevapura, Bengaluru 560048'],
  ['Kavya Reddy', 'customer19@bengalurubites.in', '+91-9845011119', '33, Sarjapur Road Kaikondrahalli, Bengaluru 560035'],
  ['Harsha Venkat', 'customer20@bengalurubites.in', '+91-9845011120', '19, Rajajinagar 3rd Block, Bengaluru 560010'],
  ['Ritu Agarwal', 'customer21@bengalurubites.in', '+91-9845011121', '50, Vasanth Nagar, Bengaluru 560001'],
  ['Suhas Kamath', 'customer22@bengalurubites.in', '+91-9845011122', '81, Kalyan Nagar HRBR Layout, Bengaluru 560043'],
];

const PARTNERS_DATA = [
  ['Manjunath S', 'partner1@bengalurubites.in', '+91-9900112201', 12, 'Honda Activa 6G'],
  ['Imran Khan', 'partner2@bengalurubites.in', '+91-9900112202', 14, 'Ather 450X EV'],
  ['Suresh Babu', 'partner3@bengalurubites.in', '+91-9900112203', 16, 'TVS Jupiter'],
  ['Deepak Kumar', 'partner4@bengalurubites.in', '+91-9900112204', 18, 'Bajaj Pulsar 125'],
  ['Venkatesh R', 'partner5@bengalurubites.in', '+91-9900112205', 15, 'Suzuki Access 125'],
  ['Naveen Raj', 'partner6@bengalurubites.in', '+91-9900112206', 20, 'Hero Splendor Plus'],
];

const DAYS_14_IST = [
  { day: '2026-11-26', count: 8 },
  { day: '2026-11-27', count: 9 },
  { day: '2026-11-28', count: 12 },
  { day: '2026-11-29', count: 13 },
  { day: '2026-11-30', count: 7 },
  { day: '2026-12-01', count: 8 },
  { day: '2026-12-02', count: 9 },
  { day: '2026-12-03', count: 0 }, // Zero-order day
  { day: '2026-12-04', count: 10 },
  { day: '2026-12-05', count: 13 },
  { day: '2026-12-06', count: 12 },
  { day: '2026-12-07', count: 6 },
  { day: '2026-12-08', count: 6 },
  { day: '2026-12-09', count: 7 },
];

const HOUR_WEIGHTS = [
  { value: 9, weight: 3 },
  { value: 10, weight: 4 },
  { value: 11, weight: 6 },
  { value: 12, weight: 16 },
  { value: 13, weight: 22 },
  { value: 14, weight: 10 },
  { value: 16, weight: 4 },
  { value: 18, weight: 7 },
  { value: 19, weight: 18 },
  { value: 20, weight: 26 },
  { value: 21, weight: 16 },
  { value: 22, weight: 6 },
];

async function seedDatabase() {
  const rng = createRng(20261210);
  await connectMongo();

  try {
    await Promise.all([
      AuditLog.deleteMany({}),
      RoleApplication.deleteMany({}),
      OrderEvent.deleteMany({}),
      DeliveryAssignment.deleteMany({}),
      OrderItem.deleteMany({}),
      Order.deleteMany({}),
      MenuItem.deleteMany({}),
      StaffMembership.deleteMany({}),
      Restaurant.deleteMany({}),
      User.deleteMany({}),
    ]);

    await StaffMembership.syncIndexes();

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const baseCreatedAt = new Date('2026-11-20T06:00:00.000Z');

    const userDocs = [];
    const restaurantDocs = [];
    const membershipDocs = [];
    const menuItemDocs = [];

    // 0. Initial Platform Admin (created ONLY via seed)
    const adminId = makeId('00', 1);
    userDocs.push({
      _id: adminId,
      fullName: 'Priya Menon (Platform Admin)',
      email: 'admin@bengalurubites.in',
      phone: '+91-9845000001',
      passwordHash,
      role: 'admin',
      roles: ['admin'],
      defaultAddress: 'BengaluruBites HQ, MG Road, Bengaluru 560001',
      savedAddresses: ['BengaluruBites HQ, MG Road, Bengaluru 560001'],
      createdAt: baseCreatedAt,
    });

    // 1. Customers (indices 1..22)
    const customers = CUSTOMERS_DATA.map(([fullName, email, phone, defaultAddress], idx) => {
      const id = makeId('01', idx + 1);
      userDocs.push({
        _id: id,
        fullName,
        email,
        phone,
        passwordHash,
        role: 'customer',
        roles: ['customer'],
        defaultAddress,
        savedAddresses: [
          defaultAddress,
          'Prestige Meridian, MG Road, Bengaluru 560001',
        ],
        createdAt: baseCreatedAt,
      });
      return { id, fullName, email, defaultAddress };
    });

    // 2. Delivery Partners (indices 1..6)
    const partners = PARTNERS_DATA.map(([fullName, email, phone, avgRideMin, vehicleInfo], idx) => {
      const id = makeId('02', idx + 1);
      userDocs.push({
        _id: id,
        fullName,
        email,
        phone,
        passwordHash,
        role: 'delivery_partner',
        roles: ['delivery_partner'],
        defaultAddress: null,
        partnerProfile: {
          isAvailable: true,
          vehicleInfo,
        },
        createdAt: baseCreatedAt,
      });
      return { id, fullName, email, avgRideMin };
    });

    // 3. Restaurants, Staff, and Menu Items
    const restaurants = [];
    let dishCounter = 1;
    RESTAURANTS_DATA.forEach((r, rIdx) => {
      const restId = makeId('03', rIdx + 1);
      const staffId = makeId('04', rIdx + 1);
      const membershipId = makeId('05', rIdx + 1);

      restaurantDocs.push({
        _id: restId,
        name: r.name,
        cuisineType: r.cuisineType,
        neighborhood: r.neighborhood,
        address: r.address,
        deliveryFeePaise: r.deliveryFeePaise,
        isOpen: true,
        createdAt: baseCreatedAt,
      });

      userDocs.push({
        _id: staffId,
        fullName: r.staffName,
        email: r.staffEmail,
        phone: r.staffPhone,
        passwordHash,
        role: 'restaurant_staff',
        roles: ['restaurant_staff'],
        defaultAddress: null,
        createdAt: baseCreatedAt,
      });

      membershipDocs.push({
        _id: membershipId,
        userId: staffId,
        restaurantId: restId,
        staffRole: 'manager',
        isActive: true,
        grantedBy: adminId,
        joinedAt: baseCreatedAt,
      });

      const sellableDishes = [];
      r.dishes.forEach((d) => {
        const dishId = makeId('06', dishCounter);
        dishCounter += 1;
        const dishDoc = {
          _id: dishId,
          restaurantId: restId,
          name: d.name,
          category: d.category,
          description: d.description,
          pricePaise: d.pricePaise,
          isVeg: d.isVeg,
          isAvailable: true,
          createdAt: baseCreatedAt,
        };
        menuItemDocs.push(dishDoc);
        if (!d.unsold) {
          sellableDishes.push(dishDoc);
        }
      });

      restaurants.push({
        id: restId,
        name: r.name,
        deliveryFeePaise: r.deliveryFeePaise,
        staffId,
        prepBiasMinutes: r.prepBiasMinutes,
        weight: r.weight,
        sellableDishes,
      });
    });

    // 3b. Multi-Role & Multi-Restaurant Demo User (Customer + Restaurant Owner of Jayanagar & Malleshwaram)
    const multiRoleId = makeId('04', 99);
    userDocs.push({
      _id: multiRoleId,
      fullName: 'Vikram Shetty (Multi-Role Owner)',
      email: 'owner.multi@bengalurubites.in',
      phone: '+91-9845100999',
      passwordHash,
      role: 'restaurant_staff',
      roles: ['customer', 'restaurant_staff'],
      defaultAddress: '24, 4th Block, Jayanagar, Bengaluru 560011',
      savedAddresses: [
        '24, 4th Block, Jayanagar, Bengaluru 560011',
        '8th Cross, Sampige Road, Malleshwaram, Bengaluru 560003',
      ],
      createdAt: baseCreatedAt,
    });
    membershipDocs.push(
      {
        _id: makeId('05', 98),
        userId: multiRoleId,
        restaurantId: restaurants[2].id, // Jayanagar Tiffin Room
        staffRole: 'manager',
        isActive: true,
        grantedBy: adminId,
        joinedAt: baseCreatedAt,
      },
      {
        _id: makeId('05', 99),
        userId: multiRoleId,
        restaurantId: restaurants[3].id, // Malleshwaram Heritage Kitchen
        staffRole: 'manager',
        isActive: true,
        grantedBy: adminId,
        joinedAt: baseCreatedAt,
      }
    );

    await User.insertMany(userDocs);
    await Restaurant.insertMany(restaurantDocs);
    await StaffMembership.insertMany(membershipDocs);
    await MenuItem.insertMany(menuItemDocs);

    // 4. Orders, OrderItems, DeliveryAssignments, OrderEvents (120 orders)
    const orderDocs = [];
    const orderItemDocs = [];
    const assignmentDocs = [];
    const eventDocs = [];

    const activeStatuses = [
      'Picked Up',
      'Picked Up',
      'Ready for Pickup',
      'Ready for Pickup',
      'Preparing',
      'Preparing',
      'Preparing',
      'Accepted',
      'Accepted',
      'Placed',
      'Placed',
      'Placed',
    ];

    let orderSeq = 1;
    let itemSeq = 1;
    let assignSeq = 1;
    let eventSeq = 1;

    for (const daySpec of DAYS_14_IST) {
      for (let i = 0; i < daySpec.count; i += 1) {
        const orderId = makeId('07', orderSeq);
        const orderCode = `ORD-${1000 + orderSeq}`;

        const isFirst = orderSeq === 1;
        const customer = isFirst
          ? customers[0]
          : customers[intBetween(rng, 0, customers.length - 1)];

        const restaurant = isFirst
          ? restaurants[0]
          : pickWeighted(
              rng,
              restaurants.map((r) => ({ value: r, weight: r.weight }))
            );

        const hourIst = isFirst ? 13 : pickWeighted(rng, HOUR_WEIGHTS);
        const minuteIst = isFirst ? 15 : intBetween(rng, 0, 59);
        const secondIst = intBetween(rng, 0, 55);
        const placedAt = istToUtcDate(daySpec.day, hourIst, minuteIst, secondIst);

        const dishCount = isFirst ? 2 : intBetween(rng, 1, 3);
        const pool = [...restaurant.sellableDishes];
        const chosenDishes = [];
        for (let d = 0; d < dishCount && pool.length > 0; d += 1) {
          const pickIdx = isFirst ? 0 : intBetween(rng, 0, pool.length - 1);
          chosenDishes.push(pool.splice(pickIdx, 1)[0]);
        }

        let foodSubtotalPaise = 0;
        for (const dish of chosenDishes) {
          const qty = isFirst ? (chosenDishes.indexOf(dish) === 0 ? 2 : 1) : intBetween(rng, 1, 3);
          const lineTotalPaise = dish.pricePaise * qty;
          foodSubtotalPaise += lineTotalPaise;
          orderItemDocs.push({
            _id: makeId('08', itemSeq),
            orderId,
            menuItemId: dish._id,
            dishNameSnapshot: dish.name,
            unitPricePaise: dish.pricePaise,
            quantity: qty,
            lineTotalPaise,
          });
          itemSeq += 1;
        }

        const deliveryFeePaise = restaurant.deliveryFeePaise;
        const totalPaise = foodSubtotalPaise + deliveryFeePaise;

        const targetStatus =
          orderSeq <= 108 ? 'Delivered' : activeStatuses[orderSeq - 109];

        // Keep partner1 & partner2 free of active conflicts for demo; assign active orders to partner5 & partner6
        let partner = partners[intBetween(rng, 0, partners.length - 1)];
        if (orderSeq === 109) partner = partners[4];
        if (orderSeq === 110) partner = partners[5];
        if (orderSeq === 111) partner = partners[2];

        const tPlaced = placedAt;
        const tAccepted = new Date(tPlaced.getTime() + intBetween(rng, 2, 5) * 60000);
        const tPreparing = new Date(tAccepted.getTime() + intBetween(rng, 2, 4) * 60000);
        const tReady = new Date(
          tPreparing.getTime() + (restaurant.prepBiasMinutes + intBetween(rng, -3, 6)) * 60000
        );
        const tPickedUp = new Date(tReady.getTime() + intBetween(rng, 3, 7) * 60000);
        const tDelivered = new Date(
          tPickedUp.getTime() + (partner.avgRideMin + intBetween(rng, -2, 4)) * 60000
        );

        const stageReachedMap = {
          Placed: ['Placed'],
          Accepted: ['Placed', 'Accepted'],
          Preparing: ['Placed', 'Accepted', 'Preparing'],
          'Ready for Pickup': ['Placed', 'Accepted', 'Preparing', 'Ready for Pickup'],
          'Picked Up': ['Placed', 'Accepted', 'Preparing', 'Ready for Pickup', 'Picked Up'],
          Delivered: [
            'Placed',
            'Accepted',
            'Preparing',
            'Ready for Pickup',
            'Picked Up',
            'Delivered',
          ],
        };

        const stageTimeAndActor = {
          Placed: [tPlaced, customer.id, 'Order placed via Cash on Delivery'],
          Accepted: [tAccepted, restaurant.staffId, 'Order accepted by restaurant'],
          Preparing: [tPreparing, restaurant.staffId, 'Kitchen preparation started'],
          'Ready for Pickup': [tReady, restaurant.staffId, 'Packed and ready for pickup'],
          'Picked Up': [tPickedUp, partner.id, 'Picked up by delivery partner'],
          Delivered: [tDelivered, partner.id, 'Delivered and COD collected'],
        };

        const reached = stageReachedMap[targetStatus];
        for (const st of reached) {
          const [occurredAt, actorUserId, note] = stageTimeAndActor[st];
          eventDocs.push({
            _id: makeId('10', eventSeq),
            orderId,
            status: st,
            actorUserId,
            occurredAt,
            note,
          });
          eventSeq += 1;
        }

        const shouldAssign =
          targetStatus === 'Delivered' ||
          targetStatus === 'Picked Up' ||
          orderSeq === 111;

        if (shouldAssign) {
          assignmentDocs.push({
            _id: makeId('09', assignSeq),
            orderId,
            partnerId: partner.id,
            assignedByUserId: restaurant.staffId,
            assignedAt: new Date(tReady.getTime() - 60000),
          });
          assignSeq += 1;
        }

        orderDocs.push({
          _id: orderId,
          orderCode,
          customerId: customer.id,
          restaurantId: restaurant.id,
          deliveryAddress: customer.defaultAddress,
          foodSubtotalPaise,
          deliveryFeePaise,
          totalPaise,
          paymentMethod: 'COD',
          currentStatus: targetStatus,
          placedAt: tPlaced,
          deliveredAt: targetStatus === 'Delivered' ? tDelivered : null,
        });

        orderSeq += 1;
      }
    }

    await Order.insertMany(orderDocs);
    await OrderItem.insertMany(orderItemDocs);
    await DeliveryAssignment.insertMany(assignmentDocs);
    await OrderEvent.insertMany(eventDocs);

    // 5. Seed pending RoleApplications & initial AuditLog
    await RoleApplication.insertMany([
      {
        _id: makeId('11', 1),
        userId: customers[1].id,
        requestedRole: 'delivery_partner',
        status: 'pending',
        vehicleInfo: 'Hero Electric Optima',
        note: 'Available for Koramangala and Indiranagar dinner slots.',
        createdAt: new Date('2026-12-09T09:00:00.000Z'),
      },
      {
        _id: makeId('11', 2),
        userId: customers[2].id,
        requestedRole: 'restaurant_staff',
        status: 'pending',
        restaurantId: restaurants[4].id,
        note: 'Joining HSR Bowl & Tandoor kitchen management team.',
        createdAt: new Date('2026-12-09T10:30:00.000Z'),
      },
    ]);

    await AuditLog.create({
      _id: makeId('12', 1),
      action: 'platform_seeded',
      actorUserId: adminId,
      details: 'Initial admin, multi-role demo owner, 6 Bengaluru restaurants, and 120 orders seeded.',
      occurredAt: baseCreatedAt,
    });

    console.log('Seed completed deterministically:');
    console.log({
      users: userDocs.length,
      restaurants: restaurantDocs.length,
      staffMemberships: membershipDocs.length,
      menuItems: menuItemDocs.length,
      orders: orderDocs.length,
      orderItems: orderItemDocs.length,
      deliveryAssignments: assignmentDocs.length,
      orderEvents: eventDocs.length,
      pendingApplications: 2,
      demoPassword: DEMO_PASSWORD,
    });
  } finally {
    await disconnectMongo();
  }
}

seedDatabase().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
