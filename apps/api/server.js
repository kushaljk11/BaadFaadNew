/**
 * @fileoverview BaadFaad — Express Application Entry Point
 * @description Main server file that bootstraps the entire backend:
 *  1. Loads environment variables (dotenv)
 *  2. Connects to PostgreSQL through Prisma
 *  3. Creates an HTTP server with Express
 *  4. Initializes Socket.IO for real-time session events
 *  5. Registers global middleware (CORS, JSON body parser)
 *  6. Mounts all API route modules under /api/*
 *  7. Starts listening on the configured PORT
 *
 * @module server
 */
// Global BigInt JSON serialization polyfill
BigInt.prototype.toJSON = function () {
  return this.toString();
};

import './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer } from 'http';
import connectDB from './config/database.js';
import { initSocket } from './config/socket.js';

// routes
import mailRoutes from './routes/mail.routes.js';
import nudgeRoutes from './routes/nudge.route.js';
import groupRoutes from './routes/group.routes.js';
import authRoutes from './routes/authRoute.js';
import participantRoutes from './routes/participant.routes.js';
import splitRoutes from './routes/split.routes.js';
import paymentProfileRoutes from './routes/paymentProfile.routes.js';
import receiptRoutes from './routes/receipt.routes.js';
import sessionRoutes from './routes/session.route.js';
import billRoutes from './routes/bill.routes.js';
import paymentRoutes from "./routes/payment.routes.js";
import reminderRoutes from './routes/reminder.routes.js';
import { runJob } from './controllers/reminder.controller.js';
import { startReminderJob } from './services/reminder.service.js';
import { protectStrict } from './middleware/auth.middleware.js';
import { requestContext } from './middleware/requestContext.middleware.js';
import { errorHandler } from './utils/errors.js';
import { getPrisma } from './config/prisma.js';



const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Environment files are loaded by ./config/env.js (imported first above).

// // Render instances may not have reliable IPv6 egress to SMTP providers.
// // Prefer IPv4 for outbound DNS resolution (e.g., smtp.gmail.com).
// try {
//   dns.setDefaultResultOrder('ipv4first');
// } catch (e) {
//   console.warn('Failed to set DNS result order:', e?.message || e);
// }

// Don't let a database problem crash the whole function at startup: log it
// and keep serving, so /health responds and /health/ready shows the DB status.
try {
  await connectDB();
} catch (error) {
  console.error('Database connection failed at startup:', error?.message || error);
}

const app = express();
const httpServer = createServer(app);
app.disable('x-powered-by');
app.set('query parser', 'simple');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(requestContext);

// Vercel runs this app as a serverless function: no long-lived server, so no
// listen() and no Socket.IO (WebSockets need an always-on host).
const IS_VERCEL = Boolean(process.env.VERCEL);

// Initialize Socket.IO
if (!IS_VERCEL) initSocket(httpServer);
// Vercel and Render both sit behind one proxy; trust it so rate limits see real client IPs.
if (IS_VERCEL || process.env.RENDER) app.set('trust proxy', 1);

// Configure CORS for the frontend. `FRONTEND_URL` may be a single origin
// or a comma-separated list of origins.
const rawFrontend = process.env.FRONTEND_URL || 'https://baadfaad.vercel.app';
const ALLOWED_ORIGINS = rawFrontend.split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);

if (process.env.NODE_ENV === 'production') {
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true
  }));
} else {
  // In development allow the requesting origin (reflect) so Vite on any port works.
  app.use(cors({ origin: true, credentials: true }));
  // Global CORS middleware above will handle preflight OPTIONS requests in development.
}
app.use(express.json({ limit: '10mb' }));

// Signed-in people are limited individually, not per IP: a whole table often
// shares one Wi-Fi address, and their screens refresh themselves.
const verifiedUserId = (req) => {
  if (req.user?.id) return req.user.id;
  try { return jwt.verify(req.get('authorization')?.replace(/^Bearer /, ''), process.env.JWT_SECRET).id; } catch { return null; }
};
const keyGenerator = (req) => {
  const id = verifiedUserId(req);
  return id ? `user:${id}` : ipKeyGenerator(req.ip);
};
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, keyGenerator, limit: (req) => (verifiedUserId(req) ? 1500 : 300), standardHeaders: 'draft-8', legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });
const nudgeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, keyGenerator, skip: (req) => req.method === 'GET', standardHeaders: 'draft-8', legacyHeaders: false });
const reminderLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, keyGenerator, skip: (req) => req.method !== 'POST' || req.path !== '/', standardHeaders: 'draft-8', legacyHeaders: false });
const expensiveLimiter = rateLimit({ keyGenerator, windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });
const mailLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false });
app.use('/api', apiLimiter);

const PORT = process.env.PORT || 5000;

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/health/ready', async (_req, res) => {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    return res.json({ status: 'ready', database: 'ok' });
  } catch (error) {
    // A short, secret-free reason so deploy problems can be diagnosed.
    const reason = !process.env.DATABASE_URL
      ? 'DATABASE_URL is not set'
      : error?.code || error?.cause?.code || error?.name || 'unknown';
    return res.status(503).json({ status: 'not-ready', database: 'unavailable', reason });
  }
});

// Mount API routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/participants', protectStrict, participantRoutes);
app.use('/api/mail', mailLimiter, mailRoutes);
app.use('/api/nudge', protectStrict, nudgeLimiter, nudgeRoutes);
app.get('/api/reminders/run', runJob);
app.use('/api/reminders', protectStrict, reminderLimiter, reminderRoutes);
app.use('/api/groups', protectStrict, groupRoutes);
app.use('/api/splits', protectStrict, splitRoutes);
app.use('/api/payment-profile', protectStrict, paymentProfileRoutes);
app.use('/api/receipts', protectStrict, receiptRoutes);
app.use('/api/session', protectStrict, sessionRoutes);
app.use('/api/bills', protectStrict, expensiveLimiter, billRoutes);
app.use('/api/payment', protectStrict, expensiveLimiter, paymentRoutes);

app.get('/', (req, res) => {
  res.send('Server is running!');
});

app.use(errorHandler);

export default app;

let stopReminderJob = () => {};
if (!IS_VERCEL) {
stopReminderJob = startReminderJob();
httpServer.listen(PORT, '0.0.0.0', () => {
  const frontend = (process.env.FRONTEND_URL || 'https://baadfaad.vercel.app').replace(/\/$/, '');
  const googleCallback = process.env.GOOGLE_CALLBACK_URL || 'not-set';
  console.log(`Server running on port ${PORT}`);
  console.log(`Frontend origin: ${frontend}`);
  console.log(`Google callback URL: ${googleCallback}`);
});
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopReminderJob();
  console.log(JSON.stringify({ level: 'info', message: 'Server shutdown requested', signal }));
  const forceTimer = setTimeout(() => process.exit(1), 10_000);
  forceTimer.unref();
  httpServer.close(async (error) => {
    try { await getPrisma().$disconnect(); } catch (disconnectError) { console.error('Database disconnect failed:', disconnectError); }
    clearTimeout(forceTimer);
    process.exit(error ? 1 : 0);
  });
}

if (!IS_VERCEL) {
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}
