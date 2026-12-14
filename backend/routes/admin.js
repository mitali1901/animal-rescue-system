import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { getMongoStatus } from '../database/mongodb.js';
import { Rescue, AdoptionPet, Helper } from '../database/models.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { calculateDistanceKm } from '../services/geoService.js';
import { enrichRescueCase } from '../services/rescueIntelligence.js';

const router = express.Router();

// Protect all /api/admin/* endpoints with JWT auth + admin role verification
router.use(requireAuth, requireAdmin);

// GET /api/admin/overview — Aggregated stats + full collections for Admin Dashboard
router.get('/overview', (req, res) => {
  const db = readDb();
  const helpers = db.helpers || [];
  const rescues = (db.rescues || [])
    .map(r => enrichRescueCase(r, helpers))
    .sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0));
  const adoptions = db.adoptions || [];
  const adoptionApplications = db.adoptionApplications || [];
  const consultationRequests = db.consultationRequests || [];
  const petCareGuides = db.petCareGuides || [];
  const rescueTracking = db.rescueTracking || [];
  const dispatches = rescueTracking.filter(t => t.eventType === 'dispatch_signal');
  const users = (db.users || []).map(({ password, ...safeUser }) => safeUser);

  const stats = {
    totalRescues: rescues.length,
    activeRescues: rescues.filter(r => r.status !== 'Resolved').length,
    criticalRescues: rescues.filter(
      r => (r.priorityLevel === 'Critical' || r.severity === 'Critical') && r.status !== 'Resolved'
    ).length,
    totalPets: adoptions.length,
    urgentFosterPets: adoptions.filter(p => p.urgency === 'Urgent Foster').length,
    totalApplications: adoptionApplications.length,
    pendingApplications: adoptionApplications.filter(a => a.status === 'Pending Review').length,
    totalConsultations: consultationRequests.length,
    openConsultations: consultationRequests.filter(c => c.status !== 'Completed' && c.status !== 'Cancelled').length,
    totalHelpers: helpers.filter(h => h.isActive !== false).length,
    totalHelpersAll: helpers.length,
    helpers247: helpers.filter(h => h.isActive !== false && h.available247 && h.hoursVerified).length,
    pendingDispatches: dispatches.filter(d => d.status === 'Pending Admin Assignment').length,
    totalUsers: users.length,
    totalGuides: petCareGuides.length
  };

  res.json({
    stats,
    mongo: getMongoStatus(),
    rescues,
    adoptions,
    adoptionApplications,
    consultationRequests,
    helpers,
    dispatches,
    rescueTracking,
    users
  });
});

// POST /api/admin/rescues/:id/assign — Admin confirms assignment of a nearby helper to a rescue case
router.post('/rescues/:id/assign', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const { helperId, note } = req.body;
  const caseItem = (db.rescues || []).find(r => r.id === req.params.id);

  if (!caseItem) {
    return res.status(404).json({ error: 'Rescue case not found.' });
  }

  const helper = (db.helpers || []).find(h => h.id === helperId && h.isActive !== false);
  if (!helper) {
    return res.status(404).json({ error: 'Active helper record not found.' });
  }

  const dist =
    Number.isFinite(parseFloat(caseItem.lat)) && Number.isFinite(parseFloat(caseItem.lng))
      ? calculateDistanceKm(parseFloat(caseItem.lat), parseFloat(caseItem.lng), parseFloat(helper.lat), parseFloat(helper.lng))
      : null;
  const etaMinutes = dist !== null ? Math.max(5, Math.round(dist * 3.0 + 4)) : null;

  const assignedRecord = {
    helperId: helper.id,
    name: helper.name,
    organization: helper.organization || '',
    type: helper.type,
    phone: helper.phoneVerified ? helper.phone : '',
    phoneVerified: Boolean(helper.phoneVerified),
    address: helper.address,
    website: helper.website || '',
    lat: parseFloat(helper.lat),
    lng: parseFloat(helper.lng),
    distanceKm: dist,
    etaMinutes,
    available247: Boolean(helper.available247),
    isVerified: Boolean(helper.isVerified),
    confirmationStatus: 'Confirmed by Admin'
  };

  caseItem.assignedHelper = assignedRecord;
  caseItem.matchedRescuer = assignedRecord;
  caseItem.assignmentStatus = 'Assigned';
  if (!caseItem.status || caseItem.status === 'Reported') {
    caseItem.status = 'Assigned';
  }

  const nowIso = new Date().toISOString();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const assignedBy = req.user.fullName || req.user.email;

  if (!Array.isArray(caseItem.assignmentHistory)) caseItem.assignmentHistory = [];
  caseItem.assignmentHistory.unshift({
    helperId: helper.id,
    helperName: helper.name,
    helperType: helper.type,
    assignedBy,
    assignedAt: nowIso,
    status: 'Assigned',
    note: note || `Confirmed assignment to ${helper.name}`
  });

  if (!Array.isArray(caseItem.timeline)) caseItem.timeline = [];
  caseItem.timeline.push({
    status: caseItem.status,
    time: timeStr,
    note: `Assigned to ${helper.name}${dist !== null ? ` (${dist} km away)` : ''} by ${assignedBy}`
  });

  if (!Array.isArray(db.rescueTracking)) db.rescueTracking = [];
  db.rescueTracking.unshift({
    id: `assign-${Date.now()}`,
    rescueId: caseItem.id,
    helperId: helper.id,
    helperName: helper.name,
    userId: req.user.id,
    eventType: 'assignment',
    status: 'Assigned',
    lat: parseFloat(caseItem.lat) || parseFloat(helper.lat),
    lng: parseFloat(caseItem.lng) || parseFloat(helper.lng),
    address: caseItem.locationName,
    notes: note || `Admin assigned ${helper.name} to ${caseItem.title}`,
    requestedBy: assignedBy,
    location: {
      type: 'Point',
      coordinates: [
        parseFloat(caseItem.lng) || parseFloat(helper.lng),
        parseFloat(caseItem.lat) || parseFloat(helper.lat)
      ]
    },
    recordedAt: nowIso
  });

  writeDb(db);
  res.json({
    message: `Assigned ${helper.name} to rescue case.`,
    rescue: enrichRescueCase(caseItem, db.helpers || [])
  });
});

// PATCH /api/admin/dispatches/:id/status — Update a dispatch signal's status
router.patch('/dispatches/:id/status', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const { status } = req.body;
  const dispatchItem = (db.rescueTracking || []).find(t => t.id === req.params.id);
  if (!dispatchItem) {
    return res.status(404).json({ error: 'Dispatch record not found.' });
  }
  dispatchItem.status = status || 'Confirmed';
  dispatchItem.updatedAt = new Date().toISOString();
  dispatchItem.reviewedBy = req.user.fullName || req.user.email;
  writeDb(db);
  res.json({ message: `Dispatch marked ${dispatchItem.status}`, dispatch: dispatchItem });
});

// DELETE /api/admin/rescues/:id — Remove a rescue case
router.delete('/rescues/:id', requireAuth, requireAdmin, async (req, res) => {
  const db = readDb();
  const initialLen = (db.rescues || []).length;
  db.rescues = (db.rescues || []).filter(r => r.id !== req.params.id);

  if (db.rescues.length === initialLen) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  writeDb(db);
  if (getMongoStatus().connected) {
    await Rescue.deleteOne({ id: req.params.id }).catch(() => {});
  }
  res.json({ message: 'Rescue case deleted successfully' });
});

// POST /api/admin/pets — Add a new pet for adoption
router.post('/pets', (req, res) => {
  const db = readDb();
  const {
    name,
    species,
    breed,
    age,
    gender,
    size,
    vaccinated,
    neutered,
    urgency,
    location,
    description,
    imageUrl
  } = req.body;

  if (!name || !species) {
    return res.status(400).json({ error: 'Pet name and species are required.' });
  }

  if (!db.adoptions) db.adoptions = [];

  const newPet = {
    id: `pet-${Date.now()}`,
    name: name.trim(),
    species: species.trim(),
    breed: breed?.trim() || 'Mixed Breed',
    age: age?.trim() || '1 year',
    gender: gender || 'Unknown',
    size: size || 'Medium',
    vaccinated: Boolean(vaccinated),
    neutered: Boolean(neutered),
    urgency: urgency || 'Normal',
    category: species.trim(),
    location: location?.trim() || 'Main Rescue Shelter',
    description: description?.trim() || 'Friendly companion looking for a loving forever home.',
    imageUrl: imageUrl?.trim() || 'https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=600&q=80',
    tags: [species.trim(), urgency === 'Urgent Foster' ? 'Urgent' : 'Adoptable']
  };

  db.adoptions.unshift(newPet);
  writeDb(db);
  res.status(201).json({ message: `${newPet.name} added to adoption list!`, pet: newPet });
});

// DELETE /api/admin/pets/:id — Remove a pet listing
router.delete('/pets/:id', async (req, res) => {
  const db = readDb();
  const initialLen = (db.adoptions || []).length;
  db.adoptions = (db.adoptions || []).filter(p => p.id !== req.params.id);

  if (db.adoptions.length === initialLen) {
    return res.status(404).json({ error: 'Pet not found' });
  }

  writeDb(db);
  if (getMongoStatus().connected) {
    await AdoptionPet.deleteOne({ id: req.params.id }).catch(() => {});
  }
  res.json({ message: 'Pet listing removed successfully' });
});

// PUT /api/admin/applications/:id/status — Approve / Reject / Review adoption application
router.put('/applications/:id/status', (req, res) => {
  const db = readDb();
  const { status } = req.body;
  const appItem = (db.adoptionApplications || []).find(a => a.id === req.params.id);

  if (!appItem) {
    return res.status(404).json({ error: 'Adoption application not found' });
  }

  appItem.status = status || 'Pending Review';
  appItem.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ message: `Application status updated to ${appItem.status}`, application: appItem });
});

// PUT /api/admin/consultations/:id/status — Update vet consultation status
router.put('/consultations/:id/status', (req, res) => {
  const db = readDb();
  const { status } = req.body;
  const consultItem = (db.consultationRequests || []).find(c => c.id === req.params.id);

  if (!consultItem) {
    return res.status(404).json({ error: 'Consultation request not found' });
  }

  consultItem.status = status || 'Assigned to Vet';
  consultItem.updatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ message: `Consultation updated to ${consultItem.status}`, consultation: consultItem });
});

// POST /api/admin/helpers — Add a new vet clinic, hospital, NGO, ambulance, or volunteer (Admin only)
router.post('/helpers', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const {
    name,
    organization,
    role,
    type,
    categories,
    address,
    area,
    city,
    state,
    pincode,
    phone,
    phoneVerified,
    website,
    operatingHours,
    hoursVerified,
    available247,
    isVerified,
    lat,
    lng,
    services
  } = req.body;

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);

  if (!name || !type || !address) {
    return res.status(400).json({ error: 'Helper name, category/type, and address are required.' });
  }

  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
    return res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
  }

  if (!db.helpers) db.helpers = [];

  const cleanType = type.trim();
  const categoryList = Array.isArray(categories) && categories.length > 0 ? categories : [cleanType];

  const newHelper = {
    id: `help-${Date.now()}`,
    name: name.trim(),
    organization: (organization || '').trim(),
    role: role?.trim() || cleanType,
    type: cleanType,
    categories: categoryList,
    address: address.trim(),
    area: (area || '').trim(),
    city: (city || '').trim(),
    state: (state || '').trim(),
    pincode: (pincode || '').trim(),
    phone: (phone || '').trim(),
    phoneVerified: Boolean(phoneVerified && (phone || '').trim()),
    website: (website || '').trim(),
    operatingHours: (operatingHours || '').trim() || 'Hours not verified',
    hoursVerified: Boolean(hoursVerified),
    available247: Boolean(available247 && hoursVerified),
    isVerified: Boolean(isVerified),
    isActive: true,
    source: `Admin (${req.user.fullName || req.user.email})`,
    lat: parsedLat,
    lng: parsedLng,
    location: { type: 'Point', coordinates: [parsedLng, parsedLat] },
    services: Array.isArray(services)
      ? services
      : (typeof services === 'string' && services.trim()
          ? services.split(',').map(s => s.trim()).filter(Boolean)
          : ['Veterinary Care'])
  };

  db.helpers.unshift(newHelper);
  db.hospitals = db.helpers.filter(h => (h.categories || []).includes('Hospital') || h.type === 'Hospital');
  writeDb(db);
  res.status(201).json({ message: `${newHelper.name} added to helper network!`, helper: newHelper });
});

// PUT /api/admin/helpers/:id — Edit an existing helper record (Admin only)
router.put('/helpers/:id', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const helper = (db.helpers || []).find(h => h.id === req.params.id);
  if (!helper) {
    return res.status(404).json({ error: 'Helper not found.' });
  }

  const {
    name,
    organization,
    role,
    type,
    categories,
    address,
    area,
    city,
    state,
    pincode,
    phone,
    phoneVerified,
    website,
    operatingHours,
    hoursVerified,
    available247,
    isVerified,
    isActive,
    lat,
    lng,
    services
  } = req.body;

  if (name !== undefined) helper.name = String(name).trim();
  if (organization !== undefined) helper.organization = String(organization).trim();
  if (role !== undefined) helper.role = String(role).trim();
  if (type !== undefined) helper.type = String(type).trim();
  if (Array.isArray(categories)) helper.categories = categories;
  if (address !== undefined) helper.address = String(address).trim();
  if (area !== undefined) helper.area = String(area).trim();
  if (city !== undefined) helper.city = String(city).trim();
  if (state !== undefined) helper.state = String(state).trim();
  if (pincode !== undefined) helper.pincode = String(pincode).trim();
  if (phone !== undefined) helper.phone = String(phone).trim();
  if (phoneVerified !== undefined) helper.phoneVerified = Boolean(phoneVerified && helper.phone);
  if (website !== undefined) helper.website = String(website).trim();
  if (operatingHours !== undefined) helper.operatingHours = String(operatingHours).trim();
  if (hoursVerified !== undefined) helper.hoursVerified = Boolean(hoursVerified);
  if (available247 !== undefined) helper.available247 = Boolean(available247 && helper.hoursVerified);
  if (isVerified !== undefined) helper.isVerified = Boolean(isVerified);
  if (isActive !== undefined) helper.isActive = Boolean(isActive);

  if (lat !== undefined && lng !== undefined) {
    const parsedLat = parseFloat(lat);
    const parsedLng = parseFloat(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
    }
    helper.lat = parsedLat;
    helper.lng = parsedLng;
    helper.location = { type: 'Point', coordinates: [parsedLng, parsedLat] };
  }

  if (services !== undefined) {
    helper.services = Array.isArray(services)
      ? services
      : (typeof services === 'string'
          ? services.split(',').map(s => s.trim()).filter(Boolean)
          : helper.services);
  }

  db.hospitals = (db.helpers || []).filter(h => (h.categories || []).includes('Hospital') || h.type === 'Hospital');
  writeDb(db);
  res.json({ message: `${helper.name} updated successfully.`, helper });
});

// PATCH /api/admin/helpers/:id/status — Activate or deactivate a helper (Admin only)
router.patch('/helpers/:id/status', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const helper = (db.helpers || []).find(h => h.id === req.params.id);
  if (!helper) {
    return res.status(404).json({ error: 'Helper not found.' });
  }

  helper.isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : !(helper.isActive !== false);
  writeDb(db);
  res.json({
    message: `${helper.name} ${helper.isActive ? 'activated' : 'deactivated'}.`,
    helper
  });
});

// DELETE /api/admin/helpers/:id — Remove a helper (Admin only)
router.delete('/helpers/:id', requireAuth, requireAdmin, async (req, res) => {
  const db = readDb();
  const initialLen = (db.helpers || []).length;
  db.helpers = (db.helpers || []).filter(h => h.id !== req.params.id);

  if (db.helpers.length === initialLen) {
    return res.status(404).json({ error: 'Helper not found' });
  }

  db.hospitals = db.helpers.filter(h => (h.categories || []).includes('Hospital') || h.type === 'Hospital');
  writeDb(db);
  if (getMongoStatus().connected) {
    await Helper.deleteOne({ id: req.params.id }).catch(() => {});
  }
  res.json({ message: 'Helper removed successfully' });
});

// PUT /api/admin/users/:id/role — Update user role (member / admin)
router.put('/users/:id/role', requireAuth, requireAdmin, (req, res) => {
  const db = readDb();
  const { role } = req.body;
  const user = (db.users || []).find(u => u.id === req.params.id || u.uid === req.params.id);

  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  user.role = role === 'admin' ? 'admin' : 'member';
  writeDb(db);

  const { password, ...safeUser } = user;
  res.json({ message: `User role updated to ${user.role}`, user: safeUser });
});

export default router;
