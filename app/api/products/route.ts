import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStoreOwner } from '@/app/actions/auth';
import { invalidateStoreCache } from '@/app/actions/store';
import { invalidateCachedProducts } from '@/lib/server-cache';
import {
  buildNetlifyCacheHeaders,
  distributedCacheDelete,
  purgeNetlifyCacheTags,
} from '@/lib/distributed-cache';

// GET /api/products - Get products (optional filter by storeId)
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId');

    const products = await prisma.product.findMany({
      where: storeId ? { storeId } : undefined,
      include: { variants: true },
      orderBy: { createdAt: 'desc' },
    });

    const parsed = products.map((p) => ({
      ...p,
      images: JSON.parse(p.images || '[]'),
      tags: JSON.parse(p.tags || '[]'),
      variants: p.variants.map((v) => ({
        ...v,
        attributes: JSON.parse(v.attributes || '{}'),
      })),
    }));

    return NextResponse.json(parsed, {
      headers: buildNetlifyCacheHeaders({
        sMaxAgeSec: 20,
        staleWhileRevalidateSec: 90,
        varyQuery: ['storeId'],
        tags: [storeId ? `products-${storeId}` : 'products-all'],
      }),
    });
  } catch (error) {
    console.error('Error fetching products:', error);
    return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
  }
}

// POST /api/products - Create a new product (Store Owner / Super Admin only)
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { storeId, name, description, category, price, comparePrice, baseCurrency, images, stock, lowStockAlert, isFeatured, variants, tags } = body;

    if (!storeId || !name || price === undefined) {
      return NextResponse.json({ error: 'storeId, name, and price are required' }, { status: 400 });
    }

    try {
      await requireStoreOwner(storeId);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const newProduct = await prisma.product.create({
      data: {
        storeId,
        name,
        description: description || '',
        category: category || 'عام',
        price: parseFloat(price) || 0,
        comparePrice: comparePrice ? parseFloat(comparePrice) : null,
        baseCurrency: baseCurrency || 'SAR',
        images: JSON.stringify(images || []),
        stock: parseInt(stock) || 0,
        lowStockAlert: parseInt(lowStockAlert) || 5,
        isFeatured: !!isFeatured,
        tags: JSON.stringify(tags || []),
        variants: variants && variants.length > 0 ? {
          create: variants.map((v: any) => ({
            name: v.name,
            attributes: JSON.stringify(v.attributes || {}),
            priceOverride: v.priceOverride ? parseFloat(v.priceOverride) : null,
            stock: parseInt(v.stock) || 0,
            sku: v.sku || '',
          })),
        } : undefined,
      },
      include: { variants: true },
    });

    await invalidateStoreCache(storeId);
    invalidateCachedProducts(storeId);
    void distributedCacheDelete('products', [storeId]);
    void purgeNetlifyCacheTags([`products-${storeId}`, 'products-all']);

    return NextResponse.json({
      ...newProduct,
      images: JSON.parse(newProduct.images),
      tags: JSON.parse(newProduct.tags),
      variants: newProduct.variants.map((v) => ({
        ...v,
        attributes: JSON.parse(v.attributes || '{}'),
      })),
    });
  } catch (error) {
    console.error('Error creating product:', error);
    return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
  }
}
