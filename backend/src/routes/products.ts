import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  getAllProducts, getProductById, createProduct, updateProduct,
  deleteProduct, getLowStockProducts, getProductByBarcode, bulkImportProducts,
  getDefaultLowStockThreshold
} from '../repositories/productRepository';

const router = Router();

// GET /api/products
router.get('/', (_req: Request, res: Response) => {
  const products = getAllProducts();
  res.json(products);
});

// GET /api/products/low-stock
router.get('/low-stock', (_req: Request, res: Response) => {
  res.json(getLowStockProducts());
});

// GET /api/products/barcode/:code
router.get('/barcode/:code', (req: Request, res: Response) => {
  const product = getProductByBarcode(req.params.code);
  if (!product) {
    res.status(404).json({ error: 'Product not found for this barcode.' });
    return;
  }
  res.json(product);
});

function mapExternalCategory(tags: string[] = []): string {
  const joined = tags.join(' ').toLowerCase();
  if (joined.includes('beverage') || joined.includes('soda') || joined.includes('juice') || joined.includes('coffee') || joined.includes('tea') || joined.includes('water')) return 'Beverages';
  if (joined.includes('biscuit') || joined.includes('cookie')) return 'Biscuits';
  if (joined.includes('snack') || joined.includes('chip') || joined.includes('namkeen')) return 'Snacks';
  if (joined.includes('noodle') || joined.includes('pasta') || joined.includes('instant')) return 'Instant Food';
  if (joined.includes('detergent') || joined.includes('clean') || joined.includes('dishwash') || joined.includes('household')) return 'Household';
  if (joined.includes('shampoo') || joined.includes('soap') || joined.includes('toothpaste') || joined.includes('hair') || joined.includes('skin') || joined.includes('cosmetic') || joined.includes('oil') && joined.includes('hair')) return 'Personal Care';
  if (joined.includes('salt') || joined.includes('flour') || joined.includes('atta') || joined.includes('rice') || joined.includes('spice') || joined.includes('food')) return 'Grocery';
  return 'Other';
}

// POST /api/products/scan-add
router.post('/scan-add', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { barcode } = z.object({ barcode: z.string().min(1, 'Barcode is required') }).parse(req.body);
    const code = barcode.trim();

    const existing = getProductByBarcode(code);
    if (existing) {
      res.json({ created: false, foundOnline: false, product: existing });
      return;
    }

    let name = `Product ${code}`;
    let brand: string | undefined;
    let size_variant: string | undefined;
    let category = 'Grocery';
    let foundOnline = false;

    try {
      const resp = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`, {
        signal: AbortSignal.timeout(2000),
        headers: { 'User-Agent': 'KiranaStoreApp/1.0' },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          status?: number;
          product?: {
            product_name?: string;
            product_name_en?: string;
            generic_name?: string;
            brands?: string;
            quantity?: string;
            categories_tags?: string[];
          };
        };
        if (data.status === 1 && data.product) {
          const p = data.product;
          const fetchedName = (p.product_name || p.product_name_en || p.generic_name || '').trim();
          if (fetchedName) {
            name = fetchedName;
            foundOnline = true;
          }
          if (p.brands) {
            brand = p.brands.split(',')[0].trim() || undefined;
          }
          if (p.quantity) {
            size_variant = p.quantity.trim() || undefined;
          }
          if (p.categories_tags?.length) {
            category = mapExternalCategory(p.categories_tags);
          }
        }
      }
    } catch {
      // Network timeout or offline: fall back to creating with barcode
    }

    const id = createProduct({
      name,
      category,
      brand,
      size_variant,
      barcode: code,
      sell_price: 0,
      cost_price: 0,
      stock: 0,
      low_stock_threshold: getDefaultLowStockThreshold(),
    });

    const createdProduct = getProductById(id);
    res.status(201).json({ created: true, foundOnline, product: createdProduct });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:id
router.get('/:id', (req: Request, res: Response) => {
  const product = getProductById(Number(req.params.id));
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json(product);
});

const ProductSchema = z.object({
  name: z.string().min(1, 'Product name is required'),
  category: z.string().default('General'),
  brand: z.string().nullish(),
  size_variant: z.string().nullish(),
  barcode: z.string().nullish(),
  sell_price: z.number({ invalid_type_error: 'Please enter the selling price.' }).min(0),
  cost_price: z.number({ invalid_type_error: 'Please enter the purchase price.' }).min(0),
  stock: z.number().min(0).default(0),
  low_stock_threshold: z.number().min(0).optional(),
  default_supplier_id: z.number().nullable().optional(),
});

// POST /api/products
router.post('/', (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ProductSchema.parse(req.body);
    const id = createProduct(data);
    res.status(201).json({ id, message: 'Product added successfully.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/products/:id
router.put('/:id', (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ProductSchema.parse(req.body);
    updateProduct(Number(req.params.id), {
      ...data,
      low_stock_threshold: data.low_stock_threshold ?? getDefaultLowStockThreshold(),
    });
    res.json({ ok: true, message: 'Product updated.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/products/:id
router.delete('/:id', (req: Request, res: Response) => {
  deleteProduct(Number(req.params.id));
  res.json({ ok: true, message: 'Product removed.' });
});

// POST /api/products/bulk-import
router.post('/bulk-import', (req: Request, res: Response, next: NextFunction) => {
  try {
    const BulkSchema = z.object({
      products: z.array(z.object({
        name: z.string().min(1),
        category: z.string().default('General'),
        brand: z.string().optional(),
        size_variant: z.string().optional(),
        barcode: z.string().optional(),
        sell_price: z.number().min(0),
        cost_price: z.number().min(0),
        stock: z.number().min(0).default(0),
        low_stock_threshold: z.number().min(0).optional(),
      }))
    });
    const { products } = BulkSchema.parse(req.body);
    const count = bulkImportProducts(products);
    res.status(201).json({ count, message: `${count} products imported.` });
  } catch (err) {
    next(err);
  }
});

export default router;
