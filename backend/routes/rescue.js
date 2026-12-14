import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { sendRescueReportEmail } from '../services/emailService.js';
import { requireAuth, requireAdmin, optionalAuth } from '../middleware/auth.js';
import {
  RESCUE_STATUSES,
  predictEmergencyPriority,
  rankNearestHelpers,
  matchNearestRescuer,
  enrichRescueCase
} from '../services/rescueIntelligence.js';

const router = express.Router();

// GET all rescue cases (with smart search, symptom filtering & priority sorting)
router.get('/', (req, res) => {
  const db = readDb();
  const helpers = db.helpers || [];
  const { q, symptom, severity, status, sort } = req.query;

  let rescues = (db.rescues || []).map(r => enrichRescueCase(r, helpers));

  if (severity && severity !== 'All') {
    rescues = rescues.filter(r => (r.severity || '').toLowerCase() === severity.toLowerCase());
  }

  if (status && status !== 'All') {
    rescues = rescues.filter(r => (r.status || '').toLowerCase() === status.toLowerCase());
  }

  if (symptom && symptom !== 'All') {
    const s = symptom.toLowerCase();
    rescues = rescues.filter(r =>
      (r.detectedSymptoms || []).some(ds => ds.toLowerCase().includes(s)) ||
      (r.description || '').toLowerCase().includes(s) ||
      (r.title || '').toLowerCase().includes(s)
    );
  }

  if (q && q.trim()) {
    const query = q.trim().toLowerCase();
    rescues = rescues.filter(r =>
      (r.title || '').toLowerCase().includes(query) ||
      (r.description || '').toLowerCase().includes(query) ||
      (r.animalType || '').toLowerCase().includes(query) ||
      (r.breed || '').toLowerCase().includes(query) ||
      (r.locationName || '').toLowerCase().includes(query) ||
      (r.matchedRescuer?.name || '').toLowerCase().includes(query) ||
      (r.detectedSymptoms || []).some(ds => ds.toLowerCase().includes(query))
    );
  }

  if (sort === 'priority') {
    rescues.sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0));
  }

  res.json(rescues);
});

// GET single rescue case status & timeline
router.get('/:id', (req, res) => {
  const db = readDb();
  const item = (db.rescues || []).find(r => r.id === req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }
  res.json(enrichRescueCase(item, db.helpers || []));
});

// POST /api/rescue/predict-priority — Real-time emergency priority prediction & intelligent helper match preview
router.post('/predict-priority', (req, res) => {
  const db = readDb();
  const { title, description, animalType, severity, lat, lng } = req.body;
  const prediction = predictEmergencyPriority({ title, description, animalType, severity });
  const suggestedHelpers = rankNearestHelpers(lat, lng, db.helpers || [], { title, description, animalType, severity }, 3);
  const matchedRescuer = suggestedHelpers[0] || null;

  res.json({
    ...prediction,
    matchedRescuer,
    suggestedHelpers
  });
});

// POST report a new injured animal (with GPS coordinates, address confirmation & intelligent helper suggestions)
router.post('/report', optionalAuth, async (req, res) => {
  const db = readDb();
  const {
    animalType,
    breed,
    title,
    description,
    locationName,
    addressDetails,
    lat,
    lng,
    locationConfirmed,
    locationAccuracy,
    severity,
    reporterName,
    reporterEmail,
    contactPhone,
    imageUrl,
    userId,
    userEmail
  } = req.body;

  if (!animalType || !title || !locationName) {
    return res.status(400).json({ error: 'Missing required rescue details: animalType, title, and locationName are required.' });
  }

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
    return res.status(400).json({ error: 'Valid GPS coordinates (lat and lng) are required. Please detect your location or select a location on search.' });
  }

  const prediction = predictEmergencyPriority({ title, description, animalType, severity });
  const suggestedHelpers = rankNearestHelpers(parsedLat, parsedLng, db.helpers || [], { title, description, animalType, severity }, 4);
  const matchedRescuer = suggestedHelpers[0] || null;

  const now = new Date().toISOString();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const timeline = [
    {
      status: 'Reported',
      time: timeStr,
      note: `Injured ${animalType} reported at ${locationName} by ${reporterName || req.user?.fullName || userEmail || 'user'} (Priority: ${prediction.priorityLevel} ${prediction.priorityScore}/100)`
    }
  ];

  if (matchedRescuer) {
    timeline.push({
      status: 'Reported',
      time: timeStr,
      note: `Nearest suggested responder: ${matchedRescuer.name} (${matchedRescuer.distanceKm} km away) — pending admin/helper confirmation.`
    });
  }

  const newRescue = {
    id: `res-${Date.now()}`,
    animalType,
    breed: breed || 'Unknown Breed',
    title,
    description: description || 'No extra details provided.',
    locationName,
    addressDetails: addressDetails || { area: '', city: '', state: '', pincode: '' },
    lat: parsedLat,
    lng: parsedLng,
    location: { type: 'Point', coordinates: [parsedLng, parsedLat] },
    locationConfirmed: Boolean(locationConfirmed),
    locationAccuracy: Number.isFinite(parseFloat(locationAccuracy)) ? parseFloat(locationAccuracy) : null,
    severity: severity || 'Medium',
    priorityScore: prediction.priorityScore,
    priorityLevel: prediction.priorityLevel,
    detectedSymptoms: prediction.detectedSymptoms,
    priorityReasoning: prediction.reasoning,
    matchedRescuer,
    assignedHelper: null,
    assignmentStatus: matchedRescuer ? 'Suggested' : 'Unassigned',
    assignmentHistory: [],
    status: 'Reported',
    reportedAt: now,
    reporterName: reporterName || req.user?.fullName || 'Anonymous Good Samaritan',
    reporterEmail: reporterEmail || req.user?.email || userEmail || 'Not provided',
    contactPhone: contactPhone || 'Not provided',
    userId: userId || req.user?.id || 'anonymous',
    userEmail: userEmail || req.user?.email || reporterEmail || 'anonymous@pawsrescue.org',
    imageUrl: imageUrl || 'https://images.unsplash.com/photo-1548767797-d8c844163c4c?auto=format&fit=crop&w=600&q=80',
    timeline
  };

  if (!Array.isArray(db.rescues)) db.rescues = [];
  db.rescues.unshift(newRescue);

  if (!Array.isArray(db.rescueTracking)) db.rescueTracking = [];
  db.rescueTracking.unshift({
    id: `trk-${Date.now()}`,
    rescueId: newRescue.id,
    helperId: matchedRescuer?.helperId || '',
    helperName: matchedRescuer?.name || '',
    userId: newRescue.userId,
    eventType: 'rescue_reported',
    status: 'Reported',
    lat: parsedLat,
    lng: parsedLng,
    accuracy: newRescue.locationAccuracy,
    address: locationName,
    notes: `Rescue reported for ${animalType}: ${title}`,
    requestedBy: newRescue.reporterName,
    location: { type: 'Point', coordinates: [parsedLng, parsedLat] },
    recordedAt: now
  });

  writeDb(db);

  const emailResult = await sendRescueReportEmail(newRescue);

  res.status(201).json({
    message: 'Rescue report submitted with verified GPS coordinates and nearest helper suggestions.',
    rescue: enrichRescueCase(newRescue, db.helpers || []),
    emailStatus: emailResult
  });
});

// PUT update status of rescue case (Admin authorized)
router.put('/:id/status', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const { id } = req.params;
  const { status, note } = req.body;

  if (!RESCUE_STATUSES.includes(status)) {
    return res.status(400).json({
      error: `Invalid rescue status. Allowed statuses: ${RESCUE_STATUSES.join(', ')}`
    });
  }

  const caseItem = (db.rescues || []).find(r => r.id === id);
  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  caseItem.status = status;
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!Array.isArray(caseItem.timeline)) caseItem.timeline = [];
  caseItem.timeline.push({
    status,
    time: timeStr,
    note: note || `Status updated to ${status} by ${req.user.fullName || req.user.email}`
  });

  writeDb(db);
  res.json({ message: 'Status updated successfully', rescue: enrichRescueCase(caseItem, db.helpers || []) });
});

// PUT /api/rescue/:id/location — Live GPS coordinate update & re-match ETA
router.put('/:id/location', requireAuth, (req, res) => {
  const db = readDb();
  const { lat, lng, locationName, accuracy } = req.body;
  const caseItem = (db.rescues || []).find(r => r.id === req.params.id);

  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
    return res.status(400).json({ error: 'Valid lat and lng coordinates are required.' });
  }

  caseItem.lat = parsedLat;
  caseItem.lng = parsedLng;
  caseItem.location = { type: 'Point', coordinates: [parsedLng, parsedLat] };
  if (locationName) caseItem.locationName = locationName;
  if (Number.isFinite(parseFloat(accuracy))) caseItem.locationAccuracy = parseFloat(accuracy);
  caseItem.lastGpsUpdate = new Date().toISOString();

  if (!caseItem.assignedHelper) {
    caseItem.matchedRescuer = matchNearestRescuer(caseItem.lat, caseItem.lng, db.helpers || [], caseItem);
  }

  writeDb(db);
  res.json({ message: 'Live GPS location updated', rescue: enrichRescueCase(caseItem, db.helpers || []) });
});

// POST /api/rescue/:id/rematch — Re-run Intelligent Helper Matching for a rescue case
router.post('/:id/rematch', requireAuth, (req, res) => {
  const db = readDb();
  const caseItem = (db.rescues || []).find(r => r.id === req.params.id);

  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  const matched = matchNearestRescuer(caseItem.lat, caseItem.lng, db.helpers || [], caseItem);
  if (!matched) {
    return res.status(400).json({ error: 'Rescue case lacks valid GPS coordinates for matching.' });
  }

  if (!caseItem.assignedHelper) {
    caseItem.matchedRescuer = matched;
    caseItem.assignmentStatus = 'Suggested';
  }

  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!Array.isArray(caseItem.timeline)) caseItem.timeline = [];
  caseItem.timeline.push({
    status: caseItem.status || 'Reported',
    time: timeStr,
    note: `Suggested nearest responder: ${matched.name} (${matched.distanceKm} km, ETA ~${matched.etaMinutes} min) — pending confirmation.`
  });

  writeDb(db);
  res.json({ message: 'Nearest helper suggestions updated', rescue: enrichRescueCase(caseItem, db.helpers || []) });
});

export default router;
