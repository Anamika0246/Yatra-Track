const mongoose = require('mongoose');

const routeSchema = new mongoose.Schema({
  routeName: String,
  stops: [{ name: String, lat: Number, lng: Number, order: Number }],
  fare: Number,
  frequency: Number  
});

module.exports = mongoose.model('Route', routeSchema);