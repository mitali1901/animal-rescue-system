import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDb, readDb } from './database/db.js';
import { connectMongoDB, syncDataToMongo, getMongoStatus } from './database/mongodb.js';
import rescueRoutes from './routes/rescue.js';
import adoptRoutes from './routes/adopt.js';
import petcareRoutes from './routes/petcare.js';
import helperRoutes from './routes/helpers.js';
import locationRoutes from './routes/location.js';
import usersRoutes from './routes/users.js';
import chatbotRoutes from './routes/chatbot.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import { createRateLimiter } from './middleware/rateLimit.js';

dotenv.config();

if (!process.env.JWT_SECRET) {
  console.error('❌ FATAL: JWT_SECRET is not set in backend/.env. Server cannot start.');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5002;

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.'
});

const chatRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many chat requests. Please wait a minute before sending more messages.'
});

// Initialize Database JSON store & Connect to MongoDB
initDb();
connectMongoDB().then(connected => {
  if (connected) {
    const data = readDb();
    syncDataToMongo(data);
  }
});

// Middlewares
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate Limiting on Auth & AI Chatbot
app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/signup-request', authRateLimiter);
app.use('/api/chatbot/message', chatRateLimiter);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/adopt', adoptRoutes);
app.use('/api/rescue', rescueRoutes);
app.use('/api/petcare', petcareRoutes);
app.use('/api/helpers', helperRoutes);
app.use('/api/location', locationRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/admin', adminRoutes);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Animal Rescue System Backend API is running smoothly' });
});

// Database status endpoint
app.get('/api/db-status', (req, res) => {
  res.json({
    status: 'ok',
    mongo: getMongoStatus()
  });
});

// Ensure unmatched /api/* routes always return JSON instead of Express HTML 404 pages
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

// Global API JSON error handler
app.use((err, req, res, _next) => {
  console.error('Unhandled API Error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error'
  });
});

app.listen(PORT, () => {
  console.log(`🌸 Animal Rescue Backend Server running on http://localhost:${PORT}`);
});
