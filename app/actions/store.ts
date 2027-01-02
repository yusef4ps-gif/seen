'use server';

import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { requireAuth, requireStoreOwner, requireSuperAdmin, issueMerchantSessionCookies } from '@/app/actions/auth';
import { verifySessionToken } from '@/lib/session';
import { sendEmail, EmailTemplates } from '@/lib/notification-engine';
import { INITIAL_PLANS } from '@/lib/initial-data';
import { StoreFeaturePermissions, SubscriptionPlan } from '@/lib/types';
import { isStoreFeatureAllowed, parseJsonObject, parseStaffPermissions } from '@/lib/store-permissions';
import { fetchStoreNotificationsData } from '@/lib/notifications-server';
import { isHeavyInlineMedia, sanitizeCustomerForList, sanitizeOrderForList } from '@/lib/network-lite';
import {
  addCalendarMonths,
  buildAutoMonthlyRenewalRange,
  parseSubscriptionBoundaryDate,
  validateManualSubscriptionRange,
} from '@/lib/store-helpers';
import {
  PLATFORM_OFFERING_MODE_KEY,
  REQUIRE_STORE_APPROVAL_KEY,
  isStoreApprovalRequired,
  normalizePlatformOfferingMode,
  validateRequestedStoreCreationType,
} from '@/lib/platform-mode';
import {
  inspectUserConflictByEmail,
  inspectUserConflictByPhone,
  purgeOrphanedUsers,
} from '@/lib/account-cleanup';
import {
  getCachedStore,
  setCachedStore,
  invalidateCachedStore,
  getCachedProducts,
  setCachedProducts,
  invalidateCachedProducts,
  getCachedOrders,
  setCachedOrders,
  invalidateCachedOrders,
  getCachedPlans,
  setCachedPlans,
  invalidateCachedPlans,
} from '@/lib/server-cache';
import {
  distributedCacheGet,
  distributedCacheSet,
  distributedCacheDelete,
  purgeNetlifyCacheTags,
} from '@/lib/distributed-cache';
import { measureOperation } from '@/lib/observability';

// Re-export the initial default JSON from storeEngine logic to use when creating a new store
const DEFAULT_CUSTOM_RATES = JSON.stringify({
  YER_ADEN: 1910,
  YER_SANAA: 535,
  SAR: 3.75,
  USD: 1,
});

const DEFAULT_PAYMENT_ACCOUNTS = JSON.stringify([
  {
    id: `pay-${Date.now()}-qutaibi`,
    type: 'qutaibi',
    name: 'بنك القطيبي الإسلامي - حساب رسمي / القطيبي باي',
    accountNumber: '1249827361',
    accountName: 'حساب المتجر',
    instructions: 'التحويل المباشر عبر تطبيق بنك القطيبي أو خدمة القطيبي باي وإرفاق صورة الإشعار.',
    isActive: true,
  },
  {
    id: `pay-${Date.now()}-1`,
    type: 'cod',
    name: 'الدفع عند الاستلام (COD)',
    accountNumber: '',
    accountName: '',
    instructions: 'الدفع نقداً للمندوب عند وصول الطلب.',
    isActive: true,
  },
  {
    id: `pay-${Date.now()}-2`,
    type: 'kuraimi',
    name: 'الكريمي - خدمة حاسب',
    accountNumber: '3000000000',
    accountName: 'حساب المتجر',
    instructions: 'التحويل لحساب الكريمي وإرفاق الإشعار.',
    isActive: true,
  },
]);

const DEFAULT_SHIPPING_METHODS = JSON.stringify([
  {
    id: `ship-${Date.now()}-1`,
    name: 'توصيل محلي سريع',
    cost: 3000,
    currency: 'YER_ADEN',
    estimatedDelivery: 'خلال 24 ساعة',
    isActive: true,
  },
  {
    id: `ship-${Date.now()}-2`,
    name: 'استلام من المحل',
    cost: 0,
    currency: 'YER_ADEN',
    estimatedDelivery: 'فوري',
    isPickup: true,
    isActive: true,
  },
]);

export async function checkMerchantCredentialsAction(email?: string, phone?: string) {
  try {
    const cleanEmail = email?.trim().toLowerCase();
    if (cleanEmail && cleanEmail.includes('@')) {
      const emailConflict = await inspectUserConflictByEmail(cleanEmail);
      if (emailConflict.hasActiveConflict) {
        return { 
          available: false, 
          field: 'email', 
          error: 'هذا البريد الإلكتروني مسجل مسبقاً لدى متجر آخر. يرجى استخدام بريد إلكتروني مختلف أو تسجيل الدخول إلى متجرك الحالي.' 
        };
      }
      const storeByEmail = await prisma.store.findFirst({ 
        where: { email: { equals: cleanEmail, mode: 'insensitive' } } 
      });
      if (storeByEmail) {
        return { 
          available: false, 
          field: 'email', 
          error: 'هذا البريد الإلكتروني مسجل مسبقاً لمتجر آخر. يرجى استخدام بريد إلكتروني جديد.' 
        };
      }
    }

    const cleanPhone = phone?.trim();
    if (cleanPhone && cleanPhone.length >= 8) {
      const phoneConflict = await inspectUserConflictByPhone(cleanPhone);
      if (phoneConflict.hasActiveConflict) {
        return { 
          available: false, 
          field: 'phone', 
          error: 'رقم الهاتف هذا مسجل مسبقاً لدى حساب تاجر آخر. يرجى استخدام رقم هاتف مختلف أو تسجيل الدخول.' 
        };
      }
    }

    return { available: true };
  } catch (error) {
    console.error('checkMerchantCredentialsAction error:', error);
    return { available: true };
  }
}

export async function createStoreAction(data: any) {
  try {
    let ownerId: string | null = null;
    
    if (!data.name || !data.name.trim()) {
      return { success: false, error: 'اسم المتجر حقل إلزامي مطلوب.' };
    }

    if (!data.phone || !data.phone.trim()) {
      return { success: false, error: 'رقم الهاتف / الواتساب مطلوب لاستقبال الطلبات.' };
    }

    if (!data.email || !data.email.trim() || !data.email.includes('@')) {
      return { success: false, error: 'يرجى إدخال بريد إلكتروني صالح ورسمي.' };
    }

    if (!data.password || data.password.trim().length < 4) {
      return { success: false, error: 'كلمة المرور يجب أن لا تقل عن 4 خانات لحماية المتجر.' };
    }

    // Enforce Super Admin's platform offering mode (both | service_only | store_only) and approval policy
    const platformSettings = await prisma.siteContent.findMany({
      where: { key: { in: [PLATFORM_OFFERING_MODE_KEY, REQUIRE_STORE_APPROVAL_KEY] } },
      select: { key: true, value: true },
    });
    const settingsMap = new Map(platformSettings.map((item) => [item.key, item.value]));
    const currentOfferingMode = normalizePlatformOfferingMode(settingsMap.get(PLATFORM_OFFERING_MODE_KEY));
    const requiresAdminApproval = isStoreApprovalRequired(settingsMap.get(REQUIRE_STORE_APPROVAL_KEY));
    const typeValidation = validateRequestedStoreCreationType(
      currentOfferingMode,
      data?.themeConfig?.storeType
    );
    if (!typeValidation.allowed) {
      return { success: false, error: typeValidation.error };
    }

    const cleanEmail = data.email.trim().toLowerCase();
    const emailConflict = await inspectUserConflictByEmail(cleanEmail);
    if (emailConflict.hasActiveConflict) {
      return { 
        success: false, 
        error: 'هذا البريد الإلكتروني مسجل مسبقاً لدى متجر آخر. يرجى استخدام بريد إلكتروني مختلف أو تسجيل الدخول إلى متجرك الحالي.' 
      };
    }

    const existingStoreWithEmail = await prisma.store.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    });
    if (existingStoreWithEmail) {
      return { 
        success: false, 
        error: 'هذا البريد الإلكتروني مسجل مسبقاً لدى متجر آخر. يرجى استخدام بريد إلكتروني جديد.' 
      };
    }

    const cleanPhone = data.phone.trim();
    const phoneConflict = await inspectUserConflictByPhone(cleanPhone);
    if (phoneConflict.hasActiveConflict) {
      return { 
        success: false, 
        error: 'رقم الهاتف هذا مسجل مسبقاً لدى حساب تاجر آخر. يرجى استخدام رقم هاتف مختلف أو تسجيل الدخول.' 
      };
    }

    // Free up email/phone held only by orphaned STORE_OWNER accounts from previously deleted stores
    await purgeOrphanedUsers([
      ...emailConflict.orphanUserIds,
      ...phoneConflict.orphanUserIds,
    ]);

    const hashedPassword = await bcrypt.hash(data.password.trim(), 10);

    const newUser = await prisma.user.create({
      data: {
        email: cleanEmail,
        phone: cleanPhone,
        password: hashedPassword,
        name: 'إدارة ' + data.name.trim(),
        role: 'STORE_OWNER',
        status: 'active'
      }
    });
    ownerId = newUser.id;

    if (!ownerId) {
      return { success: false, error: 'تعذر إنشاء الحساب.' };
    }

    const cleanSlug = data.slug.toLowerCase().trim().replace(/[^a-z0-9-]/g, '-');
    const existing = await prisma.store.findUnique({ where: { slug: cleanSlug } });
    const finalSlug = existing ? `${cleanSlug}-${Math.floor(100 + Math.random() * 900)}` : cleanSlug;

    const newStore = await prisma.store.create({
      data: {
        ownerId: ownerId,
        slug: finalSlug,
        name: data.name,
        description: data.description || (data.themeConfig?.storeType === 'SERVICE' 
          ? `البروفايل المهني الرسمي لـ ${data.name}. استشارات وخدمات مهنية متخصصة بأعلى معايير الدقة والسرية.`
          : `المتجر الإلكتروني الرسمي لـ ${data.name}. تسوق أفضل المنتجات بأفضل الأسعار.`),
        category: data.category || (data.themeConfig?.storeType === 'SERVICE' ? 'محاماة واستشارات قانونية' : 'عام'),
        logo: data.logo || '',
        banner: data.banner || '',
        primaryColor: data.primaryColor || (data.themeConfig?.storeType === 'SERVICE' ? '#0d9488' : '#0f2b48'),
        phone: data.phone,
        whatsapp: data.whatsapp || data.phone.replace(/[^0-9]/g, ''),
        email: data.email || `contact@${finalSlug}.com`,
        city: data.city || 'عدن',
        address: data.address || 'اليمن',
        baseCurrency: data.baseCurrency || 'SAR',
        customRates: DEFAULT_CUSTOM_RATES,
        paymentAccounts: DEFAULT_PAYMENT_ACCOUNTS,
        shippingMethods: DEFAULT_SHIPPING_METHODS,
        planTier: 'free',
        planStatus: requiresAdminApproval ? 'pending_approval' : 'trial',
        planStartDate: new Date(),
        planEndDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        activeVisitorsNow: 1,
        totalSalesGMV: 0,
        themeConfig: data.themeConfig ? JSON.stringify(data.themeConfig) : "{}",
        storeServices: data.storeServices ? JSON.stringify(data.storeServices) : "[]",
      },
    });

    const parsedStore = {
      ...newStore,
      themeConfig: newStore.themeConfig ? JSON.parse(newStore.themeConfig) : null,
      storeServices: newStore.storeServices ? JSON.parse(newStore.storeServices) : [],
      customRates: newStore.customRates ? JSON.parse(newStore.customRates) : null,
      paymentAccounts: newStore.paymentAccounts ? JSON.parse(newStore.paymentAccounts) : [],
      shippingMethods: newStore.shippingMethods ? JSON.parse(newStore.shippingMethods) : [],
    };

    storeCache.clear();
    revalidatePath('/seenayhq7x');
    revalidatePath('/seenayhq7x/requests');
    revalidatePath('/');
    
    try {
      if (newStore.email && !requiresAdminApproval) {
        const dashboardLink = `${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'}/merchant/${newStore.slug}`;
        const storeLink = `${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000'}/store/${newStore.slug}`;
        
        await sendEmail({
          to: newStore.email,
          subject: `🚀 تم تجهيز متجرك (${newStore.name}) بنجاح!`,
          html: EmailTemplates.WelcomeMerchant(
            data.name || 'عزيزي التاجر', // Could use user name if available
            newStore.name,
            storeLink,
            dashboardLink
          )
        });
      }
    } catch (emailErr) {
      console.error('Failed to send welcome email:', emailErr);
    }
    
    // Issue signed HTTP-only session cookies for the new store owner
    await issueMerchantSessionCookies(newUser.id, newUser.role, newStore.id);

    return { success: true, store: parsedStore };
  } catch (error: any) {
    console.error('Error creating store in Prisma:', error);
    return { success: false, error: error.message };
  }
}

export async function getStoresAction() {
  try {
    await requireSuperAdmin();
    const stores = await prisma.store.findMany({
      orderBy: { createdAt: 'desc' }
    });
    
    // Parse JSON fields to match the expected frontend Store type
    return stores.map(store => ({
      ...store,
      themeConfig: store.themeConfig ? JSON.parse(store.themeConfig) : null,
      storeServices: store.storeServices ? JSON.parse(store.storeServices) : [],
      customRates: store.customRates ? JSON.parse(store.customRates) : null,
      paymentAccounts: store.paymentAccounts ? JSON.parse(store.paymentAccounts) : [],
      shippingMethods: store.shippingMethods ? JSON.parse(store.shippingMethods) : [],
    }));
  } catch (error) {
    console.error('Error fetching stores:', error);
    return [];
  }
}

export async function getPlatformStatsAction() {
  try {
    await requireSuperAdmin();
    const stores = await prisma.store.findMany({
      select: {
        totalSalesGMV: true,
        activeVisitorsNow: true,
        planStatus: true,
      }
    });

    const ordersCount = await prisma.order.count();

    const totalGMV = stores.reduce((sum, s) => sum + (s.totalSalesGMV || 0), 0);
    const activeVisitors = stores.reduce((sum, s) => sum + (s.activeVisitorsNow || 0), 0);
    const activeStores = stores.filter((s) => s.planStatus === 'active' || s.planStatus === 'trial').length;

    return {
      totalGMV_USD: Math.round(totalGMV),
      totalStoresCount: stores.length,
      activeStoresCount: activeStores,
      totalOrdersCount: ordersCount,
      totalRevenue_USD: 0,
      activeVisitorsOnline: activeVisitors,
    };
  } catch (error) {
    console.error('Error fetching stats:', error);
    return {
      totalGMV_USD: 0,
      totalStoresCount: 0,
      activeStoresCount: 0,
      totalOrdersCount: 0,
      totalRevenue_USD: 0,
      activeVisitorsOnline: 0,
    };
  }
}

// Global in-memory performance caches backed by lib/server-cache.ts
const storeCache = {
  clear: () => invalidateCachedStore(),
  delete: (key: string) => invalidateCachedStore(key),
};

export async function invalidateStoreCache(slugOrId?: string) {
  invalidateCachedStore(slugOrId);
  if (slugOrId) {
    void distributedCacheDelete('store', [slugOrId]);
    void purgeNetlifyCacheTags(['stores-directory', `store-${slugOrId}`, `store-id-${slugOrId}`]);
  } else {
    void purgeNetlifyCacheTags(['stores-directory']);
  }
}

export async function getStoreBySlugAction(slug: string, forceFresh = false) {
  if (!forceFresh) {
    const cached = getCachedStore(slug);
    if (cached) {
      return cached;
    }
    const distCached = await distributedCacheGet<any>('store', slug);
    if (distCached) {
      setCachedStore([slug, distCached.slug, distCached.id, distCached.customDomain], distCached, 5_000);
      return distCached;
    }
  }

  try {
    return await measureOperation(
      'db:get_store_by_slug',
      async () => {
        const isDomain = slug.includes('.');
        let store = null;
        if (isDomain) {
          store = await prisma.store.findUnique({
            where: { customDomain: slug }
          });
        }

        if (!store) {
          store = await prisma.store.findFirst({
            where: {
              OR: [
                { slug: slug },
                { id: slug }
              ]
            }
          });
        }

        if (!store) return null;

        const result = {
          ...store,
          themeConfig: store.themeConfig ? JSON.parse(store.themeConfig) : null,
          storeServices: store.storeServices ? JSON.parse(store.storeServices) : [],
          customRates: store.customRates ? JSON.parse(store.customRates) : null,
          shippingMethods: store.shippingMethods ? JSON.parse(store.shippingMethods) : [],
          paymentAccounts: store.paymentAccounts ? JSON.parse(store.paymentAccounts) : []
        };

        setCachedStore([slug, result.slug, result.id, result.customDomain], result, 5_000);
        void distributedCacheSet('store', slug, result, 15);

        return result;
      },
      { slowThresholdMs: 1200, metadata: { slug } }
    );
  } catch (error) {
    console.error('Error fetching store by slug:', error);
    return null;
  }
}

export async function getProductsByStoreAction(storeId: string, forceFresh = false) {
  if (!forceFresh) {
    const cached = getCachedProducts(storeId);
    if (cached) {
      return cached;
    }
    const distCached = await distributedCacheGet<any[]>('products', storeId);
    if (distCached) {
      setCachedProducts(storeId, distCached, 10_000);
      return distCached;
    }
  }

  try {
    return await measureOperation(
      'db:get_products_by_store',
      async () => {
        const products = await prisma.product.findMany({
          where: { storeId },
          include: { variants: true },
          orderBy: { createdAt: 'desc' },
        });
        const parsed = products.map(p => {
          const parsedTags: string[] = p.tags ? JSON.parse(p.tags) : [];
          const urlTag = parsedTags.find(t => t.startsWith('digital_url:'));
          const nameTag = parsedTags.find(t => t.startsWith('digital_name:'));
          const accessTag = parsedTags.find(t => t.startsWith('digital_access:'));

          return {
            ...p,
            images: p.images ? JSON.parse(p.images) : [],
            tags: parsedTags,
            digitalFileUrl: urlTag ? decodeURIComponent(urlTag.replace('digital_url:', '')) : '',
            digitalFileName: nameTag ? decodeURIComponent(nameTag.replace('digital_name:', '')) : '',
            digitalFileAccess: (accessTag ? accessTag.replace('digital_access:', '') : 'instant') as any,
          };
        });
        setCachedProducts(storeId, parsed, 10_000);
        void distributedCacheSet('products', storeId, parsed, 20);
        return parsed;
      },
      { slowThresholdMs: 1200, metadata: { storeId } }
    );
  } catch (error) {
    console.error('Error fetching products:', error);
    return [];
  }
}

export async function getOrdersByStoreAction(
  storeId: string,
  options?: { take?: number; forceFresh?: boolean }
) {
  await requireStoreOwner(storeId);

  const limit = Math.min(200, Math.max(10, options?.take || 100));
  if (!options?.forceFresh && limit === 100) {
    const cached = getCachedOrders(storeId);
    if (cached) {
      return cached;
    }
  }

  return await measureOperation(
    'db:get_orders_by_store',
    async () => {
      const [orders, proofOrderIds] = await Promise.all([
        prisma.order.findMany({
          where: { storeId },
          orderBy: { createdAt: 'desc' },
          take: limit,
          select: {
            id: true,
            orderNumber: true,
            storeId: true,
            customerName: true,
            customerPhone: true,
            city: true,
            address: true,
            deliveryType: true,
            items: true,
            subtotal: true,
            shippingCost: true,
            discount: true,
            total: true,
            currency: true,
            paymentMethod: true,
            paymentProofStatus: true,
            status: true,
            notes: true,
            customerId: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        prisma.order.findMany({
          where: {
            storeId,
            AND: [
              { paymentProofUrl: { not: null } },
              { paymentProofUrl: { not: '' } },
            ],
          },
          select: { id: true },
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
      ]);

      const proofIdSet = new Set(proofOrderIds.map((row) => row.id));
      const sanitized = orders.map((o) => sanitizeOrderForList(o, proofIdSet.has(o.id)));

      if (limit === 100) {
        setCachedOrders(storeId, sanitized, 15_000);
      }

      return sanitized;
    },
    { slowThresholdMs: 1200, metadata: { storeId } }
  );
}

export async function getMerchantBootstrapAction(slug: string) {
  try {
    const token = cookies().get('seen_session_token')?.value;
    if (!token) {
      return { success: false, authenticated: false, authorized: false };
    }

    const payload = await verifySessionToken(token);
    if (!payload || (payload.kind !== 'merchant' && payload.kind !== 'admin')) {
      return { success: false, authenticated: false, authorized: false };
    }

    const [user, store, plans] = await Promise.all([
      prisma.user.findUnique({
        where: { id: payload.userId },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          staffTitle: true,
          staffStoreId: true,
          staffPermissions: true,
          status: true,
          avatarUrl: true,
        },
      }),
      getStoreBySlugAction(slug),
      getPlansAction(),
    ]);

    if (!user || user.status === 'suspended') {
      return { success: false, authenticated: false, authorized: false };
    }

    const isAuthorized =
      !store
        ? user.role === 'SUPER_ADMIN'
        : user.role === 'SUPER_ADMIN' ||
          store.ownerId === user.id ||
          (user.role === 'STORE_STAFF' && user.staffStoreId === store.id);

    const safeAvatar =
      user.avatarUrl && !isHeavyInlineMedia(user.avatarUrl) ? user.avatarUrl : undefined;

    const safeUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      role: user.role,
      staffTitle: user.staffTitle || undefined,
      staffStoreId: user.staffStoreId || undefined,
      permissions: user.role === 'STORE_STAFF' ? parseStaffPermissions(user.staffPermissions) : [],
      status: user.status,
      avatarUrl: safeAvatar,
      storeId: payload.storeId || user.staffStoreId || undefined,
    };

    if (!store || !isAuthorized) {
      return {
        success: true,
        authenticated: true,
        authorized: isAuthorized,
        user: safeUser,
        store: store || null,
        plans: plans || [],
        userStores: [],
        notifications: null,
      };
    }

    const [userStores, notifications] = await Promise.all([
      user.role === 'STORE_STAFF'
        ? Promise.resolve([{ id: store.id, slug: store.slug, name: store.name, category: store.category }])
        : prisma.store.findMany({
            where: { ownerId: user.id },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              slug: true,
              name: true,
              category: true,
            },
          }),
      fetchStoreNotificationsData(store.id).catch(() => null),
    ]);

    return {
      success: true,
      authenticated: true,
      authorized: true,
      user: safeUser,
      store,
      plans: plans || [],
      userStores: userStores || [],
      notifications,
    };
  } catch (error) {
    console.error('Error in getMerchantBootstrapAction:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'تعذر تحميل بيانات المتجر',
    };
  }
}

export async function deleteStoreAction(storeId: string) {
  try {
    await requireSuperAdmin();
    const targetStore = await prisma.store.findUnique({
      where: { id: storeId },
      select: { ownerId: true, slug: true },
    });

    await prisma.store.delete({
      where: { id: storeId }
    });

    if (targetStore?.ownerId) {
      await purgeOrphanedUsers([targetStore.ownerId]);
    }

    storeCache.clear();
    if (targetStore?.slug) {
      invalidateCachedStore(targetStore.slug);
    }
    revalidatePath('/seenayhq7x');
    revalidatePath('/');
    return { success: true };
  } catch (error: any) {
    console.error('Error deleting store:', error);
    return { success: false, error: error.message };
  }
}

import { convertCurrency } from '@/lib/currency-engine';

async function sanitizeMerchantStoreUpdateData(currentStore: any, rawData: any, isSuperAdmin = false) {
  const safeData = { ...rawData };
  const isThemeVisualOnly = safeData.themeVisualOnly === true;
  const isThemeSettingsOnly = safeData.themeSettingsOnly === true;
  delete safeData.themeVisualOnly;
  delete safeData.themeSettingsOnly;

  const currentTheme = parseJsonObject(currentStore.themeConfig) || {};

  if (safeData.themeConfig !== undefined) {
    const incomingTheme = parseJsonObject(safeData.themeConfig) || {};
    let mergedTheme: Record<string, any> = incomingTheme;

    if (isThemeVisualOnly) {
      // Theme Builder updates ONLY visual styling fields and MUST NEVER overwrite profile, bio, portfolio, or store settings
      mergedTheme = {
        ...currentTheme,
        ...(incomingTheme.presetId !== undefined ? { presetId: incomingTheme.presetId } : {}),
        ...(incomingTheme.colors !== undefined ? { colors: incomingTheme.colors } : {}),
        ...(incomingTheme.typography !== undefined ? { typography: incomingTheme.typography } : {}),
        ...(incomingTheme.layout !== undefined ? { layout: incomingTheme.layout } : {}),
        ...(incomingTheme.sections !== undefined ? { sections: incomingTheme.sections } : {}),
        ...(incomingTheme.bannerFit !== undefined ? { bannerFit: incomingTheme.bannerFit } : {}),
        ...(safeData.banner !== undefined && incomingTheme.bannerUrl !== undefined ? { bannerUrl: incomingTheme.bannerUrl } : {}),
      };
    } else if (isThemeSettingsOnly) {
      // Settings updates profile/policy/merchant settings while preserving Theme Builder styling (colors, fonts, layout, sections)
      const currentColors = parseJsonObject(currentTheme.colors) || {};
      const nextPrimaryColor =
        typeof safeData.primaryColor === 'string' && safeData.primaryColor !== currentStore.primaryColor
          ? safeData.primaryColor
          : (currentColors.primary || incomingTheme?.colors?.primary || currentStore.primaryColor);

      mergedTheme = {
        ...currentTheme,
        ...incomingTheme,
        ...(currentTheme.presetId !== undefined ? { presetId: currentTheme.presetId } : {}),
        ...(currentTheme.typography !== undefined ? { typography: currentTheme.typography } : {}),
        ...(currentTheme.layout !== undefined ? { layout: currentTheme.layout } : {}),
        colors: {
          ...currentColors,
          ...(nextPrimaryColor ? { primary: nextPrimaryColor } : {}),
        },
        ...(safeData.banner === currentStore.banner && currentTheme.sections !== undefined
          ? { sections: currentTheme.sections }
          : {}),
      };
    }

    // Preserve offers & sidebar visibility managed exclusively by offer actions
    if (currentTheme.offers !== undefined) {
      mergedTheme.offers = currentTheme.offers;
    }
    if (currentTheme.offersSidebarEnabled !== undefined) {
      mergedTheme.offersSidebarEnabled = currentTheme.offersSidebarEnabled;
    }

    if (!isSuperAdmin) {
      const plans = await getPlansAction();
      const parsedCurrentStore = {
        ...currentStore,
        themeConfig: currentTheme,
        storeServices: parseJsonObject(currentStore.storeServices),
      };
      const canMarketing = isStoreFeatureAllowed(parsedCurrentStore, plans, 'marketing_pixels');
      const canLegal = isStoreFeatureAllowed(parsedCurrentStore, plans, 'legal_pages');

      if (currentTheme.permissions !== undefined) {
        mergedTheme.permissions = currentTheme.permissions;
      } else {
        delete mergedTheme.permissions;
      }
      if (currentTheme.pendingPlanUpgrade !== undefined) {
        mergedTheme.pendingPlanUpgrade = currentTheme.pendingPlanUpgrade;
      } else {
        delete mergedTheme.pendingPlanUpgrade;
      }
      if (!canLegal) {
        if (currentTheme.legalPages !== undefined) {
          mergedTheme.legalPages = currentTheme.legalPages;
        } else {
          delete mergedTheme.legalPages;
        }
      }
      if (!canMarketing && safeData.marketingPixels !== undefined) {
        safeData.marketingPixels = currentStore.marketingPixels;
      }
    }

    safeData.themeConfig = JSON.stringify(mergedTheme);
  } else if (!isSuperAdmin && safeData.marketingPixels !== undefined) {
    const plans = await getPlansAction();
    const parsedCurrentStore = {
      ...currentStore,
      themeConfig: currentTheme,
      storeServices: parseJsonObject(currentStore.storeServices),
    };
    if (!isStoreFeatureAllowed(parsedCurrentStore, plans, 'marketing_pixels')) {
      safeData.marketingPixels = currentStore.marketingPixels;
    }
  }

  return safeData;
}

export async function updateStoreAction(storeId: string, data: any) {
  try {
    await requireStoreOwner(storeId);
    const auth = await requireAuth();
    
    const currentStore = await prisma.store.findUnique({ where: { id: storeId } });
    if (!currentStore) throw new Error('Store not found');

    const safeData = await sanitizeMerchantStoreUpdateData(currentStore, data, auth.role === 'SUPER_ADMIN');

    if (safeData.baseCurrency && safeData.baseCurrency !== currentStore.baseCurrency) {
      const products = await prisma.product.findMany({
        where: { storeId },
        include: { variants: true }
      });

      const updateOperations = products.map((product) => {
        const newPrice = convertCurrency(product.price, currentStore.baseCurrency as any, safeData.baseCurrency as any, currentStore.customRates);
        const newComparePrice = product.comparePrice ? convertCurrency(product.comparePrice, currentStore.baseCurrency as any, safeData.baseCurrency as any, currentStore.customRates) : null;
        
        return prisma.product.update({
          where: { id: product.id },
          data: {
            price: newPrice,
            comparePrice: newComparePrice,
            baseCurrency: safeData.baseCurrency,
            variants: product.variants.length > 0 ? {
              update: product.variants.map((v) => ({
                where: { id: v.id },
                data: {
                  priceOverride: v.priceOverride ? convertCurrency(v.priceOverride, currentStore.baseCurrency as any, safeData.baseCurrency as any, currentStore.customRates) : null
                }
              }))
            } : undefined
          }
        });
      });

      // Execute all updates in a single transaction to prevent timeouts
      if (updateOperations.length > 0) {
        await prisma.$transaction(updateOperations);
        invalidateCachedProducts(storeId);
        void distributedCacheDelete('products', [storeId]);
        void purgeNetlifyCacheTags([`products-${storeId}`, 'products-all']);
      }
    }

    const updatedStore = await prisma.store.update({
      where: { id: storeId },
      data: safeData,
    });
    storeCache.clear();
    await invalidateStoreCache(updatedStore.slug);
    await invalidateStoreCache(updatedStore.id);
    revalidatePath('/seenayhq7x');
    revalidatePath(`/merchant/${updatedStore.slug}`, 'layout');
    revalidatePath(`/merchant/${updatedStore.slug}/settings`);
    revalidatePath(`/store/${updatedStore.slug}`, 'page');
    return { success: true, store: updatedStore };
  } catch (error: any) {
    console.error('Error updating store:', error);
    return { success: false, error: error.message };
  }
}

export async function updateStorePermissionsAction(
  storeId: string,
  permissions: {
    marketingPixels?: boolean | null;
    legalPages?: boolean | null;
    aiAdvisor?: boolean | null;
    abandonedCarts?: boolean | null;
  }
) {
  try {
    await requireSuperAdmin();

    const currentStore = await prisma.store.findFirst({
      where: { OR: [{ id: storeId }, { slug: storeId }] },
    });
    if (!currentStore) {
      return { success: false, error: 'المتجر غير موجود' };
    }

    const currentTheme = parseJsonObject(currentStore.themeConfig) || {};
    const nextPermissions: StoreFeaturePermissions = {
      ...(parseJsonObject(currentTheme.permissions) || {}),
    };

    const keys: (keyof StoreFeaturePermissions)[] = [
      'marketingPixels',
      'legalPages',
      'aiAdvisor',
      'abandonedCarts',
    ];
    for (const key of keys) {
      const val = permissions[key];
      if (typeof val === 'boolean') {
        nextPermissions[key] = val;
      } else if (val === null) {
        delete nextPermissions[key];
      }
    }

    const updatedTheme: Record<string, any> = {
      ...currentTheme,
      permissions: nextPermissions,
    };

    if (typeof permissions.aiAdvisor === 'boolean') {
      if (permissions.aiAdvisor) {
        delete updatedTheme.hideAi;
      } else {
        updatedTheme.hideAi = true;
      }
    } else if (permissions.aiAdvisor === null) {
      delete updatedTheme.hideAi;
    }

    const updatedStore = await prisma.store.update({
      where: { id: currentStore.id },
      data: {
        themeConfig: JSON.stringify(updatedTheme),
      },
    });
    storeCache.clear();

    const parsedStore = {
      ...updatedStore,
      themeConfig: updatedTheme,
      storeServices: updatedStore.storeServices ? JSON.parse(updatedStore.storeServices) : [],
      customRates: updatedStore.customRates ? JSON.parse(updatedStore.customRates) : null,
      paymentAccounts: updatedStore.paymentAccounts ? JSON.parse(updatedStore.paymentAccounts) : [],
      shippingMethods: updatedStore.shippingMethods ? JSON.parse(updatedStore.shippingMethods) : [],
    };

    revalidatePath('/seenayhq7x');
    revalidatePath(`/merchant/${updatedStore.slug}`, 'layout');
    revalidatePath(`/merchant/${updatedStore.slug}/settings`);
    revalidatePath(`/store/${updatedStore.slug}`, 'page');

    return { success: true, store: parsedStore };
  } catch (error: any) {
    console.error('Error updating store permissions:', error);
    return { success: false, error: error.message || 'تعذر تحديث صلاحيات المتجر' };
  }
}

export async function getStoreCustomersAction(storeId: string) {
  try {
    await requireStoreOwner(storeId);
    // 1. Fetch lightweight registered customer profiles, short external avatars, orders, and chat summaries
    const [customers, externalAvatars, allStoreOrders, messageThreads] = await Promise.all([
      prisma.customer.findMany({
        where: { storeId },
        orderBy: { lastLoginAt: 'desc' },
        select: {
          id: true,
          storeId: true,
          name: true,
          email: true,
          phone: true,
          authProvider: true,
          totalSpent: true,
          ordersCount: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.customer.findMany({
        where: {
          storeId,
          avatarUrl: { not: null },
          NOT: { avatarUrl: { startsWith: 'data:' } },
        },
        select: { id: true, avatarUrl: true },
      }),
      prisma.order.findMany({
        where: { storeId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          orderNumber: true,
          customerId: true,
          customerName: true,
          customerPhone: true,
          total: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.siteContent.findMany({
        where: { group: 'customer_messages', label: storeId },
        select: { key: true, value: true },
      }),
    ]);

    const avatarMap = new Map(externalAvatars.map((a) => [a.id, a.avatarUrl]));

    const threadStatsMap = new Map<
      string,
      { messagesCount: number; unreadFromCustomer: number; lastMessageAt: string | null; lastMessagePreview: string | null }
    >();
    const threadPrefix = `cust_msg_${storeId}_`;
    for (const row of messageThreads) {
      if (!row.key.startsWith(threadPrefix)) continue;
      const cid = row.key.slice(threadPrefix.length);
      try {
        const list = JSON.parse(row.value || '[]');
        if (Array.isArray(list) && list.length > 0) {
          const unreadFromCustomer = list.filter((m: any) => m.sender === 'customer' && !m.readByMerchant).length;
          const lastMsg = list[list.length - 1];
          threadStatsMap.set(cid, {
            messagesCount: list.length,
            unreadFromCustomer,
            lastMessageAt: lastMsg?.createdAt || null,
            lastMessagePreview: lastMsg?.text ? String(lastMsg.text).slice(0, 80) : null,
          });
        }
      } catch {}
    }

    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

    // 3. Match and calculate live accurate stats for each customer
    const customersWithLiveStats = await Promise.all(
      customers.map(async (cust) => {
        const cleanCustPhone = cust.phone ? cust.phone.replace(/[^0-9]/g, '') : '';

        const matchedOrders = allStoreOrders.filter(o => {
          if (o.customerId && o.customerId === cust.id) return true;
          if (cleanCustPhone && o.customerPhone) {
            const cleanOrderPhone = o.customerPhone.replace(/[^0-9]/g, '');
            if (
              cleanOrderPhone === cleanCustPhone ||
              cleanOrderPhone.endsWith(cleanCustPhone) ||
              cleanCustPhone.endsWith(cleanOrderPhone)
            ) {
              return true;
            }
          }
          return false;
        });

        const validOrders = matchedOrders.filter(o => o.status !== 'cancelled');
        const computedCount = validOrders.length;
        const computedTotal = validOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
        const latestValidOrder = validOrders[0] || matchedOrders[0] || null;

        // Sync with database if different so DB remains accurate
        if (cust.ordersCount !== computedCount || Math.abs(cust.totalSpent - computedTotal) > 0.01) {
          prisma.customer.update({
            where: { id: cust.id },
            data: {
              ordersCount: computedCount,
              totalSpent: computedTotal
            }
          }).catch(err => console.error('Failed to sync customer stats:', err));
        }

        // Link unlinked orders in database to this customer
        const unlinkedOrderIds = matchedOrders.filter(o => !o.customerId).map(o => o.id);
        if (unlinkedOrderIds.length > 0) {
          prisma.order.updateMany({
            where: { id: { in: unlinkedOrderIds } },
            data: { customerId: cust.id }
          }).catch(err => console.error('Failed to link orders to customer:', err));
        }

        // isActive logic without forcing extra DB writes inside every read
        const lastLoginMs = cust.lastLoginAt ? new Date(cust.lastLoginAt).getTime() : 0;
        const lastOrderMs = latestValidOrder?.createdAt ? new Date(latestValidOrder.createdAt).getTime() : 0;
        const isRecentlyActive = Math.max(lastLoginMs, lastOrderMs) >= thirtyDaysAgoMs;
        const isActive = cust.authProvider !== 'guest' ? true : isRecentlyActive;
        const msgSummary = threadStatsMap.get(cust.id) || {
          messagesCount: 0,
          unreadFromCustomer: 0,
          lastMessageAt: null,
          lastMessagePreview: null,
        };

        return sanitizeCustomerForList({
          ...cust,
          avatarUrl: avatarMap.get(cust.id) || null,
          ordersCount: computedCount,
          totalSpent: computedTotal,
          lastOrderAt: latestValidOrder?.createdAt || null,
          lastOrderNumber: latestValidOrder?.orderNumber || null,
          lastOrderStatus: latestValidOrder?.status || null,
          isActive,
          ...msgSummary,
        });
      })
    );

    // 4. Find guest orders whose phone is not in the registered customer list
    const existingPhones = new Set(
      customers
        .map(c => c.phone ? c.phone.replace(/[^0-9]/g, '') : '')
        .filter(Boolean)
    );

    const guestOrdersByPhone = new Map<string, typeof allStoreOrders>();
    for (const order of allStoreOrders) {
      if (!order.customerId) {
        const cleanPhone = order.customerPhone ? order.customerPhone.replace(/[^0-9]/g, '') : '';
        if (cleanPhone && !existingPhones.has(cleanPhone)) {
          if (!guestOrdersByPhone.has(cleanPhone)) {
            guestOrdersByPhone.set(cleanPhone, []);
          }
          guestOrdersByPhone.get(cleanPhone)!.push(order);
        }
      }
    }

    const guestCustomers: any[] = [];
    for (const [cleanPhone, gOrders] of Array.from(guestOrdersByPhone.entries())) {
      const validOrders = gOrders.filter((o: any) => o.status !== 'cancelled');
      const gTotal = validOrders.reduce((sum: number, o: any) => sum + (Number(o.total) || 0), 0);
      const latestOrder = validOrders[0] || gOrders[0];
      const msgEmpty = {
        messagesCount: 0,
        unreadFromCustomer: 0,
        lastMessageAt: null,
        lastMessagePreview: null,
      };

      try {
        const createdGuest = await prisma.customer.create({
          data: {
            storeId,
            name: latestOrder.customerName || 'عميل المتجر',
            phone: latestOrder.customerPhone,
            ordersCount: validOrders.length,
            totalSpent: gTotal,
            authProvider: 'guest',
            lastLoginAt: latestOrder.createdAt,
          }
        });
        await prisma.order.updateMany({
          where: { id: { in: gOrders.map((o: any) => o.id) } },
          data: { customerId: createdGuest.id }
        });
        guestCustomers.push({
          ...createdGuest,
          lastOrderAt: latestOrder.createdAt,
          lastOrderNumber: latestOrder.orderNumber,
          lastOrderStatus: latestOrder.status,
          isActive: new Date(latestOrder.createdAt).getTime() >= thirtyDaysAgoMs,
          ...msgEmpty,
        });
      } catch {
        guestCustomers.push({
          id: `guest_${cleanPhone}`,
          storeId,
          name: latestOrder.customerName || 'عميل المتجر',
          phone: latestOrder.customerPhone,
          email: '',
          ordersCount: validOrders.length,
          totalSpent: gTotal,
          createdAt: latestOrder.createdAt,
          lastLoginAt: latestOrder.createdAt,
          lastOrderAt: latestOrder.createdAt,
          lastOrderNumber: latestOrder.orderNumber,
          lastOrderStatus: latestOrder.status,
          authProvider: 'guest',
          isActive: new Date(latestOrder.createdAt).getTime() >= thirtyDaysAgoMs,
          ...msgEmpty,
        });
      }
    }

    const allResultCustomers = [...customersWithLiveStats, ...guestCustomers];
    return { success: true, customers: allResultCustomers };
  } catch (error: any) {
    console.error('Error fetching store customers:', error);
    return { success: false, error: 'حدث خطأ أثناء جلب العملاء' };
  }
}

export async function approveStoreRequestAction(
  storeId: string,
  initialPermissions?: { marketingPixels?: boolean; legalPages?: boolean }
) {
  try {
    await requireSuperAdmin();

    const updatePayload: any = {
      planStatus: 'trial',
      planStartDate: new Date(),
      planEndDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14 days trial
    };

    if (initialPermissions) {
      const existingStore = await prisma.store.findUnique({ where: { id: storeId } });
      if (existingStore) {
        const currentTheme = parseJsonObject(existingStore.themeConfig) || {};
        const currentPerms = parseJsonObject(currentTheme.permissions) || {};
        const nextPerms: StoreFeaturePermissions = { ...currentPerms };
        if (typeof initialPermissions.marketingPixels === 'boolean') {
          nextPerms.marketingPixels = initialPermissions.marketingPixels;
        }
        if (typeof initialPermissions.legalPages === 'boolean') {
          nextPerms.legalPages = initialPermissions.legalPages;
        }
        updatePayload.themeConfig = JSON.stringify({
          ...currentTheme,
          permissions: nextPerms,
        });
      }
    }

    const store = await prisma.store.update({
      where: { id: storeId },
      data: updatePayload,
      include: { owner: true }
    });
    storeCache.clear();

    revalidatePath('/seenayhq7x');
    revalidatePath('/seenayhq7x/requests');
    revalidatePath(`/merchant/${store.slug}`, 'layout');
    revalidatePath(`/merchant/${store.slug}/settings`);

    return { success: true, store };
  } catch (error: any) {
    console.error('Error approving store:', error);
    return { success: false, error: error.message };
  }
}

export async function rejectStoreRequestAction(storeId: string) {
  try {
    await requireSuperAdmin();

    const store = await prisma.store.update({
      where: { id: storeId },
      data: {
        planStatus: 'rejected',
        planEndDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days until deletion
      },
    });
    storeCache.clear();

    revalidatePath('/seenayhq7x');
    revalidatePath('/seenayhq7x/requests');

    return { success: true, store };
  } catch (error: any) {
    console.error('Error rejecting store:', error);
    return { success: false, error: error.message };
  }
}

export async function toggleStoreStatusAction(storeId: string, newStatus: string) {
  try {
    await requireSuperAdmin();
    const store = await prisma.store.findFirst({
      where: {
        OR: [
          { id: storeId },
          { slug: storeId }
        ]
      }
    });

    if (!store) {
      throw new Error(`لم يتم العثور على المتجر: ${storeId}`);
    }

    const updated = await prisma.store.update({
      where: { id: store.id },
      data: { planStatus: newStatus }
    });
    storeCache.clear();

    revalidatePath('/seenayhq7x');
    revalidatePath(`/merchant/${updated.slug}`, 'layout');
    revalidatePath(`/store/${updated.slug}`, 'page');

    return { success: true, store: updated };
  } catch (error: any) {
    console.error('Error toggling store status:', error);
    return { success: false, error: error.message };
  }
}

export async function getPlansAction(): Promise<SubscriptionPlan[]> {
  const cached = getCachedPlans();
  if (cached) {
    return cached;
  }

  try {
    const item = await prisma.siteContent.findUnique({
      where: { key: 'system_subscription_plans' }
    });
    if (item && item.value) {
      const parsed = JSON.parse(item.value);
      setCachedPlans(parsed, 120_000);
      return parsed;
    }
  } catch (error) {
    console.error('Error fetching plans from DB:', error);
  }
  return INITIAL_PLANS;
}

export async function updatePlansAction(plans: SubscriptionPlan[]) {
  try {
    await requireSuperAdmin();
    invalidateCachedPlans();
    await prisma.siteContent.upsert({
      where: { key: 'system_subscription_plans' },
      update: { value: JSON.stringify(plans) },
      create: {
        key: 'system_subscription_plans',
        value: JSON.stringify(plans),
        group: 'plans',
        label: 'باقات الاشتراك وصلاحيات المتاجر',
      }
    });

    revalidatePath('/seenayhq7x');
    revalidatePath('/', 'layout');
    revalidatePath('/merchant/[slug]', 'layout');

    return { success: true };
  } catch (error: any) {
    console.error('Error updating plans in DB:', error);
    return { success: false, error: error.message };
  }
}

export async function requestPlanUpgradeAction(data: {
  storeId: string;
  planTier: string;
  billingCycle: 'monthly' | 'yearly';
  transferRef?: string;
  senderName?: string;
  proofUrl?: string;
  notes?: string;
}) {
  try {
    await requireStoreOwner(data.storeId);
    const store = await prisma.store.findFirst({
      where: {
        OR: [{ id: data.storeId }, { slug: data.storeId }]
      }
    });

    if (!store) {
      return { success: false, error: 'المتجر غير موجود' };
    }

    const currentTheme = typeof store.themeConfig === 'string'
      ? (() => { try { return JSON.parse(store.themeConfig); } catch { return {}; } })()
      : (store.themeConfig || {});

    const upgradeRequest = {
      planTier: data.planTier,
      billingCycle: data.billingCycle,
      transferRef: data.transferRef || '',
      senderName: data.senderName || '',
      proofUrl: data.proofUrl || '',
      notes: data.notes || '',
      requestedAt: new Date().toISOString(),
      status: 'pending'
    };

    const updatedTheme = {
      ...currentTheme,
      pendingPlanUpgrade: upgradeRequest
    };

    await prisma.store.update({
      where: { id: store.id },
      data: {
        themeConfig: JSON.stringify(updatedTheme)
      }
    });
    storeCache.clear();

    revalidatePath('/seenayhq7x');
    revalidatePath(`/merchant/${store.slug}/subscription`);

    return { success: true, request: upgradeRequest };
  } catch (error: any) {
    console.error('Error requesting plan upgrade:', error);
    return { success: false, error: error.message };
  }
}

export async function approvePlanUpgradeAction(data: {
  storeId: string;
  planTier: string;
  monthsDuration?: number;
  customEndDate?: string;
}) {
  try {
    await requireSuperAdmin();
    const store = await prisma.store.findFirst({
      where: {
        OR: [{ id: data.storeId }, { slug: data.storeId }]
      }
    });

    if (!store) {
      return { success: false, error: 'المتجر غير موجود' };
    }

    const currentTheme = typeof store.themeConfig === 'string'
      ? (() => { try { return JSON.parse(store.themeConfig); } catch { return {}; } })()
      : (store.themeConfig || {});

    delete currentTheme.pendingPlanUpgrade;

    const startDate = new Date();
    let endDate: Date;

    if (data.customEndDate) {
      const parsedEnd = parseSubscriptionBoundaryDate(data.customEndDate, 'end');
      if (!parsedEnd || parsedEnd.getTime() < startDate.getTime()) {
        return { success: false, error: 'تاريخ الانتهاء المحدد غير صالح' };
      }
      endDate = parsedEnd;
    } else {
      const months = data.monthsDuration || 1;
      endDate = addCalendarMonths(startDate, months);
    }

    const updated = await prisma.store.update({
      where: { id: store.id },
      data: {
        planTier: data.planTier,
        planStatus: 'active',
        planStartDate: startDate,
        planEndDate: endDate,
        themeConfig: JSON.stringify(currentTheme)
      }
    });
    storeCache.clear();
    await invalidateStoreCache(updated.slug);
    await invalidateStoreCache(updated.id);

    revalidatePath('/seenayhq7x');
    revalidatePath(`/merchant/${store.slug}`, 'layout');
    revalidatePath(`/merchant/${store.slug}/subscription`);
    revalidatePath(`/store/${store.slug}`, 'page');

    return { success: true, store: updated };
  } catch (error: any) {
    console.error('Error approving plan upgrade:', error);
    return { success: false, error: error.message };
  }
}

export async function updateStoreSubscriptionDatesAction(data: {
  storeId: string;
  mode?: 'auto_month' | 'manual';
  monthsDuration?: number;
  startDate?: string;
  endDate?: string;
  planStatus?: string;
  planTier?: string;
}) {
  try {
    await requireSuperAdmin();
    const store = await prisma.store.findFirst({
      where: {
        OR: [{ id: data.storeId }, { slug: data.storeId }]
      }
    });

    if (!store) {
      return { success: false, error: 'المتجر غير موجود' };
    }

    const updateData: any = {};

    if (data.mode === 'auto_month') {
      const { startDate, endDate } = buildAutoMonthlyRenewalRange(new Date(), data.monthsDuration || 1);
      updateData.planStartDate = startDate;
      updateData.planEndDate = endDate;
      updateData.planStatus = data.planStatus || 'active';
    } else {
      if (data.startDate && data.endDate) {
        const range = validateManualSubscriptionRange(data.startDate, data.endDate);
        if (!range.valid) {
          return { success: false, error: range.error };
        }
        updateData.planStartDate = range.startDate;
        updateData.planEndDate = range.endDate;
      } else {
        const parsedStart = data.startDate ? parseSubscriptionBoundaryDate(data.startDate, 'start') : null;
        const parsedEnd = data.endDate ? parseSubscriptionBoundaryDate(data.endDate, 'end') : null;
        if ((data.startDate && !parsedStart) || (data.endDate && !parsedEnd)) {
          return { success: false, error: 'صيغة التاريخ المدخلة غير صالحة' };
        }
        const effectiveStart = parsedStart || store.planStartDate || store.createdAt;
        const effectiveEnd = parsedEnd || store.planEndDate;
        if (effectiveStart && effectiveEnd && effectiveEnd.getTime() < effectiveStart.getTime()) {
          return { success: false, error: 'تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية أو مساوياً له.' };
        }
        if (parsedStart) updateData.planStartDate = parsedStart;
        if (parsedEnd) updateData.planEndDate = parsedEnd;
      }

      if (data.planStatus) {
        updateData.planStatus = data.planStatus;
      } else if (updateData.planEndDate && updateData.planEndDate.getTime() > Date.now()) {
        updateData.planStatus = 'active';
      }
    }

    if (data.planTier) updateData.planTier = data.planTier;

    const currentTheme = typeof store.themeConfig === 'string'
      ? (() => { try { return JSON.parse(store.themeConfig); } catch { return {}; } })()
      : (store.themeConfig || {});

    if (updateData.planStatus === 'active' && currentTheme?.pendingPlanUpgrade) {
      delete currentTheme.pendingPlanUpgrade;
      updateData.themeConfig = JSON.stringify(currentTheme);
    }

    const updated = await prisma.store.update({
      where: { id: store.id },
      data: updateData
    });
    storeCache.clear();
    await invalidateStoreCache(updated.slug);
    await invalidateStoreCache(updated.id);

    const parsedStore = {
      ...updated,
      themeConfig: currentTheme,
      storeServices: updated.storeServices ? JSON.parse(updated.storeServices) : [],
      customRates: updated.customRates ? JSON.parse(updated.customRates) : null,
      paymentAccounts: updated.paymentAccounts ? JSON.parse(updated.paymentAccounts) : [],
      shippingMethods: updated.shippingMethods ? JSON.parse(updated.shippingMethods) : [],
    };

    revalidatePath('/seenayhq7x');
    revalidatePath(`/merchant/${updated.slug}`, 'layout');
    revalidatePath(`/merchant/${updated.slug}/subscription`);
    revalidatePath(`/store/${updated.slug}`, 'page');

    return { success: true, store: parsedStore };
  } catch (error: any) {
    console.error('Error updating subscription dates:', error);
    return { success: false, error: error.message };
  }
}
