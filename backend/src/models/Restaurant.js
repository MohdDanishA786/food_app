const mongoose = require('mongoose');

const serviceAreaSchema = new mongoose.Schema(
  {
    locality: { type: String, required: true, trim: true },
    pincode: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{6}$/, 'PIN code must be 6 digits'],
    },
  },
  { _id: false }
);

const restaurantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    cuisineType: { type: String, required: true, trim: true },
    neighborhood: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    deliveryFeePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'deliveryFeePaise must be an integer' },
    },
    priceForTwoPaise: {
      type: Number,
      required: true,
      min: 10000,
      default: 50000,
      validate: { validator: Number.isInteger, message: 'priceForTwoPaise must be an integer' },
    },
    estimatedDeliveryMinutes: {
      type: Number,
      required: true,
      min: 10,
      default: 35,
    },
    openTimeIst: { type: String, required: true, default: '08:00' },
    closeTimeIst: { type: String, required: true, default: '23:00' },
    serviceAreas: { type: [serviceAreaSchema], default: [] },
    isOpen: { type: Boolean, default: true },
    isPaused: { type: Boolean, default: false },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

module.exports = mongoose.model('Restaurant', restaurantSchema);
