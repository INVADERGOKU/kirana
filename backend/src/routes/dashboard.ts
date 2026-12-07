import { Router, Request, Response, NextFunction } from 'express';
import { getDashboard } from '../repositories/dashboardRepository';

const router = Router();

// GET /api/dashboard
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await getDashboard();
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
