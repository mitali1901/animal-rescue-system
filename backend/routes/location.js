import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { reverseGeocode, searchIndianLocation } from '../services/geoService.js';
import { optionalAuth } from '../middleware/auth.js';

const router = express.Router();

// GET /api/location/reverse?lat=...&lng=...
router.get('/reverse', async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
  }

  try {
    const result = await reverseGeocode(lat, lng);
    return res.json(result);
  } catch (err) {
    return res.json({
      lat,
      lng,
      area: '',
      city: '',
      state: '',
      pincode: '',
      country: 'India',
      readableAddress: `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      fullDisplayName: `GPS Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      source: 'GPS Fallback',
      warning: err.message
    });
  }
});

// GET /api/location/search?q=Bengaluru
router.get('/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q || q.length < 2) {
    return res.status(400).json({ error: 'Please enter at least 2 characters to search a city, area, or PIN code.' });
  }

  try {
    const results = await searchIndianLocation(q);
    return res.json({ results });
  } catch (err) {
    return res.status(502).json({
      error: `Location search service unavailable: ${err.message}`,
      results: []
    });
  }
});

// POST /api/location/track — Save live GPS tracking point when tracking is enabled
router.post('/track', optionalAuth, (req, res) => {
  const { lat, lng, accuracy, address, rescueId, notes } = req.body;
  const numLat = parseFloat(lat);
  const numLng = parseFloat(lng);

  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
    return res.status(400).json({ error: 'Valid lat and lng coordinates are required.' });
  }

  const db = readDb();
  if (!Array.isArray(db.rescueTracking)) db.rescueTracking = [];

  const trackEntry = {
    id: `trk-${Date.now()}`,
    rescueId: rescueId || '',
    helperId: '',
    helperName: '',
    userId: req.user?.id || 'guest',
    eventType: 'location_update',
    status: 'Tracking Active',
    lat: numLat,
    lng: numLng,
    accuracy: Number.isFinite(parseFloat(accuracy)) ? parseFloat(accuracy) : null,
    address: address || '',
    notes: notes || '',
    requestedBy: req.user?.email || 'User',
    location: { type: 'Point', coordinates: [numLng, numLat] },
    recordedAt: new Date().toISOString()
  };

  db.rescueTracking.unshift(trackEntry);
  // Keep latest 300 tracking records so JSON stays lightweight
  if (db.rescueTracking.length > 300) {
    db.rescueTracking = db.rescueTracking.slice(0, 300);
  }
  writeDb(db);

  res.status(201).json({ message: 'Location point recorded', tracking: trackEntry });
});

export default router;
