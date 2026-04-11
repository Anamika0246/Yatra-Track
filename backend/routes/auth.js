const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

router.post('/register', async (req, res) => {
  try {
    const { name, phone, password, role } = req.body;
    const hash = await bcrypt.hash(password, 10);
    const user = await User.create({ name, phone, password: hash, role });
    const token = jwt.sign(
  { id: user._id, role: user.role, phone: user.phone },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
);
    res.json({ token, user: { id: user._id, name, role } });
  } catch (err) {
    res.status(400).json({ msg: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { phone, password } = req.body;
    const user = await User.findOne({ phone });
    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(401).json({ msg: 'Invalid credentials' });
    const token = jwt.sign(
      { id: user._id, role: user.role, phone: user.phone },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({ token, user: { id: user._id, name: user.name, role: user.role, phone: user.phone } });
  } catch (err) {
    res.status(500).json({ msg: err.message });
  }
});

module.exports = router;