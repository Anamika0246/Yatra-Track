const router = require('express').Router();
const Bus = require('../models/Bus');
const Route = require('../models/Route');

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

function sortedStops(route) {
  return (route?.stops || []).slice().sort((a, b) => a.order - b.order);
}

function routeTotalDistanceKm(stops) {
  if (!Array.isArray(stops) || stops.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    sum += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
  }
  return sum;
}

function segmentDistanceKm(stops, pickupOrder, dropOrder) {
  if (!Array.isArray(stops) || stops.length < 2) return 0;
  const pIdx = stops.findIndex((s) => s.order === pickupOrder);
  const dIdx = stops.findIndex((s) => s.order === dropOrder);
  if (pIdx < 0 || dIdx < 0 || dIdx <= pIdx) return 0;
  let sum = 0;
  for (let i = pIdx; i < dIdx; i++) {
    sum += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
  }
  return sum;
}

function approxFare(route, segmentKm, totalKm) {
  if (Number.isFinite(route?.fare) && route.fare > 0 && Number.isFinite(totalKm) && totalKm > 0) {
    const scaled = (route.fare * segmentKm) / totalKm;
    return Math.max(5, Math.round(scaled));
  }
  const farePerKm = Number.isFinite(route?.farePerKm) ? route.farePerKm : 2;
  return Math.max(5, Math.round(segmentKm * farePerKm));
}

function busDistanceToPickupKm(bus, stops, pickupOrder) {
  if (!bus?.currentLocation || !Number.isFinite(bus.currentLocation.lat) || !Number.isFinite(bus.currentLocation.lng)) {
    return null;
  }
  if (!Array.isArray(stops) || stops.length === 0) return null;

  const pickupIdx = stops.findIndex((s) => s.order === pickupOrder);
  if (pickupIdx < 0) return null;

  // Find nearest stop to bus (straight-line)
  let nearestIdx = 0;
  let best = Infinity;
  for (let i = 0; i < stops.length; i++) {
    const d = haversineKm(bus.currentLocation.lat, bus.currentLocation.lng, stops[i].lat, stops[i].lng);
    if (d < best) {
      best = d;
      nearestIdx = i;
    }
  }

  // Approximate: distance from bus -> nearest stop + along-route to pickup
  let along = best;
  if (nearestIdx <= pickupIdx) {
    for (let i = nearestIdx; i < pickupIdx; i++) {
      along += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
    }
  } else {
    // wrap
    for (let i = nearestIdx; i < stops.length - 1; i++) {
      along += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
    }
    for (let i = 0; i < pickupIdx; i++) {
      along += haversineKm(stops[i].lat, stops[i].lng, stops[i + 1].lat, stops[i + 1].lng);
    }
  }

  return along;
}

// Journey options for a chosen route (pickup/drop by stop order)
// Returns all active buses on that route with ETA to pickup @ 30 km/h + approx fare.
router.get('/options', async (req, res) => {
  const avgSpeedKmph = 30;

  const routeId = String(req.query.routeId || '').trim();
  const pickupOrder = Number(req.query.pickupOrder);
  const dropOrder = Number(req.query.dropOrder);

  if (!routeId) return res.status(400).json({ msg: 'routeId is required' });
  if (!Number.isFinite(pickupOrder) || !Number.isFinite(dropOrder)) {
    return res.status(400).json({ msg: 'pickupOrder and dropOrder are required' });
  }

  const route = await Route.findOne({ _id: routeId, isSeed: { $ne: true } });
  if (!route) return res.status(404).json({ msg: 'Route not found' });

  const stops = sortedStops(route);
  const segmentKm = segmentDistanceKm(stops, pickupOrder, dropOrder);
  const totalKm = routeTotalDistanceKm(stops);
  const fare = approxFare(route, segmentKm, totalKm);

  const activeBuses = await Bus.find({ routeId, isActive: true, isSeed: { $ne: true } }).select(
    'busNumber currentLocation isActive routeId'
  );

  const buses = activeBuses
    .map((b) => {
      const distKm = busDistanceToPickupKm(b, stops, pickupOrder);
      const etaMin = distKm === null ? null : etaMinutesFromDistanceKm(distKm, avgSpeedKmph);
      return {
        busId: b._id,
        busNumber: b.busNumber,
        etaMin,
        distToPickupKm: distKm === null ? null : Number(distKm.toFixed(2)),
        lastUpdatedAt: b.currentLocation?.updatedAt || null,
      };
    })
    .sort((a, b) => {
      if (a.etaMin === null && b.etaMin === null) return 0;
      if (a.etaMin === null) return 1;
      if (b.etaMin === null) return -1;
      return a.etaMin - b.etaMin;
    });

  res.json({
    routeId: route._id,
    routeName: route.routeName,
    pickupOrder,
    dropOrder,
    avgSpeedKmph,
    segmentKm: Number(segmentKm.toFixed(2)),
    fare,
    buses,
  });
});

module.exports = router;
