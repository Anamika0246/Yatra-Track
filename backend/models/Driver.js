const mongoose = require('mongoose');

const driverSchema = new mongoose.Schema({
  name: String,
  phone: { type: String, unique: true },   
  licenseNumber: String,
  isVerified: { type: Boolean, default: false },
  assignedBus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus' }
});

module.exports = mongoose.model('Driver', driverSchema);