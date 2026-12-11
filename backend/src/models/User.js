const mongoose = require('mongoose');
const { ROLES } = require('../utils/constants');

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ROLES, default: 'customer' },
    roles: {
      type: [String],
      enum: ROLES,
      default: ['customer'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'User must have at least one role',
      },
    },
    defaultAddress: { type: String, default: null, trim: true },
    savedAddresses: { type: [String], default: [] },
    favoriteRestaurantIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant' }],
    isSuspended: { type: Boolean, default: false, index: true },
    suspendedAt: { type: Date, default: null },
    suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    suspensionReason: { type: String, default: '' },
    partnerProfile: {
      isAvailable: { type: Boolean, default: true },
      vehicleInfo: { type: String, default: 'Two-Wheeler', trim: true },
    },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

module.exports = mongoose.model('User', userSchema);
