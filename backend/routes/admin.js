const router = require('express').Router();
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const bcrypt = require('bcryptjs');

const Driver = require('../models/Driver');
const Bus = require('../models/Bus');
const Route = require('../models/Route');

router.use(auth);
router.use(requireRole('admin'));

async function resolveBusByIdOrNumber(busRefRaw) {
  const ref = String(busRefRaw || '').trim();
  if (!ref) return null;
  if (mongoose.Types.ObjectId.isValid(ref)) {
    return await Bus.findById(ref);
  }
  return await Bus.findOne({ busNumber: ref });
}

// ROUTES
router.get('/routes', async (req, res) => {
  const routes = await Route.find({ isSeed: { $ne: true } }).sort({ routeName: 1 });
  res.json(routes);
});

router.post('/routes', async (req, res) => {
  try {
    const { city = '', routeName, stops = [], fare = 0, frequency = 0 } = req.body || {};
    if (!String(routeName || '').trim()) return res.status(400).json({ msg: 'routeName is required' });
    const route = await Route.create({
      city: String(city || '').trim(),
      routeName: String(routeName).trim(),
      stops: Array.isArray(stops) ? stops : [],
      fare: Number(fare) || 0,
      frequency: Number(frequency) || 0,
    });
    res.status(201).json(route);
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

router.patch('/routes/:id', async (req, res) => {
  try {
    const patch = {};
    if (req.body?.city !== undefined) patch.city = String(req.body.city || '').trim();
    if (req.body?.routeName !== undefined) patch.routeName = String(req.body.routeName || '').trim();
    if (req.body?.stops !== undefined) patch.stops = Array.isArray(req.body.stops) ? req.body.stops : [];
    if (req.body?.fare !== undefined) patch.fare = Number(req.body.fare) || 0;
    if (req.body?.frequency !== undefined) patch.frequency = Number(req.body.frequency) || 0;

    const route = await Route.findByIdAndUpdate(req.params.id, patch, { new: true });
    if (!route) return res.status(404).json({ msg: 'Route not found' });
    res.json(route);
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

// BUSES
router.get('/buses', async (req, res) => {
  const buses = await Bus.find({ isSeed: { $ne: true } })
    .populate('routeId', 'routeName city')
    .populate('driverId', 'name phone');
  res.json(buses);
});

router.post('/buses', async (req, res) => {
  try {
    const { busNumber, routeId = null, city = '' } = req.body || {};
    if (!String(busNumber || '').trim()) return res.status(400).json({ msg: 'busNumber is required' });

    const bus = await Bus.create({
      busNumber: String(busNumber).trim(),
      routeId: routeId || undefined,
      city: String(city || '').trim(),
      isActive: false,
    });

    res.status(201).json(bus);
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

router.patch('/buses/:id', async (req, res) => {
  try {
    const patch = {};
    if (req.body?.routeId !== undefined) patch.routeId = req.body.routeId || undefined;
    if (req.body?.city !== undefined) patch.city = String(req.body.city || '').trim();
    if (req.body?.isActive !== undefined) patch.isActive = !!req.body.isActive;

    const bus = await Bus.findByIdAndUpdate(req.params.id, patch, { new: true });
    if (!bus) return res.status(404).json({ msg: 'Bus not found' });
    res.json(bus);
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

// DRIVERS
router.get('/drivers', async (req, res) => {
  const drivers = await Driver.find({ isSeed: { $ne: true } }).populate('assignedBus', 'busNumber routeId city');
  res.json(drivers);
});

router.post('/drivers', async (req, res) => {
  try {
    const { name, phone, licenseNumber = '', isVerified = true, password } = req.body || {};

    const normalizedPhone = String(phone || '').trim();
    const pwd = String(password || '');
    if (!String(name || '').trim()) return res.status(400).json({ msg: 'name is required' });
    if (!normalizedPhone) return res.status(400).json({ msg: 'phone is required' });
    if (!pwd || pwd.length < 4) return res.status(400).json({ msg: 'password must be at least 4 characters' });

    const passwordHash = await bcrypt.hash(pwd, 10);

    const driver = await Driver.create({
      name: String(name).trim(),
      phone: normalizedPhone,
      licenseNumber: String(licenseNumber || '').trim(),
      passwordHash,
      isVerified: !!isVerified,
    });

    res.status(201).json(driver);
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

// Assign bus to driver by phone (for easier admin UX)
// IMPORTANT: keep this above `/drivers/:id` so it doesn't get treated as an ObjectId.
router.patch('/drivers/assign-bus-by-phone', async (req, res) => {
  try {
    const driverPhone = String(req.body?.phone || '').trim();
    const busRef = String(req.body?.busId || req.body?.busNumber || '').trim();
    if (!driverPhone) return res.status(400).json({ msg: 'phone is required' });
    if (!busRef) return res.status(400).json({ msg: 'busId (or busNumber) is required' });

    const driver = await Driver.findOne({ phone: driverPhone });
    if (!driver) return res.status(404).json({ msg: 'Driver not found' });
    if (driver.isSeed) return res.status(400).json({ msg: 'Cannot assign bus for seeded driver' });

    const bus = await resolveBusByIdOrNumber(busRef);
    if (!bus) return res.status(404).json({ msg: 'Bus not found' });
    if (bus.isSeed) return res.status(400).json({ msg: 'Cannot assign seeded bus' });

    driver.assignedBus = bus._id;
    await driver.save();

    bus.driverId = driver._id;
    await bus.save();

    const updated = await Driver.findById(driver._id).populate('assignedBus', 'busNumber routeId city');
    res.json({ msg: 'Assigned', driver: updated });
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

router.patch('/drivers/:id', async (req, res) => {
  try {
    const patch = {};
    if (req.body?.name !== undefined) patch.name = String(req.body.name || '').trim();
    if (req.body?.phone !== undefined) patch.phone = String(req.body.phone || '').trim();
    if (req.body?.licenseNumber !== undefined) patch.licenseNumber = String(req.body.licenseNumber || '').trim();
    if (req.body?.isVerified !== undefined) patch.isVerified = !!req.body.isVerified;

    const driver = await Driver.findByIdAndUpdate(req.params.id, patch, { new: true });
    if (!driver) return res.status(404).json({ msg: 'Driver not found' });
    res.json(driver);
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

router.patch('/drivers/:id/assign-bus', async (req, res) => {
  try {
    const busRef = String(req.body?.busId || req.body?.busNumber || '').trim();
    if (!busRef) return res.status(400).json({ msg: 'busId (or busNumber) is required' });

    const driver = await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ msg: 'Driver not found' });
    if (driver.isSeed) return res.status(400).json({ msg: 'Cannot assign bus for seeded driver' });

    const bus = await resolveBusByIdOrNumber(busRef);
    if (!bus) return res.status(404).json({ msg: 'Bus not found' });
    if (bus.isSeed) return res.status(400).json({ msg: 'Cannot assign seeded bus' });

    driver.assignedBus = bus._id;
    await driver.save();

    bus.driverId = driver._id;
    await bus.save();

    const updated = await Driver.findById(driver._id).populate('assignedBus', 'busNumber routeId city');
    res.json({ msg: 'Assigned', driver: updated });
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

module.exports = router;
