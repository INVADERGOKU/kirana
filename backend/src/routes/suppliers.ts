import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  getAllSuppliers, getSupplierById, createSupplier, updateSupplier,
  deleteSupplier, getSupplierWithProducts, getAllSuppliersWithProducts,
  linkProductToSupplier, unlinkProductFromSupplier
} from '../repositories/supplierRepository';

const router = Router();

// GET /api/suppliers
router.get('/', (_req: Request, res: Response) => {
  const withProducts = getAllSuppliersWithProducts();
  res.json(withProducts);
});

// GET /api/suppliers/:id
router.get('/:id', (req: Request, res: Response) => {
  const supplier = getSupplierWithProducts(Number(req.params.id));
  if (!supplier) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  res.json(supplier);
});

const SupplierSchema = z.object({
  name: z.string().min(1, 'Supplier name is required'),
  phone: z.string().optional(),
  notes: z.string().optional(),
});

// POST /api/suppliers
router.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = SupplierSchema.parse(req.body);
    const id = createSupplier(data);
    res.status(201).json({ id, message: 'Supplier added.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/suppliers/:id
router.put('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = SupplierSchema.parse(req.body);
    updateSupplier(Number(req.params.id), data);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/suppliers/:id
router.delete('/:id', (req: Request, res: Response) => {
  deleteSupplier(Number(req.params.id));
  res.json({ ok: true });
});

// POST /api/suppliers/:id/products
router.post('/:id/products', (req: Request, res: Response, next: NextFunction) => {
  try {
    const { product_id } = z.object({ product_id: z.number() }).parse(req.body);
    linkProductToSupplier(Number(req.params.id), product_id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/suppliers/:id/products/:productId
router.delete('/:id/products/:productId', (req: Request, res: Response) => {
  unlinkProductFromSupplier(Number(req.params.id), Number(req.params.productId));
  res.json({ ok: true });
});

export default router;
