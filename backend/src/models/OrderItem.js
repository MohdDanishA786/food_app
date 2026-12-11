const mongoose = require('mongoose');

const selectedAddonSchema = new mongoose.Schema(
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

const orderItemSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    menuItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MenuItem', required: true, index: true },
    customizationKey: { type: String, required: true, default: 'default', trim: true },
    dishNameSnapshot: { type: String, required: true, trim: true },
    selectedVariant: {
      name: { type: String, default: null, trim: true },
      priceDeltaPaise: { type: Number, default: 0 },
    },
    selectedAddons: { type: [selectedAddonSchema], default: [] },
    baseUnitPricePaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'baseUnitPricePaise must be an integer' },
    },
    addonsUnitPricePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: { validator: Number.isInteger, message: 'addonsUnitPricePaise must be an integer' },
    },
    unitPricePaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'unitPricePaise must be an integer' },
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'quantity must be an integer' },
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'lineTotalPaise must be an integer' },
    },
  },
  { versionKey: false }
);

orderItemSchema.index({ orderId: 1, menuItemId: 1, customizationKey: 1 }, { unique: true });

module.exports = mongoose.model('OrderItem', orderItemSchema);
