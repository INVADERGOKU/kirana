import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import path from 'path';

import { runMigrations } from './db/migrations';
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
const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || 'development';

// --- Security middleware ---
app.use(helmet({
  contentSecurityPolicy: false, // Frontend handles its own CSP
}));

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
app.use(cors({
  origin: NODE_ENV === 'production' ? FRONTEND_URL : true,
  credentials: true,
}));

// Rate limiting for auth
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { error: 'Too many PIN attempts. Please wait 15 minutes.' },
});

// Rate limiting for general API
const generalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 300,
});

app.use('/api/auth', authLimiter);
app.use('/api', generalLimiter);

// --- Body parsing ---
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// --- Database setup ---
runMigrations();
seedDemo();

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

// --- Health check ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Serve frontend in production ---
if (NODE_ENV === 'production') {
  const frontendPath = path.join(__dirname, '../../frontend/dist');
  app.use(express.static(frontendPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
  });
}

// --- Error handler (must be last) ---
app.use(errorMiddleware);

app.listen(PORT, () => {
  console.log(`\n🏪 Kirana Store API running at http://localhost:${PORT}`);
  console.log(`   Environment: ${NODE_ENV}`);
  console.log(`   Database: ${process.env.DB_PATH || './kirana.db'}`);
  if (NODE_ENV === 'development') {
    console.log(`   Frontend: ${FRONTEND_URL}\n`);
  }
});

export default app;
