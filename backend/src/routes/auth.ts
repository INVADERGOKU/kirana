import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { getDb } from '../db/connection';

const router = Router();

export function computeOwnerToken(ownerPin: string): string {
  return crypto
    .createHmac('sha256', ownerPin)
    .update('kirana-owner-session-v1')
    .digest('hex');
}

export function requireOwnerPin(req: Request, res: Response, next: NextFunction): void {
  const db = getDb();
  const settings = db.prepare('SELECT owner_pin FROM settings WHERE id = 1').get() as { owner_pin: string } | undefined;
  if (!settings) {
    res.status(500).json({ error: 'Settings not found.' });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const pinHeader = String(req.headers['x-owner-pin'] || '').trim();
  const expectedToken = computeOwnerToken(settings.owner_pin);

  if (bearerToken === expectedToken || pinHeader === settings.owner_pin) {
    next();
    return;
  }

  res.status(401).json({ error: 'Owner PIN required.' });
}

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
  if (!ok) {
    res.json({ ok: false });
    return;
  }
  res.json({ ok: true, token: computeOwnerToken(settings.owner_pin) });
});

export default router;
