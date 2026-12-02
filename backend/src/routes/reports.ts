import { Router, Request, Response } from 'express';
import { getReports } from '../repositories/dashboardRepository';

const router = Router();

// GET /api/reports?period=today|week|month&days=30
router.get('/', (req: Request, res: Response) => {
  const period = (req.query.period as 'today' | 'week' | 'month' | 'custom') || 'today';
  const days = req.query.days ? Number(req.query.days) : 30;
  const data = getReports(period, days);
  res.json(data);
});

export default router;
