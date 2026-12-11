const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true, index: true },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    targetUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    targetOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
    targetRestaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', default: null },
    details: { type: String, required: true, trim: true },
    occurredAt: { type: Date, default: () => new Date(), index: true },
  },
  { versionKey: false }
);

module.exports = mongoose.model('AuditLog', auditLogSchema);
