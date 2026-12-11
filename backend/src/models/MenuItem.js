const mongoose = require('mongoose');

const variantOptionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    priceDeltaPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'priceDeltaPaise must be an integer' },
    },
  },
  { _id: false }
);

const addonOptionSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    pricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'pricePaise must be an integer' },
    },
  },
  { _id: false }
);

const menuItemSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    pricePaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'pricePaise must be a positive integer' },
    },
    isVeg: { type: Boolean, required: true, default: true },
    isAvailable: { type: Boolean, required: true, default: true },
    variants: { type: [variantOptionSchema], default: [] },
    addons: { type: [addonOptionSchema], default: [] },
    createdAt: { type: Date, default: () => new Date() },
  },
  { versionKey: false }
);

menuItemSchema.index({ restaurantId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('MenuItem', menuItemSchema);
