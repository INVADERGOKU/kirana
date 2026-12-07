import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { query } from '../db/connection';
import { Expense } from '../types';

const router = Router();

const ExpenseSchema = z.object({
  name: z.string().min(1, 'Expense name is required'),
  amount: z.number().positive('Amount must be greater than 0'),
  category: z.string().default('Other'),
  notes: z.string().optional(),
});

// GET /api/expenses
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const result = await query<Expense>(
      'SELECT * FROM expenses ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/expenses
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ExpenseSchema.parse(req.body);
    const result = await query<{ id: number }>(
      'INSERT INTO expenses (name, amount, category, notes) VALUES ($1, $2, $3, $4) RETURNING id',
      [data.name, data.amount, data.category, data.notes || null]
    );
    res.status(201).json({ id: result.rows[0].id, message: 'Expense recorded.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/expenses/:id
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await query('DELETE FROM expenses WHERE id = $1', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
