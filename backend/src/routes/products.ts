import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  getAllProducts, getProductById, createProduct, updateProduct, setProductBarcode,
  deleteProduct, getLowStockProducts, getProductByBarcode, bulkImportProducts,
  getDefaultLowStockThreshold
} from '../repositories/productRepository';

const router = Router();

// GET /api/products
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const products = await getAllProducts();
    res.json(products);
  } catch (err) {
    next(err);
  }
});

// GET /api/products/low-stock
router.get('/low-stock', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await getLowStockProducts());
  } catch (err) {
    next(err);
  }
});

// GET /api/products/barcode/:code
router.get('/barcode/:code', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const product = await getProductByBarcode(req.params.code);
    if (!product) {
      res.status(404).json({ error: 'Product not found for this barcode.' });
      return;
    }
    res.json(product);
  } catch (err) {
    next(err);
  }
});

function mapExternalCategory(tags: string[] = []): string {
  const joined = tags.join(' ').toLowerCase();
  if (joined.includes('beverage') || joined.includes('soda') || joined.includes('juice') || joined.includes('coffee') || joined.includes('tea') || joined.includes('water') || joined.includes('drink')) return 'Beverages';
  if (joined.includes('biscuit') || joined.includes('cookie')) return 'Biscuits';
  if (joined.includes('snack') || joined.includes('chip') || joined.includes('namkeen')) return 'Snacks';
  if (joined.includes('noodle') || joined.includes('pasta') || joined.includes('instant')) return 'Instant Food';
  if (joined.includes('detergent') || joined.includes('clean') || joined.includes('dishwash') || joined.includes('household')) return 'Household';
  if (joined.includes('shampoo') || joined.includes('soap') || joined.includes('toothpaste') || joined.includes('hair') || joined.includes('skin') || joined.includes('cosmetic') || joined.includes('personal care')) return 'Personal Care';
  if (joined.includes('salt') || joined.includes('flour') || joined.includes('atta') || joined.includes('rice') || joined.includes('spice') || joined.includes('food') || joined.includes('grocery')) return 'Grocery';
  return 'Other';
}

interface OnlineLookupResult {
  foundOnline: boolean;
  source?: string;
  name?: string;
  brand?: string;
  size_variant?: string;
  category: string;
  sell_price?: number;
}

async function queryOpenFacts(baseUrl: string, source: string, code: string): Promise<OnlineLookupResult | null> {
  const resp = await fetch(`${baseUrl}/api/v2/product/${encodeURIComponent(code)}.json`, {
    signal: AbortSignal.timeout(4500),
    headers: { 'User-Agent': 'KiranaStoreApp/1.0' },
  });
  if (!resp.ok) return null;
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
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  const name = (p.product_name || p.product_name_en || p.generic_name || '').trim();
  if (!name) return null;
  return {
    foundOnline: true,
    source,
    name,
    brand: p.brands ? p.brands.split(',')[0].trim() || undefined : undefined,
    size_variant: p.quantity ? p.quantity.trim() || undefined : undefined,
    category: p.categories_tags?.length ? mapExternalCategory(p.categories_tags) : 'Grocery',
  };
}

async function queryUpcItemDb(code: string): Promise<OnlineLookupResult | null> {
  const resp = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`, {
    signal: AbortSignal.timeout(4500),
    headers: { 'User-Agent': 'KiranaStoreApp/1.0' },
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    code?: string;
    items?: Array<{
      title?: string;
      brand?: string;
      size?: string;
      weight?: string;
      category?: string;
      currency?: string;
      lowest_recorded_price?: number;
      offers?: Array<{ currency?: string; price?: number }>;
    }>;
  };
  if (data.code !== 'OK' || !data.items?.length) return null;
  const item = data.items[0];
  const name = (item.title || '').trim();
  if (!name) return null;

  let sell_price: number | undefined;
  const inrOffer = item.offers?.find(o => o.currency === 'INR' && typeof o.price === 'number' && o.price > 0);
  if (inrOffer?.price) {
    sell_price = inrOffer.price;
  } else if (item.currency === 'INR' && typeof item.lowest_recorded_price === 'number' && item.lowest_recorded_price > 0) {
    sell_price = item.lowest_recorded_price;
  }

  return {
    foundOnline: true,
    source: 'UPCitemdb',
    name,
    brand: item.brand?.trim() || undefined,
    size_variant: (item.size || item.weight || '').trim() || undefined,
    category: item.category ? mapExternalCategory([item.category]) : 'Grocery',
    sell_price,
  };
}

async function lookupBarcodeOnline(code: string): Promise<OnlineLookupResult> {
  const results = await Promise.allSettled([
    queryOpenFacts('https://world.openfoodfacts.org', 'OpenFoodFacts', code),
    queryOpenFacts('https://world.openbeautyfacts.org', 'OpenBeautyFacts', code),
    queryOpenFacts('https://world.openproductsfacts.org', 'OpenProductsFacts', code),
    queryUpcItemDb(code),
  ]);

  for (const res of results) {
    if (res.status === 'fulfilled' && res.value) {
      return res.value;
    }
  }
  return { foundOnline: false, category: 'Grocery' };
}

// GET /api/products/lookup/:code (checks store DB first, then online databases without creating dummy rows)
router.get('/lookup/:code', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const code = req.params.code.trim();
    const existing = await getProductByBarcode(code);
    if (existing) {
      res.json({ foundInStore: true, foundOnline: false, barcode: code, product: existing });
      return;
    }
    const online = await lookupBarcodeOnline(code);
    res.json({
      foundInStore: false,
      barcode: code,
      ...online,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/scan-add
router.post('/scan-add', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { barcode } = z.object({ barcode: z.string().min(1, 'Barcode is required') }).parse(req.body);
    const code = barcode.trim();

    const existing = await getProductByBarcode(code);
    if (existing) {
      res.json({ created: false, foundOnline: false, product: existing });
      return;
    }

    const online = await lookupBarcodeOnline(code);

    const id = await createProduct({
      name: online.name || `Product ${code}`,
      category: online.category,
      brand: online.brand,
      size_variant: online.size_variant,
      barcode: code,
      sell_price: online.sell_price ?? 0,
      cost_price: 0,
      stock: 0,
      low_stock_threshold: await getDefaultLowStockThreshold(),
    });

    const createdProduct = await getProductById(id);
    res.status(201).json({ created: true, foundOnline: online.foundOnline, product: createdProduct });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:id
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const product = await getProductById(Number(req.params.id));
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json(product);
  } catch (err) {
    next(err);
  }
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
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ProductSchema.parse(req.body);
    const id = await createProduct(data);
    res.status(201).json({ id, message: 'Product added successfully.' });
  } catch (err) {
    next(err);
  }
});

// PUT /api/products/:id
router.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = ProductSchema.parse(req.body);
    await updateProduct(Number(req.params.id), {
      ...data,
      low_stock_threshold: data.low_stock_threshold ?? (await getDefaultLowStockThreshold()),
    });
    res.json({ ok: true, message: 'Product updated.' });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/products/:id/barcode
router.patch('/:id/barcode', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { barcode } = z.object({ barcode: z.string().min(1, 'Barcode is required') }).parse(req.body);
    const updated = await setProductBarcode(Number(req.params.id), barcode);
    res.json({ ok: true, product: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/products/:id
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await deleteProduct(Number(req.params.id));
    res.json({ ok: true, message: 'Product removed.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/bulk-import
router.post('/bulk-import', async (req: Request, res: Response, next: NextFunction) => {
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
    const count = await bulkImportProducts(products);
    res.status(201).json({ count, message: `${count} products imported.` });
  } catch (err) {
    next(err);
  }
});

export default router;
