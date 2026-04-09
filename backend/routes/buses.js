const router = require('express').Router();
const Bus = require('../models/Bus');
const auth = require('../middleware/auth');

// Driver updates their bus location
router.patch('/:id/location', auth, async (req, res) => {
  const { lat, lng } = req.body;
  const bus = await Bus.findByIdAndUpdate(
    req.params.id,
    { currentLocation: { lat, lng, updatedAt: Date.now() } },
    { new: true }
  );
  res.json(bus);
});

// Passenger fetches all active buses
router.get('/active', async (req, res) => {
  const buses = await Bus.find({ isActive: true }).populate('routeId', 'routeName stops');
  res.json(buses);
});

// Fetch single bus
router.get('/:id', async (req, res) => {
  const bus = await Bus.findById(req.params.id).populate('routeId').populate('driverId', 'name phone');
  res.json(bus);
});

module.exports = router;