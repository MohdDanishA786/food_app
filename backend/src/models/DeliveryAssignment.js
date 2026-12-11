const mongoose = require('mongoose');

const deliveryAssignmentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    partnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assignedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    assignedAt: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false }
);

module.exports = mongoose.model('DeliveryAssignment', deliveryAssignmentSchema);
