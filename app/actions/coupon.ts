'use server';

import prisma from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { requireStoreOwner } from '@/app/actions/auth';
import { getCachedCoupons, setCachedCoupons, invalidateCachedCoupons } from '@/lib/server-cache';

export async function getActiveStoreCouponsAction(storeId: string, forceFresh = false) {
  if (!storeId) return [];
  if (!forceFresh) {
    const cached = getCachedCoupons(storeId);
    if (cached) {
      return cached;
    }
  }

  try {
    const coupons = await prisma.coupon.findMany({
      where: {
        storeId,
        isActive: true,
        isPublic: true,
      },
      select: {
        id: true,
        code: true,
        discount: true,
        type: true,
        maxUses: true,
        usageCount: true,
        expiry: true,
        appliesTo: true,
        isActive: true,
        isPublic: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    setCachedCoupons(storeId, coupons, 5_000);
    return coupons;
  } catch (error) {
    console.error('Error fetching active store coupons:', error);
    return [];
  }
}

export async function getCouponsAction(storeId: string) {
  try {
    await requireStoreOwner(storeId);
    const coupons = await prisma.coupon.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' }
    });
    return coupons;
  } catch (error) {
    console.error('Error fetching coupons:', error);
    return [];
  }
}

export async function createCouponAction(data: {
  storeId: string;
  code: string;
  discount: number;
  type: string;
  maxUses: number;
  expiry?: string | null;
  appliesTo?: string;
  isPublic?: boolean;
}) {
  try {
    await requireStoreOwner(data.storeId);
    const cleanCode = data.code.trim().toUpperCase();
    // Check if code already exists
    const existing = await prisma.coupon.findUnique({
      where: {
        storeId_code: {
          storeId: data.storeId,
          code: cleanCode
        }
      }
    });
    if (existing) {
      return { success: false, error: 'كود الخصم مستخدم مسبقاً في هذا المتجر' };
    }

    const coupon = await prisma.coupon.create({
      data: {
        storeId: data.storeId,
        code: cleanCode,
        type: data.type,
        expiry: data.expiry ? new Date(data.expiry) : null,
        discount: Number(data.discount) || 0,
        maxUses: Number(data.maxUses) || 0,
        appliesTo: data.appliesTo || 'all',
        isPublic: data.isPublic !== false,
      }
    });

    invalidateCachedCoupons(data.storeId);

    // Attempt to get the store slug to revalidate path
    try {
      const store = await prisma.store.findUnique({ where: { id: data.storeId } });
      if (store) {
        revalidatePath(`/merchant/${store.slug}/coupons`, 'page');
        revalidatePath(`/store/${store.slug}`, 'page');
      }
    } catch (revalidateError) {
      console.warn('Revalidate error (safe to ignore):', revalidateError);
    }
    
    return { success: true, coupon };
  } catch (error: any) {
    console.error('Error creating coupon:', error);
    return { success: false, error: error.message || String(error) };
  }
}

export async function toggleCouponVisibilityAction(
  id: string,
  storeId: string,
  slug: string,
  isPublic: boolean
) {
  try {
    await requireStoreOwner(storeId);
    const updated = await prisma.coupon.updateMany({
      where: { id, storeId },
      data: { isPublic: Boolean(isPublic) },
    });
    if (updated.count === 0) {
      return { success: false, error: 'الكوبون غير موجود في هذا المتجر' };
    }
    invalidateCachedCoupons(storeId);
    try {
      revalidatePath(`/merchant/${slug}/coupons`, 'page');
      revalidatePath(`/store/${slug}`, 'page');
    } catch (e) {
      console.warn('Revalidate error (safe to ignore):', e);
    }
    return { success: true };
  } catch (error: any) {
    console.error('Error toggling coupon visibility:', error);
    return { success: false, error: error.message || String(error) };
  }
}

export async function deleteCouponAction(id: string, storeId: string, slug: string) {
  try {
    await requireStoreOwner(storeId);
    await prisma.coupon.deleteMany({
      where: {
        id,
        storeId,
      }
    });
    invalidateCachedCoupons(storeId);
    try {
      revalidatePath(`/merchant/${slug}/coupons`, 'page');
      revalidatePath(`/store/${slug}`, 'page');
    } catch (e) {
      console.warn('Revalidate error (safe to ignore):', e);
    }
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting coupon:', error);
    return { success: false, error: error.message || String(error) };
  }
}

export async function validateCouponAction(code: string, storeId: string, cartProductIds?: string[]) {
  try {
    const coupon = await prisma.coupon.findUnique({
      where: {
        storeId_code: {
          storeId,
          code: code.toUpperCase()
        }
      }
    });

    if (!coupon) return { valid: false, error: 'كود الخصم غير صحيح' };
    if (!coupon.isActive) return { valid: false, error: 'كود الخصم موقوف مؤقتاً' };
    if (coupon.maxUses > 0 && coupon.usageCount >= coupon.maxUses) return { valid: false, error: 'تم استنفاد الحد الأقصى لاستخدام الكوبون' };
    if (coupon.expiry && new Date() > coupon.expiry) return { valid: false, error: 'عذراً، كود الخصم منتهي الصلاحية' };

    // Check if coupon is scoped to specific products/services
    if (coupon.appliesTo && coupon.appliesTo !== 'all') {
      try {
        const allowedIds: string[] = JSON.parse(coupon.appliesTo);
        if (Array.isArray(allowedIds) && allowedIds.length > 0 && cartProductIds && cartProductIds.length > 0) {
          const hasEligible = cartProductIds.some(id => allowedIds.includes(id));
          if (!hasEligible) {
            return { valid: false, error: 'هذا الكوبون مخصص لخدمات/منتجات محددة غير مشمولة في طلبك الحالي' };
          }
        }
      } catch (e) {
        console.warn('Error parsing coupon appliesTo:', e);
      }
    }

    return { valid: true, coupon };
  } catch (error) {
    console.error('Error validating coupon:', error);
    return { valid: false, error: 'حدث خطأ أثناء التحقق' };
  }
}
