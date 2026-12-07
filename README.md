# Kirana Store Management App

A mobile-first, full-stack Kirana Store Management App built with **React + TypeScript + Vite + Tailwind CSS** on the frontend and **Node.js + Express + TypeScript + SQLite** (PostgreSQL-ready) on the backend.

## Features

- **Home Dashboard**: Today's Sales, Estimated Profit, Products Sold, Low Stock count, quick actions, low-stock alerts, and recent sales.
- **Fast New Sale**: Searchable product list, one-tap `− / +` quantity controls, Cash / UPI / Other payment types, automatic stock validation & deduction.
- **Products & Stock**: Category chips, search by name/brand/category/barcode, All / Low Stock / Out of Stock filters, margin per unit, Add/Edit product modal.
- **Add Purchase**: Record incoming stock from suppliers, automatically update stock & cost price.
- **Suppliers**: Manage suppliers, phone numbers, notes, and linked products.
- **Owner PIN Protection**: Protects Sales & Profit reports, Sales History, and Expenses (`Default demo PIN: 1234`).
- **Reports & Expenses**: Today / This Week / This Month summaries, Gross Profit, Expenses, Estimated Net Profit, payment breakdown, top products.
- **CSV Import & Export**: Bulk import your real shop catalog from CSV or export a backup anytime in **Settings**.
- **PWA & Offline Indicator**: Installable mobile web app with app-shell & product catalog caching and clear offline indicator.

---

## Project Structure

```
kirana_products_v2/
├── backend/
│   ├── src/
│   │   ├── db/            # SQLite connection, migrations, demo seed
│   │   ├── middleware/    # Human-friendly error handler
│   │   ├── repositories/  # Transactional DB queries
│   │   ├── routes/        # REST API endpoints
│   │   ├── types/         # TypeScript interfaces
│   │   ├── __tests__/     # Automated business logic tests
│   │   └── index.ts       # Express app entry point
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── public/            # PWA manifest, service worker, favicon
│   ├── src/
│   │   ├── components/    # Modal, PinModal, ProductCard, Toast, States
│   │   ├── pages/         # Home, Sale, Products, Purchase, Reports, Suppliers, Settings, SalesHistory, Expenses
│   │   ├── services/      # Typed API client
│   │   ├── utils/         # Money, date, category helpers
│   │   └── App.tsx
│   └── package.json
└── database/
    └── migrations/
        └── 001_initial_postgres.sql
```

---

## Setup & Local Development

### 1. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
The API server starts on `http://localhost:3001`, runs database migrations, and seeds 15 non-dairy demo products and 3 suppliers automatically if the database is empty.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
The frontend starts on `https://localhost:5173` (using Vite `basicSsl` for camera barcode scanning) and proxies `/api` requests to `http://localhost:3001`.

---

## Demo Credentials
- **Shop Name**: Shree Kirana Store
- **Owner PIN**: `1234` (can be changed in **Settings → Owner PIN**)

---

## Automated Tests
Run the critical business logic tests (sale stock deduction, purchase stock increase, insufficient stock rollback, profit calculation, dashboard totals):
```bash
cd backend
npm test
```

---

## Production Deployment (Vercel + PostgreSQL)

1. **Create a free PostgreSQL database** (e.g. [Neon](https://neon.tech) or [Supabase](https://supabase.com)) and copy its `DATABASE_URL` connection string.
2. **Deploy to Vercel**:
   - Import this GitHub repository in [Vercel](https://vercel.com/new) (keep root directory as `./`).
   - `vercel.json` automatically builds `backend` + `frontend` and serves `/api/*` via `api/index.js`.
   - Add environment variables in Vercel Project Settings:
     - `DATABASE_URL` = your PostgreSQL connection string
     - `STORE_TIMEZONE` = `Asia/Kolkata`
     - `NODE_ENV` = `production`
     - `FRONTEND_URL` = your `https://<app>.vercel.app` URL
3. **First Boot**: The API automatically runs `migrations` and seeds 15 demo products and 3 suppliers if the database is empty (or run `database/migrations/001_initial_postgres.sql` manually).
4. **Security Checklist**:
   - Change the default Owner PIN (`1234`) immediately in **Settings → Owner PIN**.
   - Set your real **Shop Name** in Settings and export CSV backups periodically via **Settings → Export CSV**.

---

## Standalone Node Deployment (Optional)
1. **Build Frontend & Backend**:
   ```bash
   cd frontend && npm run build
   cd ../backend && npm run build
   NODE_ENV=production PORT=3001 DATABASE_URL=postgresql://... node dist/index.js
   ```
   In `NODE_ENV=production` (outside Vercel), the Express server serves the built `frontend/dist` static files.

---

## API Documentation

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/dashboard` | Today's sales, profit, units, low stock count |
| `GET` | `/api/products` | List active products |
| `GET` | `/api/products/low-stock` | List low/out-of-stock products |
| `GET` | `/api/products/barcode/:code` | Lookup product by barcode |
| `POST` | `/api/products` | Add a product |
| `PUT` | `/api/products/:id` | Update a product |
| `DELETE` | `/api/products/:id` | Soft-delete a product |
| `POST` | `/api/products/bulk-import` | Bulk import products |
| `GET` | `/api/suppliers` | List suppliers with linked products |
| `POST` | `/api/suppliers` | Add supplier |
| `PUT` | `/api/suppliers/:id` | Update supplier |
| `DELETE` | `/api/suppliers/:id` | Delete supplier |
| `POST` | `/api/sales` | Complete sale (transactional) |
| `GET` | `/api/sales` | List sales with items |
| `POST` | `/api/purchases` | Record purchase & increase stock (transactional) |
| `GET` | `/api/purchases` | List purchases |
| `GET` | `/api/reports?period=today\|week\|month` | Financial reports |
| `GET` | `/api/expenses` | List expenses |
| `POST` | `/api/expenses` | Add expense |
| `DELETE` | `/api/expenses/:id` | Delete expense |
| `POST` | `/api/auth/pin` | Verify Owner PIN |
| `GET` | `/api/settings` | Get shop settings |
| `PUT` | `/api/settings` | Update shop settings |
| `POST` | `/api/settings/change-pin` | Change Owner PIN |
