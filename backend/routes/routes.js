const router = require('express').Router();
const Route = require('../models/Route');
const Bus = require('../models/Bus');

router.get('/', async (req, res) => {
  const routes = await Route.find();
  res.json(routes);
});

// Simple ETA: distance / avg speed (30 km/h for small city)
router.get('/:id/eta', async (req, res) => {
  const { userLat, userLng } = req.query;
  const bus = await Bus.findOne({ routeId: req.params.id, isActive: true });
  if (!bus) return res.json({ eta: null, msg: 'No active bus on this route' });

  const toRad = d => d * Math.PI / 180;
  const R = 6371;
  const dLat = toRad(bus.currentLocation.lat - userLat);
  const dLng = toRad(bus.currentLocation.lng - userLng);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(userLat)) * Math.cos(toRad(bus.currentLocation.lat)) * Math.sin(dLng/2)**2;
  const distKm = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const etaMin = Math.round((distKm / 30) * 60);

  res.json({ eta: etaMin, distKm: distKm.toFixed(2), busId: bus._id });
});

module.exports = router;