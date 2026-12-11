const mongoose = require('mongoose');
const { ORDER_STATUSES } = require('../utils/constants');

const orderSchema = new mongoose.Schema(
  {
    orderCode: { type: String, required: true, unique: true, trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    idempotencyKey: { type: String, default: null, trim: true },
    deliveryAddress: { type: String, required: true, trim: true },
    deliveryLocality: { type: String, default: '', trim: true },
    deliveryPincode: { type: String, default: '', trim: true },
    kitchenInstructions: { type: String, default: '', trim: true },
    deliveryInstructions: { type: String, default: '', trim: true },
    itemsSubtotalPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'itemsSubtotalPaise must be an integer' },
    },
    addonsTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'addonsTotalPaise must be an integer' },
    },
    foodSubtotalPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'foodSubtotalPaise must be an integer' },
    },
    deliveryFeePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'deliveryFeePaise must be an integer' },
    },
    packagingFeePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'packagingFeePaise must be an integer' },
    },
    couponCode: { type: String, default: null, trim: true },
    discountPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'discountPaise must be an integer' },
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'totalPaise must be an integer' },
    },
    paymentMethod: { type: String, required: true, enum: ['COD'], default: 'COD' },
    codCollected: { type: Boolean, default: false },
    currentStatus: { type: String, required: true, enum: ORDER_STATUSES, default: 'Placed' },
    estimatedPrepMinutes: { type: Number, default: null },
    estimatedDeliveryMinutes: { type: Number, default: 35 },
    rejectionReason: { type: String, default: '', trim: true },
    cancellationReason: { type: String, default: '', trim: true },
    placedAt: { type: Date, required: true, index: true },
    deliveredAt: { type: Date, default: null, index: true },
  },
  { versionKey: false }
);

orderSchema.index(
  { customerId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Order', orderSchema);
