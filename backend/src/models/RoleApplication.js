const mongoose = require('mongoose');

const roleApplicationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    requestedRole: {
      type: String,
      required: true,
      enum: ['restaurant_staff', 'delivery_partner'],
    },
    status: {
      type: String,
      required: true,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', default: null },
    proposedRestaurant: {
      name: { type: String, default: '', trim: true },
      cuisineType: { type: String, default: '', trim: true },
      neighborhood: { type: String, default: '', trim: true },
      address: { type: String, default: '', trim: true },
      deliveryFeePaise: { type: Number, default: 3000 },
    },
    vehicleInfo: { type: String, default: '', trim: true },
    note: { type: String, default: '', trim: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: '', trim: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

module.exports = mongoose.model('RoleApplication', roleApplicationSchema);
