const router = require('express').Router();
const Driver = require('../models/Driver');
const Bus = require('../models/Bus');
const auth = require('../middleware/auth');

// Get driver profile + assigned bus
router.get('/me', auth, async (req, res) => {
  try {
    if (req.user?.role !== 'driver') return res.status(403).json({ msg: 'Forbidden' });
    if (!req.user?.phone) return res.status(400).json({ msg: 'Invalid token' });
    const driver = await Driver.findOne({ phone: req.user.phone }).populate('assignedBus');
    if (!driver) return res.status(404).json({ msg: 'Driver not found' });
    res.json(driver);
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// List buses a driver can select (unassigned or already assigned to them)
router.get('/buses', auth, async (req, res) => {
  try {
    if (req.user?.role !== 'driver') return res.status(403).json({ msg: 'Forbidden' });
    const driverId = req.user?.driverId;
    if (!driverId) return res.status(400).json({ msg: 'Invalid token' });

    const buses = await Bus.find({ $or: [{ driverId: null }, { driverId }] })
      .populate('routeId', 'routeName city')
      .sort({ busNumber: 1 });
    res.json(buses);
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// Start shift — mark bus active
router.patch('/shift/start', auth, async (req, res) => {
  try {
    if (req.user?.role !== 'driver') return res.status(403).json({ msg: 'Forbidden' });
    if (!req.user?.phone) return res.status(400).json({ msg: 'Invalid token' });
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

// Driver selects a bus (sets assignment). Bus must be unassigned or already assigned to this driver.
router.patch('/select-bus', auth, async (req, res) => {
  try {
    if (req.user?.role !== 'driver') return res.status(403).json({ msg: 'Forbidden' });
    if (!req.user?.phone) return res.status(400).json({ msg: 'Invalid token' });

    const busId = String(req.body?.busId || '').trim();
    if (!busId) return res.status(400).json({ msg: 'busId is required' });

    const driver = await Driver.findOne({ phone: req.user.phone });
    if (!driver) return res.status(404).json({ msg: 'Driver not found' });

    const bus = await Bus.findById(busId);
    if (!bus) return res.status(404).json({ msg: 'Bus not found' });

    if (bus.driverId && String(bus.driverId) !== String(driver._id)) {
      return res.status(409).json({ msg: 'Bus is already assigned to another driver' });
    }

    driver.assignedBus = bus._id;
    await driver.save();

    bus.driverId = driver._id;
    await bus.save();

    const updated = await Driver.findById(driver._id).populate('assignedBus', 'busNumber routeId city');
    res.json({ msg: 'Bus selected', driver: updated });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// End shift — mark bus inactive, clear location
router.patch('/shift/end', auth, async (req, res) => {
  try {
    if (req.user?.role !== 'driver') return res.status(403).json({ msg: 'Forbidden' });
    if (!req.user?.phone) return res.status(400).json({ msg: 'Invalid token' });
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