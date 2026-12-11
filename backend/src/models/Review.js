const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: { validator: Number.isInteger, message: 'Rating must be an integer between 1 and 5' },
    },
    comment: { type: String, default: '', trim: true, maxlength: 500 },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

module.exports = mongoose.model('Review', reviewSchema);
