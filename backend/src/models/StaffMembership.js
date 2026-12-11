const mongoose = require('mongoose');

const staffMembershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    staffRole: { type: String, required: true, enum: ['manager', 'kitchen_staff'], default: 'manager' },
    isActive: { type: Boolean, default: true, index: true },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedAt: { type: Date, default: null },
    joinedAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

staffMembershipSchema.index({ userId: 1, restaurantId: 1 }, { unique: true });

module.exports = mongoose.model('StaffMembership', staffMembershipSchema);
