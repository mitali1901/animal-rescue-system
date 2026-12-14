import express from 'express';
import { readDb, writeDb } from '../database/db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function formatUserProfile(user) {
  return {
    id: user.id,
    name: user.fullName || user.name || '',
    email: user.email,
    role: user.role || 'member',
    createdAt: user.createdAt || null
  };
}

// GET /api/users/me — Current authenticated user's profile
router.get('/me', requireAuth, (req, res) => {
  res.json({ success: true, user: formatUserProfile(req.user) });
});

// GET /api/users/profile/:id — User profile by JWT user ID (self or admin)
router.get('/profile/:id', requireAuth, (req, res) => {
  if (req.user.id !== req.params.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to view this user profile' });
  }
  const db = readDb();
  const user = (db.users || []).find(u => u.id === req.params.id);
  if (!user) {
    return res.status(404).json({ error: 'User profile not found' });
  }
  res.json(formatUserProfile(user));
});

// PUT /api/users/profile — Update authenticated user's display name
router.put('/profile', requireAuth, (req, res) => {
  const db = readDb();
  const name = (req.body.name || req.body.fullName || '').trim();
  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }

  const user = (db.users || []).find(u => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'User account not found' });
  }

  user.fullName = name;
  user.updatedAt = new Date().toISOString();
  writeDb(db);

  res.json({ message: 'User profile updated successfully', user: formatUserProfile(user) });
});

export default router;
