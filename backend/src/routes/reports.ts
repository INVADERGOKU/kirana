import { Router, Request, Response, NextFunction } from 'express';
import { getReports } from '../repositories/dashboardRepository';

const router = Router();

// GET /api/reports?period=today|week|month&days=30
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const period = (req.query.period as 'today' | 'week' | 'month' | 'custom') || 'today';
    const days = req.query.days ? Number(req.query.days) : 30;
    const data = await getReports(period, days);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
