import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { Helper } from '../database/models.js';
import { getMongoStatus } from '../database/mongodb.js';
import {
  isValidCoordinatePair,
  calculateDistanceKm,
  fetchOverpassVetFacilities,
  fetchDrivingRoute
} from '../services/geoService.js';
import { optionalAuth } from '../middleware/auth.js';

const router = express.Router();

function matchesCategory(helper, typeFilter) {
  if (!typeFilter || typeFilter === 'All') return true;
  const target = typeFilter.toLowerCase();
  if ((helper.type || '').toLowerCase() === target) return true;
  if ((helper.category || '').toLowerCase().includes(target)) return true;
  if (Array.isArray(helper.categories)) {
    return helper.categories.some(c => c.toLowerCase() === target);
  }
  return false;
}

function matchesCity(helper, cityQuery) {
  if (!cityQuery || !cityQuery.trim()) return true;
  const q = cityQuery.trim().toLowerCase();
  return (
    (helper.city || '').toLowerCase().includes(q) ||
    (helper.state || '').toLowerCase().includes(q) ||
    (helper.area || '').toLowerCase().includes(q) ||
    (helper.address || '').toLowerCase().includes(q) ||
    (helper.pincode || '').toLowerCase().includes(q)
  );
}

function normalizeDbHelper(h, userLat, userLng) {
  const hLat = parseFloat(h.lat);
  const hLng = parseFloat(h.lng);
  if (!isValidCoordinatePair(hLat, hLng)) return null;
  const dist = calculateDistanceKm(userLat, userLng, hLat, hLng);
  if (dist === null) return null;

  return {
    id: h.id,
    name: h.name,
    category: h.role || h.type,
    role: h.role || h.type,
    type: h.type,
    categories: h.categories || [h.type],
    latitude: hLat,
    longitude: hLng,
    lat: hLat,
    lng: hLng,
    address: h.address || '',
    city: h.city || '',
    state: h.state || '',
    pincode: h.pincode || '',
    phone: h.phoneVerified && h.phone ? h.phone : '',
    phoneVerified: Boolean(h.phoneVerified && h.phone),
    website: h.website || '',
    operatingHours: h.hoursVerified ? h.operatingHours : '',
    hoursVerified: Boolean(h.hoursVerified),
    available247: Boolean(h.available247 && h.hoursVerified),
    services: Array.isArray(h.services) ? h.services : [],
    source: h.source || 'PawsCare Verified Directory',
    verificationStatus: h.isVerified ? 'Verified' : 'Unverified',
    isVerified: Boolean(h.isVerified),
    isActive: h.isActive !== false,
    distanceKm: dist
  };
}

// GET /api/helpers/nearby?lat=...&lng=...&radius=10000&category=All
router.get('/nearby', async (req, res) => {
  try {
    const userLat = parseFloat(req.query.lat);
    const userLng = parseFloat(req.query.lng);

    if (!isValidCoordinatePair(userLat, userLng)) {
      return res.status(400).json({
        success: false,
        message: 'Valid latitude and longitude coordinates are required.',
        facilities: []
      });
    }

    const rawRadiusMeters = parseFloat(req.query.radius);
    const radiusMeters = Number.isFinite(rawRadiusMeters)
      ? Math.min(Math.max(rawRadiusMeters, 500), 50000)
      : 10000;
    const radiusKm = Math.round((radiusMeters / 1000) * 100) / 100;
    const category = (req.query.category || 'All').trim();

    // 1. Check active verified DB helpers strictly within radiusKm
    const db = readDb();
    let dbRecords = [];
    const mongoStatus = getMongoStatus();
    if (mongoStatus.connected) {
      try {
        const docs = await Helper.find({
          isActive: { $ne: false },
          location: {
            $near: {
              $geometry: { type: 'Point', coordinates: [userLng, userLat] },
              $maxDistance: radiusMeters
            }
          }
        }).lean();
        dbRecords = (docs || []).map(d => ({ ...d, _id: undefined, __v: undefined }));
      } catch {
        dbRecords = (db.helpers || []).filter(h => h.isActive !== false);
      }
    } else {
      dbRecords = (db.helpers || []).filter(h => h.isActive !== false);
    }

    const nearbyVerified = dbRecords
      .map(h => normalizeDbHelper(h, userLat, userLng))
      .filter(Boolean)
      .filter(h => h.distanceKm <= radiusKm)
      .filter(h => matchesCategory(h, category));

    // 2. Query OpenStreetMap Overpass API dynamically around user's exact coordinates
    const osmResult = await fetchOverpassVetFacilities(userLat, userLng, radiusKm);
    const nearbyOsm = (osmResult.facilities || [])
      .filter(f => f.distanceKm !== null && f.distanceKm <= radiusKm)
      .filter(f => matchesCategory(f, category));

    // If Overpass failed and we have no verified records within this radius, report service unavailability clearly
    if (!osmResult.serviceAvailable && nearbyVerified.length === 0) {
      return res.status(503).json({
        success: false,
        message: 'Nearby facility service is temporarily unavailable',
        details: osmResult.warning || null,
        facilities: [],
        meta: {
          lat: userLat,
          lng: userLng,
          radiusMeters,
          radiusKm,
          category,
          total: 0,
          serviceAvailable: false
        }
      });
    }

    // 3. Deduplicate: keep verified DB entry if an OSM facility is within 120m or shares normalized name within 500m
    const merged = [...nearbyVerified];
    for (const osmItem of nearbyOsm) {
      const osmName = osmItem.name.toLowerCase();
      const isDuplicate = merged.some(existing => {
        const d = calculateDistanceKm(existing.latitude, existing.longitude, osmItem.latitude, osmItem.longitude);
        if (d !== null && d < 0.12) return true;
        const exName = existing.name.toLowerCase();
        if (d !== null && d < 0.5 && (exName.includes(osmName) || osmName.includes(exName))) return true;
        return false;
      });
      if (!isDuplicate) {
        merged.push(osmItem);
      }
    }

    // Strictly enforce radius & sort ascending by nearest distance
    const facilities = merged
      .filter(f => f.distanceKm !== null && f.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return res.json({
      success: true,
      facilities,
      meta: {
        lat: userLat,
        lng: userLng,
        radiusMeters,
        radiusKm,
        category,
        total: facilities.length,
        serviceAvailable: true,
        warning: osmResult.warning || null
      }
    });
  } catch (err) {
    console.error('Nearby facilities route error:', err);
    return res.status(500).json({
      success: false,
      message: 'Nearby facility service is temporarily unavailable',
      facilities: []
    });
  }
});

// GET /api/helpers/route?originLat=...&originLng=...&destLat=...&destLng=...
router.get('/route', async (req, res) => {
  const { originLat, originLng, destLat, destLng } = req.query;

  if (!isValidCoordinatePair(originLat, originLng) || !isValidCoordinatePair(destLat, destLng)) {
    return res.status(400).json({
      success: false,
      message: 'Valid origin and destination coordinates are required.'
    });
  }

  try {
    const route = await fetchDrivingRoute({ originLat, originLng, destLat, destLng });
    return res.json({ success: true, ...route });
  } catch (err) {
    return res.status(502).json({
      success: false,
      message: 'Route temporarily unavailable',
      error: 'Route temporarily unavailable',
      details: err.message
    });
  }
});

// GET /api/helpers — General helpers endpoint (strictly bounded when radiusKm is supplied)
router.get('/', async (req, res) => {
  const db = readDb();
  const userLat = parseFloat(req.query.lat);
  const userLng = parseFloat(req.query.lng);
  const hasUserCoords = isValidCoordinatePair(userLat, userLng);
  const typeFilter = req.query.type || 'All';
  const cityFilter = req.query.city || '';
  const radiusParam = req.query.radiusKm;
  const radiusKm = radiusParam && radiusParam !== 'all' ? parseFloat(radiusParam) : null;
  const includeOsm = req.query.includeOsm === 'true';

  let baseHelpers = (db.helpers || []).filter(h => h.isActive !== false);

  let helpers = baseHelpers
    .map(h => {
      const hLat = parseFloat(h.lat);
      const hLng = parseFloat(h.lng);
      if (!isValidCoordinatePair(hLat, hLng)) return null;
      const dist = hasUserCoords ? calculateDistanceKm(userLat, userLng, hLat, hLng) : null;
      return {
        ...h,
        latitude: hLat,
        longitude: hLng,
        distanceKm: dist
      };
    })
    .filter(Boolean);

  if (typeFilter && typeFilter !== 'All') {
    helpers = helpers.filter(h => matchesCategory(h, typeFilter));
  }

  if (cityFilter && cityFilter.trim()) {
    helpers = helpers.filter(h => matchesCity(h, cityFilter));
  }

  if (hasUserCoords && Number.isFinite(radiusKm) && radiusKm > 0) {
    helpers = helpers.filter(h => h.distanceKm !== null && h.distanceKm <= radiusKm);
  }

  let osmWarning = null;
  if (includeOsm && hasUserCoords) {
    const osmRadius = Number.isFinite(radiusKm) && radiusKm > 0 ? Math.min(radiusKm, 50) : 10;
    const osmResult = await fetchOverpassVetFacilities(userLat, userLng, osmRadius);
    osmWarning = osmResult.warning || null;

    const filteredOsm = (osmResult.facilities || [])
      .filter(f => matchesCategory(f, typeFilter))
      .filter(f => !cityFilter || matchesCity(f, cityFilter))
      .filter(f => !Number.isFinite(radiusKm) || (f.distanceKm !== null && f.distanceKm <= radiusKm))
      .filter(f => !helpers.some(ex => {
        const d = calculateDistanceKm(ex.lat, ex.lng, f.lat, f.lng);
        return d !== null && d < 0.12;
      }));

    helpers = [...helpers, ...filteredOsm];
  }

  if (hasUserCoords) {
    helpers.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
  }

  res.json({
    helpers,
    meta: {
      total: helpers.length,
      hasUserCoords,
      radiusKm: Number.isFinite(radiusKm) ? radiusKm : 'all',
      osmWarning
    }
  });
});

// POST /api/helpers/:id/dispatch — Create a genuine dispatch / assistance request in backend & notify admin
router.post('/:id/dispatch', optionalAuth, (req, res) => {
  const { id } = req.params;
  const { rescueId, userLat, userLng, userAddress, notes, helperSnapshot } = req.body;

  const db = readDb();
  if (!Array.isArray(db.rescueTracking)) db.rescueTracking = [];

  const dbHelper = (db.helpers || []).find(h => h.id === id && h.isActive !== false);
  const targetHelper = dbHelper || (helperSnapshot && helperSnapshot.id === id ? helperSnapshot : null);

  if (!targetHelper) {
    return res.status(404).json({ error: 'Selected helper or facility was not found or is inactive.' });
  }

  const hasUserCoords = isValidCoordinatePair(userLat, userLng);
  const distanceKm = hasUserCoords
    ? calculateDistanceKm(userLat, userLng, parseFloat(targetHelper.lat ?? targetHelper.latitude), parseFloat(targetHelper.lng ?? targetHelper.longitude))
    : null;

  const dispatchRecord = {
    id: `disp-${Date.now()}`,
    rescueId: rescueId || '',
    helperId: targetHelper.id,
    helperName: targetHelper.name,
    helperType: targetHelper.type,
    helperPhone: targetHelper.phoneVerified ? targetHelper.phone : '',
    userId: req.user?.id || 'guest',
    eventType: 'dispatch_signal',
    status: 'Pending Admin Assignment',
    lat: hasUserCoords ? parseFloat(userLat) : parseFloat(targetHelper.lat ?? targetHelper.latitude),
    lng: hasUserCoords ? parseFloat(userLng) : parseFloat(targetHelper.lng ?? targetHelper.longitude),
    distanceKm,
    address: userAddress || '',
    notes: (notes || '').trim() || `Assistance dispatch signal sent to ${targetHelper.name}`,
    requestedBy: req.user?.fullName || req.user?.email || 'PawsCare User',
    location: {
      type: 'Point',
      coordinates: hasUserCoords
        ? [parseFloat(userLng), parseFloat(userLat)]
        : [parseFloat(targetHelper.lng ?? targetHelper.longitude), parseFloat(targetHelper.lat ?? targetHelper.latitude)]
    },
    recordedAt: new Date().toISOString()
  };

  db.rescueTracking.unshift(dispatchRecord);

  if (rescueId) {
    const rescueItem = (db.rescues || []).find(r => r.id === rescueId);
    if (rescueItem) {
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (!Array.isArray(rescueItem.timeline)) rescueItem.timeline = [];
      rescueItem.timeline.push({
        status: rescueItem.status,
        time: timeStr,
        note: `Dispatch signal logged for ${targetHelper.name} (Pending admin/helper confirmation)`
      });
    }
  }

  writeDb(db);

  return res.status(201).json({
    success: true,
    message: `Dispatch request #${dispatchRecord.id} logged and sent to Admin Command Center (pending helper confirmation).`,
    dispatch: dispatchRecord
  });
});

export default router;
