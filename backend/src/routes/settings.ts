import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query } from '../db/connection';
import { Settings } from '../types';
import { computeOwnerToken } from './auth';

const router = Router();

// GET /api/settings
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query<Omit<Settings, 'owner_pin'>>(
      'SELECT id, shop_name, currency, low_stock_default FROM settings WHERE id = 1'
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PUT /api/settings
router.put('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      shop_name: z.string().min(1, 'Shop name is required').optional(),
      currency: z.string().optional(),
      low_stock_default: z.number().min(0).optional(),
    });
    const data = schema.parse(req.body);

    if (data.shop_name !== undefined) {
      await query('UPDATE settings SET shop_name = $1, updated_at = NOW() WHERE id = 1', [data.shop_name]);
    }
    if (data.currency !== undefined) {
      await query('UPDATE settings SET currency = $1, updated_at = NOW() WHERE id = 1', [data.currency]);
    }
    if (data.low_stock_default !== undefined) {
      await query('UPDATE settings SET low_stock_default = $1, updated_at = NOW() WHERE id = 1', [data.low_stock_default]);
    }

    res.json({ ok: true, message: 'Settings saved.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/settings/change-pin
router.post('/change-pin', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      current_pin: z.string().min(4, 'Current PIN required'),
      new_pin: z.string().min(4, 'New PIN must be at least 4 digits'),
    });
    const { current_pin, new_pin } = schema.parse(req.body);
    const result = await query<{ owner_pin: string }>('SELECT owner_pin FROM settings WHERE id = 1');
    const settings = result.rows[0];

    if (!settings || settings.owner_pin !== current_pin) {
      res.status(401).json({ error: 'Current PIN is incorrect.' });
      return;
    }

    await query('UPDATE settings SET owner_pin = $1, updated_at = NOW() WHERE id = 1', [new_pin]);
    res.json({ ok: true, message: 'PIN changed successfully.', token: computeOwnerToken(new_pin) });
  } catch (err) {
    next(err);
  }
});

export default router;
