'use server';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { requireStoreOwner, requireAuth } from '@/app/actions/auth';
import { invalidateCachedProducts, invalidateCachedNotifications } from '@/lib/server-cache';
import { distributedCacheDelete, purgeNetlifyCacheTags } from '@/lib/distributed-cache';

export async function createProductAction(data: any) {
  try {
    await requireAuth();
    await requireStoreOwner(data.storeId);
    
    // Fast selective query for baseCurrency only
    const store = await prisma.store.findUnique({
      where: { id: data.storeId },
      select: { baseCurrency: true, slug: true }
    });
    if (!store) throw new Error("Store not found");

    const product = await prisma.product.create({
      data: {
        id: data.id,
        storeId: data.storeId,
        baseCurrency: store.baseCurrency,
        name: data.name,
        description: data.description,
        price: data.price,
        comparePrice: data.comparePrice || data.compareAtPrice,
        stock: data.stock !== undefined ? data.stock : 9999,
        lowStockAlert: data.lowStockAlert !== undefined ? data.lowStockAlert : 0,
        images: JSON.stringify(data.images || []),
        category: data.category,
        tags: JSON.stringify(data.tags || []),
        isFeatured: data.isFeatured || false,
        variants: {
          create: data.variants ? data.variants.map((v: any) => ({
            name: v.name,
            attributes: typeof v.attributes === 'string' ? v.attributes : JSON.stringify(v.attributes || {}),
            priceOverride: v.priceOverride,
            stock: v.stock !== undefined ? v.stock : 9999,
            sku: v.sku
          })) : []
        }
      }
    });

    invalidateCachedProducts(data.storeId);
    invalidateCachedNotifications(data.storeId);
    void distributedCacheDelete('products', [data.storeId]);
    void purgeNetlifyCacheTags([`products-${data.storeId}`, 'products-all']);

    try {
      if (store.slug) {
        revalidatePath(`/store/${store.slug}`, 'page');
        revalidatePath(`/merchant/${store.slug}/products`, 'page');
        revalidatePath(`/merchant/${store.slug}/inventory`, 'page');
      }
    } catch (e) {}

    return { success: true, product };
  } catch (error: any) {
    console.error('Error creating product:', error);
    return { success: false, error: error.message || String(error) };
  }
}

export async function updateProductAction(id: string, data: any) {
  try {
    const existingProduct = await prisma.product.findUnique({ where: { id } });
    if (!existingProduct) throw new Error("Product not found");
    
    await requireStoreOwner(existingProduct.storeId);

    // First, delete existing variants to replace them with the new ones
    if (data.variants) {
      await prisma.productVariant.deleteMany({
        where: { productId: id }
      });
    }

    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.price !== undefined) updateData.price = data.price;
    if (data.comparePrice !== undefined || data.compareAtPrice !== undefined) {
      updateData.comparePrice = data.comparePrice || data.compareAtPrice;
    }
    if (data.stock !== undefined) updateData.stock = data.stock;
    if (data.lowStockAlert !== undefined) updateData.lowStockAlert = data.lowStockAlert;
    if (data.images !== undefined) updateData.images = JSON.stringify(data.images);
    if (data.category !== undefined) updateData.category = data.category;
    if (data.tags !== undefined) updateData.tags = JSON.stringify(data.tags);
    if (data.isFeatured !== undefined) updateData.isFeatured = data.isFeatured;

    if (data.variants) {
      updateData.variants = {
        create: data.variants.map((v: any) => ({
          name: v.name,
          attributes: typeof v.attributes === 'string' ? v.attributes : JSON.stringify(v.attributes || {}),
          priceOverride: v.priceOverride,
          stock: v.stock,
          sku: v.sku
        }))
      };
    }

    const product = await prisma.product.update({
      where: { id },
      data: updateData
    });
    invalidateCachedProducts(existingProduct.storeId);
    invalidateCachedNotifications(existingProduct.storeId);
    void distributedCacheDelete('products', [existingProduct.storeId]);
    void purgeNetlifyCacheTags([`products-${existingProduct.storeId}`, 'products-all']);
    try {
      revalidatePath(`/merchant/[slug]/inventory`, 'page');
      revalidatePath(`/merchant/[slug]/products`, 'page');
      revalidatePath(`/store/[slug]`, 'page');
    } catch (e) {}
    
    return { success: true, product };
  } catch (error: any) {
    console.error('Error updating product:', error);
    return { success: false, error: error.message || String(error) };
  }
}

export async function deleteProductAction(id: string) {
  try {
    const existingProduct = await prisma.product.findUnique({ where: { id } });
    if (!existingProduct) throw new Error("Product not found");
    
    await requireStoreOwner(existingProduct.storeId);

    await prisma.product.delete({
      where: { id }
    });
    invalidateCachedProducts(existingProduct.storeId);
    invalidateCachedNotifications(existingProduct.storeId);
    void distributedCacheDelete('products', [existingProduct.storeId]);
    void purgeNetlifyCacheTags([`products-${existingProduct.storeId}`, 'products-all']);
    return { success: true };
  } catch (error) {
    console.error('Error deleting product:', error);
    return { success: false, error };
  }
}
