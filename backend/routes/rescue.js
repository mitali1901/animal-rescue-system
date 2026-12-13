import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { sendRescueReportEmail } from '../services/emailService.js';
import {
  predictEmergencyPriority,
  matchNearestRescuer,
  enrichRescueCase
} from '../services/rescueIntelligence.js';

const router = express.Router();

// GET all rescue cases (with smart search, symptom filtering & priority sorting)
router.get('/', (req, res) => {
  const db = readDb();
  const helpers = db.helpers || [];
  const { q, symptom, severity, sort } = req.query;

  let rescues = (db.rescues || []).map(r => enrichRescueCase(r, helpers));

  if (severity && severity !== 'All') {
    rescues = rescues.filter(r => r.severity.toLowerCase() === severity.toLowerCase());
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

// POST /api/rescue/predict-priority — Real-time emergency priority prediction & rescuer match preview
router.post('/predict-priority', (req, res) => {
  const db = readDb();
  const { title, description, animalType, severity, lat, lng } = req.body;
  const prediction = predictEmergencyPriority({ title, description, animalType, severity });
  const matchedRescuer = matchNearestRescuer(lat, lng, db.helpers || []);

  res.json({
    ...prediction,
    matchedRescuer
  });
});

// POST report a new injured animal (with Priority Prediction + Smart Rescuer Matching)
router.post('/report', async (req, res) => {
  const db = readDb();
  const {
    animalType,
    breed,
    title,
    description,
    locationName,
    lat,
    lng,
    severity,
    reporterName,
    reporterEmail,
    contactPhone,
    imageUrl,
    userId,
    userEmail
  } = req.body;

  if (!animalType || !title || !locationName) {
    return res.status(400).json({ error: 'Missing required rescue details: animalType, title, locationName are required.' });
  }

  const parsedLat = parseFloat(lat) || 40.758;
  const parsedLng = parseFloat(lng) || -73.9855;
  const prediction = predictEmergencyPriority({ title, description, animalType, severity });
  const matchedRescuer = matchNearestRescuer(parsedLat, parsedLng, db.helpers || []);

  const now = new Date().toISOString();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const timeline = [
    {
      status: 'Reported',
      time: timeStr,
      note: `Injured ${animalType} reported by ${reporterName || userEmail || 'user'} (Priority: ${prediction.priorityLevel} ${prediction.priorityScore}/100)`
    }
  ];

  if (matchedRescuer) {
    timeline.push({
      status: 'Smart Matched',
      time: timeStr,
      note: `Auto-matched nearest responder: ${matchedRescuer.name} (${matchedRescuer.distanceKm} km away, ETA ~${matchedRescuer.etaMinutes} min)`
    });
  }

  const newRescue = {
    id: `res-${Date.now()}`,
    animalType,
    breed: breed || 'Unknown Breed',
    title,
    description: description || 'No extra details provided.',
    locationName,
    lat: parsedLat,
    lng: parsedLng,
    severity: severity || 'Medium',
    priorityScore: prediction.priorityScore,
    priorityLevel: prediction.priorityLevel,
    detectedSymptoms: prediction.detectedSymptoms,
    priorityReasoning: prediction.reasoning,
    matchedRescuer,
    status: 'Reported',
    reportedAt: now,
    reporterName: reporterName || 'Anonymous Good Samaritan',
    reporterEmail: reporterEmail || userEmail || 'Not provided',
    contactPhone: contactPhone || 'Not provided',
    userId: userId || 'anonymous',
    userEmail: userEmail || reporterEmail || 'anonymous@pawsrescue.org',
    imageUrl: imageUrl || 'https://images.unsplash.com/photo-1548767797-d8c844163c4c?auto=format&fit=crop&w=600&q=80',
    timeline
  };

  db.rescues.unshift(newRescue);
  writeDb(db);

  const emailResult = await sendRescueReportEmail(newRescue);

  res.status(201).json({
    message: 'Rescue report submitted! Priority predicted, nearest rescuer matched, and emailed to admin.',
    rescue: newRescue,
    emailStatus: emailResult
  });
});

// PUT update status of rescue case
router.put('/:id/status', (req, res) => {
  const db = readDb();
  const { id } = req.params;
  const { status, note } = req.body;

  const caseItem = db.rescues.find(r => r.id === id);
  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  caseItem.status = status;
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  caseItem.timeline.push({
    status,
    time: timeStr,
    note: note || `Status updated to ${status}`
  });

  writeDb(db);
  res.json({ message: 'Status updated successfully', rescue: enrichRescueCase(caseItem, db.helpers || []) });
});

// PUT /api/rescue/:id/location — Live GPS coordinate update & re-match ETA
router.put('/:id/location', (req, res) => {
  const db = readDb();
  const { lat, lng, locationName } = req.body;
  const caseItem = (db.rescues || []).find(r => r.id === req.params.id);

  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  if (Number.isFinite(parseFloat(lat))) caseItem.lat = parseFloat(lat);
  if (Number.isFinite(parseFloat(lng))) caseItem.lng = parseFloat(lng);
  if (locationName) caseItem.locationName = locationName;
  caseItem.lastGpsUpdate = new Date().toISOString();
  caseItem.matchedRescuer = matchNearestRescuer(caseItem.lat, caseItem.lng, db.helpers || []);

  writeDb(db);
  res.json({ message: 'Live GPS location updated', rescue: enrichRescueCase(caseItem, db.helpers || []) });
});

// POST /api/rescue/:id/rematch — Re-run Smart Rescuer Matching for a rescue case
router.post('/:id/rematch', (req, res) => {
  const db = readDb();
  const caseItem = (db.rescues || []).find(r => r.id === req.params.id);

  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  const matched = matchNearestRescuer(caseItem.lat, caseItem.lng, db.helpers || []);
  caseItem.matchedRescuer = matched;
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (matched) {
    caseItem.timeline.push({
      status: 'Smart Matched',
      time: timeStr,
      note: `Matched nearest responder: ${matched.name} (${matched.distanceKm} km, ETA ~${matched.etaMinutes} min)`
    });
  }

  writeDb(db);
  res.json({ message: 'Nearest rescuer matched', rescue: enrichRescueCase(caseItem, db.helpers || []) });
});

export default router;
