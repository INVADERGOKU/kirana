import app, { ensureDbReady } from './app';

const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || 'development';
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://localhost:5173';

if (!process.env.VERCEL && require.main === module) {
  ensureDbReady()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`\n🏪 Kirana Store API running at http://localhost:${PORT}`);
        console.log(`   Environment: ${NODE_ENV}`);
        console.log(`   Database: PostgreSQL (${process.env.STORE_TIMEZONE || 'Asia/Kolkata'})`);
        if (NODE_ENV === 'development') {
          console.log(`   Frontend: ${FRONTEND_URL}\n`);
        }
      });
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}

export default app;
