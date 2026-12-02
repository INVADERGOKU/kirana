import { Router, Request, Response } from 'express';
import { getDb } from '../db/connection';

const router = Router();

// POST /api/auth/pin
router.post('/pin', (req: Request, res: Response) => {
  const { pin } = req.body;
  if (!pin) {
    res.status(400).json({ ok: false, error: 'PIN required.' });
    return;
  }
  const db = getDb();
  const settings = db.prepare('SELECT owner_pin FROM settings WHERE id = 1').get() as { owner_pin: string } | undefined;

  if (!settings) {
    res.status(500).json({ ok: false, error: 'Settings not found.' });
    return;
  }

  const ok = settings.owner_pin === String(pin);
  res.json({ ok });
});

export default router;
