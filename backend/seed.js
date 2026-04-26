require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const connectDB = require('./config/db');

const User = require('./models/User');
const Driver = require('./models/Driver');
const Bus = require('./models/Bus');
const Route = require('./models/Route');

const seed = async () => {
  await connectDB();

  // Clear existing
  await Promise.all([
    User.deleteMany(),
    Driver.deleteMany(),
    Bus.deleteMany(),
    Route.deleteMany()
  ]);
  console.log('Cleared existing data');

  // Routes
  const route1 = await Route.create({
    isSeed: true,
    city: 'Lucknow',
    routeName: 'Route 1 - City Center to Railway Station',
    stops: [
      { name: 'City Center', lat: 26.8467, lng: 80.9462, order: 1 },
      { name: 'Hazratganj',  lat: 26.8501, lng: 80.9493, order: 2 },
      { name: 'Charbagh',    lat: 26.8281, lng: 80.9125, order: 3 },
      { name: 'Railway Station', lat: 26.8269, lng: 80.9100, order: 4 }
    ],
    fare: 15,
    frequency: 20
  });

  const route2 = await Route.create({
    isSeed: true,
    city: 'Lucknow',
    routeName: 'Route 2 - Bus Stand to University',
    stops: [
      { name: 'Bus Stand',   lat: 26.8350, lng: 80.9200, order: 1 },
      { name: 'Aminabad',    lat: 26.8400, lng: 80.9300, order: 2 },
      { name: 'University',  lat: 26.9124, lng: 80.9956, order: 3 }
    ],
    fare: 20,
    frequency: 30
  });

  console.log('Routes created');

  // Admin user
  const adminPass = await bcrypt.hash('admin123', 10);
  await User.create({
    name: 'Admin',
    phone: '9999999999',
    password: adminPass,
    role: 'admin'
  });

  // Driver users
  const driverPass = await bcrypt.hash('driver123', 10);
  const driverUser1 = await User.create({ name: 'Ramesh Kumar', phone: '9876543210', password: driverPass, role: 'driver' });
  const driverUser2 = await User.create({ name: 'Suresh Singh', phone: '9876543211', password: driverPass, role: 'driver' });

  // Passenger
  const passPass = await bcrypt.hash('pass123', 10);
  await User.create({ name: 'Test Passenger', phone: '9123456789', password: passPass, role: 'passenger' });

  console.log('Users created');

  // Drivers
  const driver1 = await Driver.create({
    isSeed: true,
    name: 'Ramesh Kumar',
    phone: '9876543210',
    licenseNumber: 'UP-1234567',
    passwordHash: driverPass,
    isVerified: true
  });

  const driver2 = await Driver.create({
    isSeed: true,
    name: 'Suresh Singh',
    phone: '9876543211',
    licenseNumber: 'UP-7654321',
    passwordHash: driverPass,
    isVerified: true
  });

  console.log('Drivers created');

  // Buses with starting GPS positions
  const bus1 = await Bus.create({
    isSeed: true,
    busNumber: 'UP32-1001',
    city: 'Lucknow',
    routeId: route1._id,
    driverId: driver1._id,
    currentLocation: { lat: 26.8467, lng: 80.9462 },
    isActive: true
  });

  const bus2 = await Bus.create({
    isSeed: true,
    busNumber: 'UP32-1002',
    city: 'Lucknow',
    routeId: route2._id,
    driverId: driver2._id,
    currentLocation: { lat: 26.8350, lng: 80.9200 },
    isActive: true
  });

  // Link buses back to drivers
  await Driver.findByIdAndUpdate(driver1._id, { assignedBus: bus1._id });
  await Driver.findByIdAndUpdate(driver2._id, { assignedBus: bus2._id });

  console.log('Buses created');
  console.log('\n--- Seed complete ---');
  console.log('Admin login:     9999999999 / admin123');
  console.log('Driver 1 login:  9876543210 / driver123');
  console.log('Driver 2 login:  9876543211 / driver123');
  console.log('Passenger login: 9123456789 / pass123');
  console.log('Bus 1 ID:', bus1._id.toString());
  console.log('Bus 2 ID:', bus2._id.toString());

  process.exit(0);
};

seed().catch(err => { console.error(err); process.exit(1); });