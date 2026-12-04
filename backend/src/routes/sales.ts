import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { completeSale, getSales, getSaleById } from '../repositories/saleRepository';

const router = Router();

const SaleSchema = z.object({
  items: z.array(z.object({
    product_id: z.number({ invalid_type_error: 'Invalid product.' }),
    qty: z.number().positive('Quantity must be at least 1.'),
  })).min(1, 'Please add at least one product to the sale.'),
  payment_type: z.enum(['cash', 'upi', 'other']).default('cash'),
  notes: z.string().optional(),
});

// POST /api/sales
router.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = SaleSchema.parse(req.body);
    const result = completeSale(data.items, data.payment_type, data.notes);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/sales
router.get('/', (req: Request, res: Response) => {
  const limit = req.query.limit ? Number(req.query.limit) : 50;
  const date = req.query.date as string | undefined;
  const rawPeriod = req.query.period as string | undefined;
  const period = (rawPeriod === 'today' || rawPeriod === 'week' || rawPeriod === 'month') ? rawPeriod : undefined;
  const payment_type = req.query.payment_type as string | undefined;
  const sales = getSales({ limit, date, period, payment_type });
  res.json(sales);
});

// GET /api/sales/:id
router.get('/:id', (req: Request, res: Response) => {
  const sale = getSaleById(Number(req.params.id));
  if (!sale) {
    res.status(404).json({ error: 'Sale not found.' });
    return;
  }
  res.json(sale);
});

export default router;
