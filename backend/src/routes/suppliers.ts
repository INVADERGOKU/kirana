import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  createSupplier, updateSupplier, deleteSupplier,
  getSupplierWithProducts, getAllSuppliersWithProducts,
  linkProductToSupplier, unlinkProductFromSupplier
} from '../repositories/supplierRepository';

const router = Router();

// GET /api/suppliers
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const withProducts = await getAllSuppliersWithProducts();
    res.json(withProducts);
  } catch (err) {
    next(err);
  }
});

// GET /api/suppliers/:id
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const supplier = await getSupplierWithProducts(Number(req.params.id));
    if (!supplier) {
      res.status(404).json({ error: 'Supplier not found.' });
      return;
    }
    res.json(supplier);
  } catch (err) {
    next(err);
  }
});

const SupplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required'),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

// POST /api/suppliers
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = SupplierSchema.parse(req.body);
    const id = await createSupplier(data);
    res.status(201).json({ id, message: 'Supplier added.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/suppliers/:id
router.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = SupplierSchema.parse(req.body);
    await updateSupplier(Number(req.params.id), data);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/suppliers/:id
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteSupplier(Number(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/suppliers/:id/products
router.post('/:id/products', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { product_id } = z.object({ product_id: z.number() }).parse(req.body);
    await linkProductToSupplier(Number(req.params.id), product_id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/suppliers/:id/products/:productId
router.delete('/:id/products/:productId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await unlinkProductFromSupplier(Number(req.params.id), Number(req.params.productId));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
