import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { query } from '../db/connection';

const router = Router();

export function computeOwnerToken(ownerPin: string): string {
  return crypto
    .createHmac('sha256', ownerPin)
    .update('kirana-owner-session-v1')
    .digest('hex');
}

export async function requireOwnerPin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await query<{ owner_pin: string }>('SELECT owner_pin FROM settings WHERE id = 1');
    const settings = result.rows[0];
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
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/pin
router.post('/pin', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { pin } = req.body;
    if (!pin) {
      res.status(400).json({ ok: false, error: 'PIN required.' });
      return;
    }
    const result = await query<{ owner_pin: string }>('SELECT owner_pin FROM settings WHERE id = 1');
    const settings = result.rows[0];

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
  } catch (err) {
    next(err);
  }
});

export default router;
