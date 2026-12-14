import jwt from 'jsonwebtoken';
import { readDb } from '../database/db.js';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('FATAL: JWT_SECRET environment variable is missing.');
  }
  return secret;
}

function resolveUserFromToken(token) {
  const decoded = jwt.verify(token, getJwtSecret());
  const db = readDb();
  const user = (db.users || []).find(
    u => u.id === decoded.id || (decoded.email && u.email?.toLowerCase() === decoded.email.toLowerCase())
  );
  if (!user) return null;
  const { password, ...safeUser } = user;
  return safeUser;
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const user = resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Authenticated user record not found.' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const isAdminRole = req.user.role === 'admin';
  const isConfiguredAdminEmail = adminEmail && req.user.email?.toLowerCase() === adminEmail;

  if (!isAdminRole && !isConfiguredAdminEmail) {
    return res.status(403).json({
      error: 'Administrator authorization required to manage helper records or rescue assignments.'
    });
  }

  next();
}

export function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const user = resolveUserFromToken(token);
      if (user) req.user = user;
    } catch {
      // Ignore invalid optional token
    }
  }
  next();
}
