const router = require('express').Router();
const Route = require('../models/Route');
const Bus = require('../models/Bus');

router.get('/', async (req, res) => {
  const routes = await Route.find({ isSeed: { $ne: true } });
  res.json(routes);
});

function toRad(d) {
  return (d * Math.PI) / 180;
}

function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function etaMinutesFromDistanceKm(distKm, avgKmph) {
  if (!Number.isFinite(distKm) || distKm < 0) return null;
  if (distKm <= 0.05) return 0;
  return Math.max(1, Math.ceil((distKm / avgKmph) * 60));
}

// Simple ETA: distance / avg speed (30 km/h for small city)
router.get('/:id/eta', async (req, res) => {
  const avgSpeedKmph = 30;

  const userLat = Number(req.query.userLat);
  const userLng = Number(req.query.userLng);
  const pickupOrder = req.query.pickupOrder !== undefined ? Number(req.query.pickupOrder) : null;

  if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
    return res.status(400).json({ eta: null, msg: 'Invalid userLat/userLng' });
  }

  const bus = await Bus.findOne({ routeId: req.params.id, isActive: true, isSeed: { $ne: true } });
  if (!bus) return res.json({ eta: null, msg: 'No active bus on this route' });
  if (!bus.currentLocation || !Number.isFinite(bus.currentLocation.lat) || !Number.isFinite(bus.currentLocation.lng)) {
    return res.json({ eta: null, msg: 'Bus location unavailable' });
  }

  // Default: straight-line ETA to user's point
  let distKm = haversineKm(bus.currentLocation.lat, bus.currentLocation.lng, userLat, userLng);

  // Optional: along-route distance to a pickup stop order
  if (pickupOrder !== null && Number.isFinite(pickupOrder)) {
    const route = await Route.findOne({ _id: req.params.id, isSeed: { $ne: true } });
    const stops = (route?.stops || []).slice().sort((a, b) => a.order - b.order);
    const pickupIdx = stops.findIndex((s) => s.order === pickupOrder);

    if (pickupIdx >= 0 && stops.length >= 2) {
      // Find nearest stop to bus
      let nearestIdx = 0;
      let best = Infinity;
      for (let i = 0; i < stops.length; i++) {
        const d = haversineKm(bus.currentLocation.lat, bus.currentLocation.lng, stops[i].lat, stops[i].lng);
        if (d < best) {
          best = d;
          nearestIdx = i;
        }
      }

      // Distance from bus to nearest stop + along stops to pickup
      let along = best;
      if (nearestIdx <= pickupIdx) {
        for (let i = nearestIdx; i < pickupIdx; i++) {
          along += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
        }
      } else {
        // If bus is past pickup, assume it continues forward to end and wraps.
        for (let i = nearestIdx; i < stops.length - 1; i++) {
          along += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
        }
        for (let i = 0; i < pickupIdx; i++) {
          along += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
        }
      }
      distKm = along;
    }
  }

  const eta = etaMinutesFromDistanceKm(distKm, avgSpeedKmph);
  return res.json({ eta, distKm: distKm.toFixed(2), busId: bus._id });
});

module.exports = router;