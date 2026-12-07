import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'path';

import { seedDemo } from './db/seed';
import { errorMiddleware } from './middleware/errorHandler';

import productRoutes from './routes/products';
import supplierRoutes from './routes/suppliers';
import saleRoutes from './routes/sales';
import purchaseRoutes from './routes/purchases';
import expenseRoutes from './routes/expenses';
import dashboardRoutes from './routes/dashboard';
import reportRoutes from './routes/reports';
import settingsRoutes from './routes/settings';
import authRoutes, { requireOwnerPin } from './routes/auth';

dotenv.config();

const app = express();
const NODE_ENV = process.env.NODE_ENV || 'development';
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://localhost:5173';

// Required behind Vercel / reverse proxies for express-rate-limit
app.set('trust proxy', 1);

// --- Security middleware ---
app.use(helmet({
  contentSecurityPolicy: false,
}));

app.use(cors({
  origin: NODE_ENV === 'production' ? (FRONTEND_URL ? [FRONTEND_URL] : true) : true,
  credentials: true,
}));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many PIN attempts. Please wait 15 minutes.' },
});

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
});

app.use('/api/auth', authLimiter);
app.use('/api', generalLimiter);

// --- Body parsing ---
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// --- Health check (does not block on DB init) ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Lazy one-time DB migration & demo seed (serverless-safe) ---
let dbReadyPromise: Promise<void> | null = null;

export function ensureDbReady(): Promise<void> {
  if (!dbReadyPromise) {
    dbReadyPromise = seedDemo().catch((err) => {
      dbReadyPromise = null;
      throw err;
    });
  }
  return dbReadyPromise;
}

app.use('/api', async (_req, _res, next) => {
  try {
    await ensureDbReady();
    next();
  } catch (err) {
    next(err);
  }
});

// --- API Routes ---
app.use('/api/products', productRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/expenses', requireOwnerPin, expenseRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', requireOwnerPin, reportRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/auth', authRoutes);

// --- Serve frontend when running standalone Node server in production ---
if (NODE_ENV === 'production' && !process.env.VERCEL) {
  const frontendPath = path.join(__dirname, '../../frontend/dist');
  app.use(express.static(frontendPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
  });
}

// --- Error handler (must be last) ---
app.use(errorMiddleware);

export default app;
