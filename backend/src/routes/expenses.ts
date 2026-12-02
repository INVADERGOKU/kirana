import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { getDb } from '../db/connection';
import { Expense } from '../types';

const router = Router();

const ExpenseSchema = z.object({
  name: z.string().min(1, 'Expense name is required'),
  amount: z.number().positive('Amount must be greater than 0'),
  category: z.string().default('Other'),
  notes: z.string().optional(),
});

// GET /api/expenses
router.get('/', (req: Request, res: Response) => {
  const db = getDb();
  const limit = req.query.limit ? Number(req.query.limit) : 50;
  const expenses = db.prepare(
    'SELECT * FROM expenses ORDER BY created_at DESC LIMIT ?'
  ).all(limit) as Expense[];
  res.json(expenses);
});

// POST /api/expenses
router.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ExpenseSchema.parse(req.body);
    const db = getDb();
    const result = db.prepare(
      'INSERT INTO expenses (name, amount, category, notes) VALUES (?, ?, ?, ?)'
    ).run(data.name, data.amount, data.category, data.notes || null);
    res.status(201).json({ id: result.lastInsertRowid, message: 'Expense recorded.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/expenses/:id
router.delete('/:id', (req: Request, res: Response) => {
  const db = getDb();
  db.prepare('DELETE FROM expenses WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

export default router;
