import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { recordPurchase, getPurchases } from '../repositories/purchaseRepository';

const router = Router();

const PurchaseSchema = z.object({
  supplier_id: z.number().nullable().optional(),
  notes: z.string().optional(),
  items: z.array(z.object({
    product_id: z.number({ invalid_type_error: 'Invalid product.' }),
    qty: z.number().positive('Quantity must be at least 1.'),
    cost_price: z.number().nonnegative('Purchase price must be 0 or more.'),
  })).min(1, 'Please add at least one product.'),
});

// POST /api/purchases
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = PurchaseSchema.parse(req.body);
    const result = await recordPurchase(data.items, data.supplier_id, data.notes);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/purchases
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const supplier_id = req.query.supplier_id ? Number(req.query.supplier_id) : undefined;
    const purchases = await getPurchases({ limit, supplier_id });
    res.json(purchases);
  } catch (err) {
    next(err);
  }
});

export default router;
