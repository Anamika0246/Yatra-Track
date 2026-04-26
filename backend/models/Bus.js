const mongoose = require('mongoose');

const busSchema = new mongoose.Schema({
  isSeed: { type: Boolean, default: false },
  busNumber: { type: String, required: true, unique: true },
  city: { type: String, default: '' },
  routeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Route' },
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver' },
  currentLocation: {
    lat: Number,
    lng: Number,
    updatedAt: { type: Date, default: Date.now }
  },
  isActive: { type: Boolean, default: false }
});

module.exports = mongoose.model('Bus', busSchema);