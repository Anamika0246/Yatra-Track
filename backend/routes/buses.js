const router = require('express').Router();
const Bus = require('../models/Bus');
const auth = require('../middleware/auth');

// Driver updates their bus location
router.patch('/:id/location', auth, async (req, res) => {
  if (req.user?.role !== 'driver') return res.status(403).json({ msg: 'Forbidden' });
  const driverId = req.user?.driverId;
  if (!driverId) return res.status(400).json({ msg: 'Invalid token' });

  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ msg: 'Invalid lat/lng' });
  }

  const busExisting = await Bus.findById(req.params.id);
  if (!busExisting) return res.status(404).json({ msg: 'Bus not found' });
  if (busExisting.driverId && String(busExisting.driverId) !== String(driverId)) {
    return res.status(403).json({ msg: 'Forbidden' });
  }

  const bus = await Bus.findByIdAndUpdate(req.params.id, { currentLocation: { lat, lng, updatedAt: Date.now() } }, { new: true });
  res.json(bus);
});

// Passenger fetches all active buses
router.get('/active', async (req, res) => {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const query = city ? { isActive: true, city, isSeed: { $ne: true } } : { isActive: true, isSeed: { $ne: true } };
  const buses = await Bus.find(query).populate('routeId', 'routeName stops');
  res.json(buses);
});

// Fetch single bus
router.get('/:id', async (req, res) => {
  const bus = await Bus.findOne({ _id: req.params.id, isSeed: { $ne: true } })
    .populate('routeId')
    .populate('driverId', 'name phone');
  if (!bus) return res.status(404).json({ msg: 'Bus not found' });
  res.json(bus);
});

module.exports = router;