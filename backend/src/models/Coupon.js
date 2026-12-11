const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '', trim: true },
    discountType: { type: String, required: true, enum: ['flat', 'percent'] },
    discountValue: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'discountValue must be a positive integer' },
    },
    maxDiscountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'maxDiscountPaise must be an integer' },
    },
    minOrderPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'minOrderPaise must be an integer' },
    },
    maxUsesPerUser: { type: Number, required: true, min: 1, default: 2 },
    expiresAt: { type: Date, required: true },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

module.exports = mongoose.model('Coupon', couponSchema);
