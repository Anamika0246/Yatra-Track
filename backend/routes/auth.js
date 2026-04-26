const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Driver = require('../models/Driver');

function signToken(payload) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });
}

router.post('/register', async (req, res) => {
  try {
    const { name, phone, password } = req.body;

    const normalizedPhone = String(phone || '').trim();
    const normalizedName = String(name || '').trim() || 'Passenger';
    const pwd = String(password || '');

    if (!normalizedPhone) return res.status(400).json({ msg: 'Phone is required' });
    if (!pwd || pwd.length < 4) return res.status(400).json({ msg: 'Password must be at least 4 characters' });

    const existing = await User.findOne({ phone: normalizedPhone });
    if (existing) return res.status(409).json({ msg: 'Phone already registered' });

    const hash = await bcrypt.hash(pwd, 10);
    const user = await User.create({ name: normalizedName, phone: normalizedPhone, password: hash, role: 'passenger' });

    const token = signToken({ id: user._id, role: user.role, phone: user.phone });
    res.json({ token, user: { id: user._id, name: user.name, role: user.role, phone: user.phone } });
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    const normalizedPhone = String(phone || '').trim();
    const pwd = String(password || '');
    if (!normalizedPhone || !pwd) return res.status(400).json({ msg: 'Phone and password are required' });

    const user = await User.findOne({ phone: normalizedPhone });
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ msg: 'Invalid credentials' });
    const token = signToken({ id: user._id, role: user.role, phone: user.phone });
    res.json({ token, user: { id: user._id, name: user.name, role: user.role, phone: user.phone } });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

// Driver login (hardcoded password; phone must match a verified driver)
router.post('/driver/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    const normalizedPhone = String(phone || '').trim();
    const pwd = String(password || '');
    if (!normalizedPhone || !pwd) return res.status(400).json({ msg: 'Phone and password are required' });

    const driver = await Driver.findOne({ phone: normalizedPhone, isVerified: true });
    if (!driver) return res.status(401).json({ msg: 'Invalid credentials' });

    // Preferred: per-driver password set by superadmin
    if (driver.passwordHash) {
      const ok = await bcrypt.compare(pwd, driver.passwordHash);
      if (!ok) return res.status(401).json({ msg: 'Invalid credentials' });
    } else {
      // Legacy fallback: hardcoded password for now (seeded drivers)
      const expectedPassword = process.env.DRIVER_PASSWORD || 'driver123';
      if (pwd !== expectedPassword) return res.status(401).json({ msg: 'Invalid credentials' });
    }

    const token = signToken({ role: 'driver', phone: driver.phone, driverId: driver._id.toString() });
    res.json({ token, user: { id: driver._id, name: driver.name || 'Driver', role: 'driver', phone: driver.phone } });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

module.exports = router;