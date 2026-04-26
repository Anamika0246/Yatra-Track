require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const Bus = require('./models/Bus');
const jwt = require('jsonwebtoken');

const PORT = Number(process.env.PORT) || 5000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

connectDB();
app.use(cors());
app.use(express.json());

app.use('/api/auth', require('./routes/auth'));
app.use('/api/buses', require('./routes/buses'));
app.use('/api/routes', require('./routes/routes'));
app.use('/api/drivers', require('./routes/drivers'));
app.use('/api/journey', require('./routes/journey'));
app.use('/api/admin', require('./routes/admin'));

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Passenger joins a room for a specific bus
  socket.on('join-bus', (busId) => {
    socket.join(busId);
    console.log(`Socket ${socket.id} joined bus room: ${busId}`);
  });

  // Driver sends GPS update
  socket.on('update-location', async ({ busId, lat, lng, token }) => {
    try {
      if (!token) throw new Error('Missing token');
      if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not configured');
      const decoded = jwt.verify(String(token), process.env.JWT_SECRET);
      if (!decoded || decoded.role !== 'driver') throw new Error('Unauthorized');
      if (!decoded.driverId) throw new Error('Unauthorized');

      const bus = await Bus.findById(busId);
      if (!bus) throw new Error('Bus not found');
      if (bus.driverId && String(bus.driverId) !== String(decoded.driverId)) throw new Error('Forbidden');

      await Bus.findByIdAndUpdate(busId, { currentLocation: { lat, lng, updatedAt: Date.now() } });
      // Broadcast to all passengers watching this bus
      io.to(busId).emit('bus-location-update', { busId, lat, lng, updatedAt: Date.now() });
    } catch (err) {
      socket.emit('error', { msg: err.message });
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));