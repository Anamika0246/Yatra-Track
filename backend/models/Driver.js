const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema({
  isSeed: { type: Boolean, default: false },
  name: String,
  phone: { type: String, unique: true },   
  licenseNumber: String,
  passwordHash: { type: String, default: '' },
  isVerified: { type: Boolean, default: false },
  assignedBus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus' }
});

module.exports = mongoose.model('Driver', driverSchema);