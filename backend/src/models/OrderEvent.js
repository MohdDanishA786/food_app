const mongoose = require('mongoose');
const { ORDER_STATUSES } = require('../utils/constants');

const orderEventSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    status: { type: String, required: true, enum: ORDER_STATUSES },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    occurredAt: { type: Date, required: true },
    note: { type: String, default: '', trim: true },
  },
  { versionKey: false }
);

orderEventSchema.index({ orderId: 1, status: 1 }, { unique: true });
orderEventSchema.index({ orderId: 1, occurredAt: 1 });

module.exports = mongoose.model('OrderEvent', orderEventSchema);
