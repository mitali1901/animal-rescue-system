import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { getMongoStatus } from '../database/mongodb.js';
import { enrichRescueCase } from '../services/rescueIntelligence.js';

const router = express.Router();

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
  const users = (db.users || []).map(({ password, ...safeUser }) => safeUser);

  const stats = {
    totalRescues: rescues.length,
    activeRescues: rescues.filter(r => r.status !== 'Recovered').length,
    criticalRescues: rescues.filter(r => (r.priorityLevel === 'Critical' || r.severity === 'Critical') && r.status !== 'Recovered').length,
    totalPets: adoptions.length,
    urgentFosterPets: adoptions.filter(p => p.urgency === 'Urgent Foster').length,
    totalApplications: adoptionApplications.length,
    pendingApplications: adoptionApplications.filter(a => a.status === 'Pending Review').length,
    totalConsultations: consultationRequests.length,
    openConsultations: consultationRequests.filter(c => c.status !== 'Completed' && c.status !== 'Cancelled').length,
    totalHelpers: helpers.length,
    helpers247: helpers.filter(h => h.available247).length,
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
    users
  });
});

// DELETE /api/admin/rescues/:id — Remove a rescue case
router.delete('/rescues/:id', (req, res) => {
  const db = readDb();
  const initialLen = (db.rescues || []).length;
  db.rescues = (db.rescues || []).filter(r => r.id !== req.params.id);

  if (db.rescues.length === initialLen) {
    return res.status(404).json({ error: 'Rescue case not found' });
  }

  writeDb(db);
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
router.delete('/pets/:id', (req, res) => {
  const db = readDb();
  const initialLen = (db.adoptions || []).length;
  db.adoptions = (db.adoptions || []).filter(p => p.id !== req.params.id);

  if (db.adoptions.length === initialLen) {
    return res.status(404).json({ error: 'Pet not found' });
  }

  writeDb(db);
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

// POST /api/admin/helpers — Add a new vet clinic, helper, or rescue ambulance
router.post('/helpers', (req, res) => {
  const db = readDb();
  const { name, role, type, address, phone, available247, lat, lng, services } = req.body;

  if (!name || !type || !address) {
    return res.status(400).json({ error: 'Helper name, type, and address are required.' });
  }

  if (!db.helpers) db.helpers = [];

  const newHelper = {
    id: `help-${Date.now()}`,
    name: name.trim(),
    role: role?.trim() || type,
    type: type.trim(),
    address: address.trim(),
    phone: phone?.trim() || 'Not provided',
    rating: 5.0,
    available247: Boolean(available247),
    lat: parseFloat(lat) || 40.758,
    lng: parseFloat(lng) || -73.9855,
    services: Array.isArray(services)
      ? services
      : (typeof services === 'string' && services.trim()
          ? services.split(',').map(s => s.trim()).filter(Boolean)
          : ['Emergency Care']),
    distanceKm: 1.0
  };

  db.helpers.unshift(newHelper);
  writeDb(db);
  res.status(201).json({ message: `${newHelper.name} added to helper network!`, helper: newHelper });
});

// DELETE /api/admin/helpers/:id — Remove a helper
router.delete('/helpers/:id', (req, res) => {
  const db = readDb();
  const initialLen = (db.helpers || []).length;
  db.helpers = (db.helpers || []).filter(h => h.id !== req.params.id);

  if (db.helpers.length === initialLen) {
    return res.status(404).json({ error: 'Helper not found' });
  }

  writeDb(db);
  res.json({ message: 'Helper removed successfully' });
});

// PUT /api/admin/users/:id/role — Update user role (member / admin)
router.put('/users/:id/role', (req, res) => {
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

