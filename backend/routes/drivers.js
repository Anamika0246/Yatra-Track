const router = require('express').Router();
const Driver = require('../models/Driver');
const Bus = require('../models/Bus');
const auth = require('../middleware/auth');

// Get driver profile + assigned bus
router.get('/me', auth, async (req, res) => {
  try {
    const driver = await Driver.findOne({ phone: req.user.phone }).populate('assignedBus');
    if (!driver) return res.status(404).json({ msg: 'Driver not found' });
    res.json(driver);
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// Start shift — mark bus active
router.patch('/shift/start', auth, async (req, res) => {
  try {
    const driver = await Driver.findOne({ phone: req.user.phone });
    if (!driver?.assignedBus) return res.status(400).json({ msg: 'No bus assigned' });

    const bus = await Bus.findByIdAndUpdate(
      driver.assignedBus,
      { isActive: true },
      { new: true }
    );
    res.json({ msg: 'Shift started', bus });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// End shift — mark bus inactive, clear location
router.patch('/shift/end', auth, async (req, res) => {
  try {
    const driver = await Driver.findOne({ phone: req.user.phone });
    if (!driver?.assignedBus) return res.status(400).json({ msg: 'No bus assigned' });

    const bus = await Bus.findByIdAndUpdate(
      driver.assignedBus,
      { isActive: false, currentLocation: { lat: null, lng: null } },
      { new: true }
    );
    res.json({ msg: 'Shift ended', bus });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// Get all verified drivers (admin use)
router.get('/', auth, async (req, res) => {
  try {
    const drivers = await Driver.find({ isVerified: true }).populate('assignedBus', 'busNumber routeId');
    res.json(drivers);
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

module.exports = router;