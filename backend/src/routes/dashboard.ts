import { Router, Request, Response } from 'express';
import { getDashboard, getReports } from '../repositories/dashboardRepository';

const router = Router();

// GET /api/dashboard
router.get('/', (_req: Request, res: Response) => {
  const data = getDashboard();
  res.json(data);
});

export default router;
