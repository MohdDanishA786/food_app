const ROLES = ['customer', 'restaurant_staff', 'delivery_partner', 'admin'];

const ORDER_STATUSES = [
  'Placed',
  'Accepted',
  'Preparing',
  'Ready for Pickup',
  'Picked Up',
  'Delivered',
  'Cancelled',
  'Rejected',
];

const NEXT_STATUS = {
  Placed: 'Accepted',
  Accepted: 'Preparing',
  Preparing: 'Ready for Pickup',
  'Ready for Pickup': 'Picked Up',
  'Picked Up': 'Delivered',
  Delivered: null,
  Cancelled: null,
  Rejected: null,
};

const STAFF_TRANSITIONS = {
  Accepted: 'Placed',
  Preparing: 'Accepted',
  'Ready for Pickup': 'Preparing',
};

const PARTNER_TRANSITIONS = {
  'Picked Up': 'Ready for Pickup',
  Delivered: 'Picked Up',
};

const ASSIGNABLE_STATUSES = ['Accepted', 'Preparing', 'Ready for Pickup'];
const ACTIVE_STATUSES = ['Placed', 'Accepted', 'Preparing', 'Ready for Pickup', 'Picked Up'];
const TERMINAL_STATUSES = ['Delivered', 'Cancelled', 'Rejected'];
const PACKAGING_FEE_PAISE = 1000; // ₹10.00 restaurant packaging & tamper-seal charge

module.exports = {
  ROLES,
  ORDER_STATUSES,
  NEXT_STATUS,
  STAFF_TRANSITIONS,
  PARTNER_TRANSITIONS,
  ASSIGNABLE_STATUSES,
  ACTIVE_STATUSES,
  TERMINAL_STATUSES,
  PACKAGING_FEE_PAISE,
};
