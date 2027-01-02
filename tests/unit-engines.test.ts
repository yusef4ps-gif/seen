import test from 'node:test';
import assert from 'node:assert/strict';
import { convertCurrency, formatCurrency } from '../lib/currency-engine';
import { calculateInventoryOverview, resolveProductStockStatus } from '../lib/inventory-engine';
import { isAiAllowedForStore } from '../lib/ai-access';
import {
  isStoreFeatureAllowed,
  resolveStorePermissionsSummary,
  canUserDeleteAbandonedCarts,
  canStaffAccessNavSection,
} from '../lib/store-permissions';
import {
  buildAbandonedCartNotificationId,
  buildLowStockNotificationId,
  buildLowStockNotificationInfo,
  parseStoredIdSet,
} from '../lib/notification-helpers';
import {
  isHeavyInlineMedia,
  parseOrderItemsSafe,
  sanitizeOrderForList,
  sanitizeCustomerForList,
  getAdaptivePollingConfig,
} from '../lib/network-lite';
import {
  normalizePlatformOfferingMode,
  isServiceCreationAllowed,
  isStoreCreationAllowed,
  getAllowedStoreCreationTypes,
  resolveStoreCreationType,
  resolveEffectiveLandingChoice,
  validateRequestedStoreCreationType,
  normalizeShowcaseSlug,
  isStoreApprovalRequired,
} from '../lib/platform-mode';
import { partitionOrphanedStoreOwners } from '../lib/account-cleanup';
import {
  buildRateLimitKey,
  evaluateRateLimitStatus,
  extractClientIp,
} from '../lib/rate-limit';
import {
  normalizeIdempotencyKey,
  isPrismaUniqueConflict,
  extractMaxNumericOrderNumber,
} from '../lib/order-processor';
import {
  resolveBlobStoreName,
  buildBlobAssetKey,
} from '../lib/blob-storage';
import {
  buildCacheKey,
  isUpstashRedisConfigured,
  buildNetlifyCacheHeaders,
} from '../lib/distributed-cache';
import {
  parseSentryDsn,
  isSlowDuration,
  redactSensitiveFields,
  setTelemetryPersistenceEnabled,
} from '../lib/observability';
import {
  computeRetryDelayMs,
  runWithRetry,
} from '../lib/async-queue';
import {
  executeWithAiFailover,
  getAiCircuitSnapshot,
  resetAiCircuitBreakersForTests,
} from '../lib/ai-resilience';
import {
  isSensitiveScannerPath,
  toSafeClientError,
  buildContentSecurityPolicy,
} from '../lib/security-utils';
import {
  isSequentialOrderNumberLookup,
  isOrderOwnedByCustomer,
  doesGuestPhoneMatchOrder,
} from '../lib/order-auth';
import {
  getSubscriptionExpiryInfo,
  computeCarouselScrollDelta,
  getReviewerInitial,
  addCalendarMonths,
  buildAutoMonthlyRenewalRange,
  validateManualSubscriptionRange,
  toDateInputValue,
  formatSubscriptionDateShort,
} from '../lib/store-helpers';
import {
  isStoreOfferCurrentlyActive,
  isStoreCouponCurrentlyActive,
  doesOfferApplyToProduct,
  resolveStorefrontOffersData,
  StoreOfferItem,
} from '../lib/offers-utils';
import {
  signSessionToken,
  verifySessionToken,
  createOtpChallengeToken,
  verifyOtpChallengeToken,
} from '../lib/session';
import {
  CURATED_COLOR_PALETTES,
  applySmartBackgroundChange,
  isDarkColor,
  resolveStorePalette,
  toSafeColorInputHex,
} from '../lib/theme-colors';
import {
  classifyCustomerOrderItem,
  getDigitalFileBadge,
  getProductSubscriptionDurationDays,
  getCustomerProductOwnershipMap,
} from '../lib/customer-portal-utils';
import {
  getCachedStore,
  setCachedStore,
  invalidateCachedStore,
  getCachedProducts,
  setCachedProducts,
  invalidateCachedProducts,
  getCachedReviews,
  setCachedReviews,
  invalidateCachedReviews,
  getCachedDigitalAsset,
  setCachedDigitalAsset,
  invalidateCachedDigitalAsset,
  getCachedNotifications,
  setCachedNotifications,
  invalidateCachedNotifications,
  isIpBlockedCached,
  invalidateBlockedIpCache,
} from '../lib/server-cache';

test('currency-engine: same currency identity returns exact amount', () => {
  assert.equal(convertCurrency(150, 'SAR', 'SAR'), 150);
  assert.equal(convertCurrency(99.5, 'USD', 'USD'), 99.5);
});

test('currency-engine: nested custom rates convert forward and reverse accurately', () => {
  const customRates = {
    SAR: { YER_ADEN: 500, USD: 0.27 },
    USD: { YER_ADEN: 1900, SAR: 3.75 },
  };
  assert.equal(convertCurrency(10, 'SAR', 'YER_ADEN', customRates), 5000);
  assert.equal(convertCurrency(5000, 'YER_ADEN', 'SAR', customRates), 10);
});

test('currency-engine: formatCurrency formats numbers and handles fallback symbol cleanly', () => {
  assert.equal(formatCurrency(100, 'SAR'), '100.00 ر.س');
  assert.equal(formatCurrency(2500, 'YER_ADEN'), '2,500.00 ر.ي (عدن)');
  assert.equal(formatCurrency(50, 'undefined'), '50.00 ر.ي');
});

test('inventory-engine: calculateInventoryOverview aggregates variants and low/out stock counts', () => {
  const now = new Date().toISOString();
  const overview = calculateInventoryOverview([
    {
      id: 'p1', storeId: 's1', name: 'A', description: '', category: 'c', price: 100,
      baseCurrency: 'SAR', images: [], stock: 50, lowStockAlert: 5, isAvailable: true,
      variants: [
        { id: 'v1', name: 'Red', attributes: {}, stock: 2 },
        { id: 'v2', name: 'Blue', attributes: {}, stock: 2 },
      ],
      viewsCount: 150, salesCount: 2, tags: [], createdAt: now, updatedAt: now,
    },
    {
      id: 'p2', storeId: 's1', name: 'B', description: '', category: 'c', price: 50,
      baseCurrency: 'SAR', images: [], stock: 0, lowStockAlert: 5, isAvailable: true,
      variants: [], viewsCount: 10, salesCount: 25, tags: [], createdAt: now, updatedAt: now,
    },
  ]);

  assert.equal(overview.totalProducts, 2);
  assert.equal(overview.totalUnitsInStock, 4);
  assert.equal(overview.totalStockValueUSD, 400);
  assert.equal(overview.lowStockItemsCount, 1);
  assert.equal(overview.outOfStockItemsCount, 1);
  assert.equal(overview.fastMovingCount, 1);
  assert.equal(overview.slowMovingCount, 1);
});

test('ai-access: respects global toggle, store overrides, and subscription plan features', () => {
  const baseStore: any = {
    id: 's1',
    planTier: 'pro',
    themeConfig: {},
    storeServices: {},
  };
  const proPlans: any[] = [
    { id: 'free', features: ['dashboard', 'products'] },
    { id: 'pro', features: ['dashboard', 'ai_advisor'] },
  ];

  assert.equal(isAiAllowedForStore(baseStore, proPlans, 'true'), true);
  assert.equal(isAiAllowedForStore(baseStore, proPlans, 'false'), false);
  assert.equal(
    isAiAllowedForStore({ ...baseStore, themeConfig: JSON.stringify({ hideAi: true }) }, proPlans, 'true'),
    false
  );
  assert.equal(
    isAiAllowedForStore({ ...baseStore, storeServices: JSON.stringify({ aiAdvisor: false }) }, proPlans, 'true'),
    false
  );
  assert.equal(
    isAiAllowedForStore({ ...baseStore, planTier: 'free' }, proPlans, 'true'),
    false
  );
});

test('store-helpers: getSubscriptionExpiryInfo returns accurate states for suspended, expired, expiring_soon, trial, active', () => {
  const dayMs = 24 * 60 * 60 * 1000;
  assert.equal(getSubscriptionExpiryInfo({ planStatus: 'suspended' }).type, 'suspended');
  assert.equal(
    getSubscriptionExpiryInfo({ planStatus: 'expired', planEndDate: new Date(Date.now() - dayMs) }).type,
    'expired'
  );
  assert.equal(
    getSubscriptionExpiryInfo({ planStatus: 'active', planEndDate: new Date(Date.now() + 3 * dayMs) }).type,
    'expiring_soon'
  );
  assert.equal(
    getSubscriptionExpiryInfo({ planStatus: 'trial', planEndDate: new Date(Date.now() + 10 * dayMs) }).type,
    'trial'
  );
  assert.equal(
    getSubscriptionExpiryInfo({ planStatus: 'active', planEndDate: new Date(Date.now() + 30 * dayMs) }).type,
    'active'
  );
});

test('session: HMAC-SHA256 tokens verify cleanly and reject tampering or expiration', async () => {
  const token = await signSessionToken({
    userId: 'user-1',
    role: 'STORE_OWNER',
    storeId: 'store-1',
    kind: 'merchant',
  });
  const verified = await verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.userId, 'user-1');
  assert.equal(verified.role, 'STORE_OWNER');
  assert.equal(verified.storeId, 'store-1');

  // Tamper payload character
  const [p, s] = token.split('.');
  const tampered = `${p.slice(0, -1)}${p.endsWith('A') ? 'B' : 'A'}.${s}`;
  assert.equal(await verifySessionToken(tampered), null);

  // Expired token
  const expired = await signSessionToken({ userId: 'u', role: 'STORE_OWNER', kind: 'merchant' }, -10);
  assert.equal(await verifySessionToken(expired), null);

  // OTP challenge verification
  const otpToken = await createOtpChallengeToken('User@Example.com', '4829', 600);
  assert.equal(await verifyOtpChallengeToken(otpToken, 'user@example.com', '4829'), true);
  assert.equal(await verifyOtpChallengeToken(otpToken, 'user@example.com', '0000'), false);
  assert.equal(await verifyOtpChallengeToken(otpToken, 'other@example.com', '4829'), false);
});

test('offers-utils: shows sidebar only when active offers or discounted products exist and sidebar is enabled', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const activeOffer: StoreOfferItem = {
    id: 'o1',
    title: 'عرض اليوم الوطني',
    type: 'percentage',
    discountValue: 25,
    discountStr: 'خصم 25%',
    scopeType: 'specific',
    productIds: ['p1'],
    startDate: '2026-11-20',
    endDate: '2026-11-30',
    isActive: true,
    createdAt: '2026-11-20T00:00:00Z',
  };
  const pausedOffer: StoreOfferItem = { ...activeOffer, id: 'o2', isActive: false };
  const expiredOffer: StoreOfferItem = { ...activeOffer, id: 'o3', endDate: '2026-11-25' };

  assert.equal(isStoreOfferCurrentlyActive(activeOffer, now), true);
  assert.equal(isStoreOfferCurrentlyActive(pausedOffer, now), false);
  assert.equal(isStoreOfferCurrentlyActive(expiredOffer, now), false);

  assert.equal(doesOfferApplyToProduct(activeOffer, 'p1'), true);
  assert.equal(doesOfferApplyToProduct(activeOffer, 'p2'), false);

  // Hidden when zero active offers & zero discounted products
  const emptyResult = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: true, offers: [pausedOffer, expiredOffer] }) },
    [{ id: 'p1', price: 100 }],
    now
  );
  assert.equal(emptyResult.shouldShowSidebar, false);

  // Visible when an active offer exists
  const activeResult = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: true, offers: [activeOffer] }) },
    [{ id: 'p1', price: 100 }],
    now
  );
  assert.equal(activeResult.shouldShowSidebar, true);
  assert.equal(activeResult.activeOffers.length, 1);

  // Hidden when merchant manually disabled sidebar even with active offer
  const manuallyDisabled = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: false, offers: [activeOffer] }) },
    [{ id: 'p1', price: 100 }],
    now
  );
  assert.equal(manuallyDisabled.shouldShowSidebar, false);

  // Visible automatically when product has comparePrice > price
  const discountedProductResult = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: true, offers: [] }) },
    [{ id: 'p1', price: 80, comparePrice: 120 }],
    now
  );
  assert.equal(discountedProductResult.shouldShowSidebar, true);
  assert.equal(discountedProductResult.discountedProducts.length, 1);
});

test('theme-colors: hex normalization, dark/light smart background contrast & palette resolution', () => {
  assert.equal(toSafeColorInputHex('#0d9488'), '#0d9488');
  assert.equal(toSafeColorInputHex('fff'), '#ffffff');
  assert.equal(toSafeColorInputHex('invalid-hex', '#3b82f6'), '#3b82f6');

  // Curated Navy Executive palette matches dark navy aesthetic
  const navy = CURATED_COLOR_PALETTES.find((p) => p.id === 'navy-executive');
  assert.ok(navy);
  assert.equal(isDarkColor(navy!.colors.background), true);
  assert.equal(isDarkColor(navy!.colors.surface), true);
  assert.equal(isDarkColor(navy!.colors.textMain), false);

  // Switching background from light to dark navy automatically flips surface & text to readable dark-theme colors
  const lightStart = {
    primary: '#0d9488',
    secondary: '#0f172a',
    background: '#f8fafc',
    surface: '#ffffff',
    textMain: '#0f172a',
    textMuted: '#64748b',
  };
  const switchedToDark = applySmartBackgroundChange(lightStart, '#071326');
  assert.equal(switchedToDark.background, '#071326');
  assert.equal(isDarkColor(switchedToDark.surface), true);
  assert.equal(isDarkColor(switchedToDark.textMain), false);

  // Switching back from dark to light restores white card surface and dark text
  const switchedToLight = applySmartBackgroundChange(switchedToDark, '#f8fafc');
  assert.equal(switchedToLight.background, '#f8fafc');
  assert.equal(switchedToLight.surface, '#ffffff');
  assert.equal(switchedToLight.textMain, '#0f172a');

  // resolveStorePalette guarantees legible text even if merchant persisted only dark background over default dark text
  const legacyPartialDark = resolveStorePalette({
    primary: '#3b82f6',
    secondary: '#0d9488',
    background: '#071326',
    surface: '#0f1f3d',
    textMain: '#0f172a',
    textMuted: '#1e293b',
  });
  assert.equal(legacyPartialDark.isDark, true);
  assert.equal(legacyPartialDark.isSurfaceDark, true);
  assert.equal(isDarkColor(legacyPartialDark.textMain), false);
  assert.ok(legacyPartialDark.headerBg.startsWith('rgba('));
  assert.ok(legacyPartialDark.scrollbarThumb.startsWith('#'));
  assert.ok(legacyPartialDark.scrollbarTrack.startsWith('rgba('));

  const customScrollbar = resolveStorePalette({
    primary: '#042f2e',
    background: '#061614',
    scrollbar: '#f59e0b',
  });
  assert.equal(customScrollbar.scrollbarThumb, '#f59e0b');
});

test('server-cache: caches store/products/reviews/blockedIPs and clears cleanly on invalidation', async () => {
  // Store cache keyed by slug and id + sibling invalidation
  setCachedStore(['store-slug-a', 'store-id-a'], { id: 'store-id-a', slug: 'store-slug-a', name: 'Test Store' }, 5000);
  assert.equal(getCachedStore('store-slug-a')?.name, 'Test Store');
  assert.equal(getCachedStore('store-id-a')?.name, 'Test Store');
  invalidateCachedStore('store-id-a');
  assert.equal(getCachedStore('store-slug-a'), null);
  assert.equal(getCachedStore('store-id-a'), null);

  // Products and reviews caches
  setCachedProducts('store-id-a', [{ id: 'p1', name: 'Item 1' }], 5000);
  assert.equal(getCachedProducts('store-id-a')?.length, 1);
  invalidateCachedProducts('store-id-a');
  assert.equal(getCachedProducts('store-id-a'), null);

  setCachedReviews('store-id-a', [{ id: 'r1', rating: 5 }], 5000);
  assert.equal(getCachedReviews('store-id-a')?.length, 1);
  invalidateCachedReviews('store-id-a');
  assert.equal(getCachedReviews('store-id-a'), null);

  // Blocked IP cache avoids repeated DB lookup and resets on invalidation
  let dbLookups = 0;
  const lookup = async (ip: string) => {
    dbLookups += 1;
    return ip === '1.2.3.4' ? { reason: 'abuse' } : null;
  };
  const first = await isIpBlockedCached('1.2.3.4', lookup, 5000);
  const second = await isIpBlockedCached('1.2.3.4', lookup, 5000);
  assert.equal(first.blocked, true);
  assert.equal(second.blocked, true);
  assert.equal(dbLookups, 1);

  invalidateBlockedIpCache('1.2.3.4');
  await isIpBlockedCached('1.2.3.4', lookup, 5000);
  assert.equal(dbLookups, 2);

  // Notifications cache
  setCachedNotifications('store-id-a', { newOrdersCount: 3 }, 5000);
  assert.equal(getCachedNotifications('store-id-a')?.newOrdersCount, 3);
  invalidateCachedNotifications('store-id-a');
  assert.equal(getCachedNotifications('store-id-a'), null);

  // Digital assets cache & size guard (> 4 MB not cached in RAM)
  setCachedDigitalAsset('asset-small', {
    fileName: 'guide.pdf',
    ext: '.pdf',
    mimeType: 'application/pdf',
    dataBase64: 'JVBERi0xLjQ=',
  }, 5000);
  assert.equal(getCachedDigitalAsset('asset-small')?.fileName, 'guide.pdf');
  invalidateCachedDigitalAsset('asset-small');
  assert.equal(getCachedDigitalAsset('asset-small'), null);

  setCachedDigitalAsset('asset-oversize', {
    fileName: 'huge.zip',
    ext: '.zip',
    mimeType: 'application/zip',
    dataBase64: 'A'.repeat(4 * 1024 * 1024 + 10),
  }, 5000);
  assert.equal(getCachedDigitalAsset('asset-oversize'), null);
});

test('offers-utils: active coupons show the marquee bar even when no offers/comparePrices exist', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const activeCoupon = {
    id: 'cp-1',
    code: 'WELCOME20',
    discount: 20,
    type: 'percentage',
    maxUses: 10,
    usageCount: 2,
    expiry: '2026-12-05T00:00:00Z',
    isActive: true,
  };
  const expiredCoupon = { ...activeCoupon, id: 'cp-2', code: 'OLD10', expiry: '2026-11-20T00:00:00Z' };
  const exhaustedCoupon = { ...activeCoupon, id: 'cp-3', code: 'FULL', usageCount: 10, maxUses: 10 };

  assert.equal(isStoreCouponCurrentlyActive(activeCoupon, now), true);
  assert.equal(isStoreCouponCurrentlyActive(expiredCoupon, now), false);
  assert.equal(isStoreCouponCurrentlyActive(exhaustedCoupon, now), false);

  const onlyExpiredResult = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: true, offers: [] }) },
    [{ id: 'p1', price: 100 }],
    [expiredCoupon, exhaustedCoupon],
    now
  );
  assert.equal(onlyExpiredResult.shouldShowSidebar, false);

  const activeCouponResult = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: true, offers: [] }) },
    [{ id: 'p1', price: 100 }],
    [activeCoupon, expiredCoupon],
    now
  );
  assert.equal(activeCouponResult.shouldShowSidebar, true);
  assert.equal(activeCouponResult.activeCoupons.length, 1);
  assert.equal(activeCouponResult.activeCoupons[0].code, 'WELCOME20');

  const privateOnlyCoupon = { ...activeCoupon, id: 'cp-priv', code: 'VIP99', isPublic: false };
  const privateHiddenResult = resolveStorefrontOffersData(
    { themeConfig: JSON.stringify({ offersSidebarEnabled: true, offers: [] }) },
    [{ id: 'p1', price: 100 }],
    [privateOnlyCoupon],
    now
  );
  assert.equal(privateHiddenResult.shouldShowSidebar, false);
  assert.equal(privateHiddenResult.activeCoupons.length, 0);
});

test('customer-portal-utils: classifies digital files, consultations, and file badges accurately', () => {
  assert.equal(getDigitalFileBadge('marketing-guide.pdf', '/api/digital/abc'), 'PDF');
  assert.equal(getDigitalFileBadge('contract.docx', '/api/digital/xyz'), 'WORD');
  assert.equal(getDigitalFileBadge('unknown', ''), 'ملف رقمي');

  const productMap = new Map<string, any>([
    ['prod-dig', { id: 'prod-dig', name: 'دليل التسويق', description: 'شرح عملي شامل', tags: ['منتج رقمي'] }],
    ['prod-cons', { id: 'prod-cons', name: 'استشارة مجانية', tags: ['service:consultation'] }],
  ]);

  const digitalClassified = classifyCustomerOrderItem(
    {
      productId: 'prod-dig',
      productName: 'دليل التسويق',
      price: 0,
      quantity: 1,
      digitalFileUrl: '/api/digital/file_123',
      digitalFileName: 'guide.pdf',
      digitalFileAccess: 'instant',
    },
    { id: 'ord-1', orderNumber: '#1001', total: 0, status: 'new', createdAt: '2026-11-28T10:00:00Z' },
    true,
    productMap
  );
  assert.equal(digitalClassified.kind, 'digital');
  assert.equal(digitalClassified.kindLabel, 'منتج رقمي');
  assert.equal(digitalClassified.canDownload, true);
  assert.equal(digitalClassified.description, 'شرح عملي شامل');

  const consultationClassified = classifyCustomerOrderItem(
    { productId: 'prod-cons', productName: 'استشارة مجانية', price: 0, quantity: 1 },
    { id: 'ord-2', orderNumber: '#1002', total: 0, status: 'processing', createdAt: '2026-11-28T11:00:00Z' },
    true,
    productMap
  );
  assert.equal(consultationClassified.kind, 'consultation');
  assert.equal(consultationClassified.kindLabel, 'استشارة / خدمة');

  assert.equal(getProductSubscriptionDurationDays(['subscription:monthly'])?.days, 30);
  assert.equal(getProductSubscriptionDurationDays(['subscription:yearly'])?.days, 365);
  assert.equal(getProductSubscriptionDurationDays(['subscription:14d'])?.days, 14);
  assert.equal(getProductSubscriptionDurationDays(['pricing:free']), null);

  const now = new Date('2026-12-01T12:00:00Z');
  const catalog = [
    {
      id: 'ebook-1',
      name: 'كتاب التسويق',
      price: 0,
      tags: ['pricing:free'],
      digitalFileUrl: '/api/digital/book1',
      digitalFileName: 'book.pdf',
    },
    {
      id: 'sub-1',
      name: 'باقة شهرية',
      price: 50,
      tags: ['subscription:monthly'],
    },
    {
      id: 'shirt-1',
      name: 'قميص عادي',
      price: 80,
      tags: [],
    },
  ];
  const custOrders = [
    {
      id: 'ord-ebook',
      orderNumber: '#1001',
      total: 0,
      status: 'new',
      createdAt: '2026-01-01T10:00:00Z',
      items: JSON.stringify([{ productId: 'ebook-1', productName: 'كتاب التسويق', price: 0, quantity: 1 }]),
    },
    {
      id: 'ord-sub-expired',
      orderNumber: '#1002',
      total: 50,
      status: 'delivered',
      createdAt: '2026-10-01T10:00:00Z',
      items: JSON.stringify([{ productId: 'sub-1', productName: 'باقة شهرية', price: 50, quantity: 1 }]),
    },
    {
      id: 'ord-retail',
      orderNumber: '#1003',
      total: 80,
      status: 'delivered',
      createdAt: '2026-11-30T10:00:00Z',
      items: JSON.stringify([{ productId: 'shirt-1', productName: 'قميص عادي', price: 80, quantity: 1 }]),
    },
  ];

  // Service store tracks lifetime digital books (active), expired subscriptions (isExpired=true, isActive=false), and service consultations
  const serviceOwnership = getCustomerProductOwnershipMap(custOrders, catalog, true, now);
  assert.equal(serviceOwnership.get('ebook-1')?.isActive, true);
  assert.equal(serviceOwnership.get('ebook-1')?.isExpired, false);
  assert.equal(serviceOwnership.get('sub-1')?.isActive, false);
  assert.equal(serviceOwnership.get('sub-1')?.isExpired, true);

  // Retail store does NOT lock plain physical products against repeat purchases
  const retailOwnership = getCustomerProductOwnershipMap(custOrders, catalog, false, now);
  assert.equal(retailOwnership.get('ebook-1')?.isActive, true);
  assert.equal(retailOwnership.get('shirt-1'), undefined);
});

test('store-permissions: hides marketing_pixels & legal_pages by default and resolves per-store vs plan overrides', () => {
  const defaultPlans: any[] = [
    { id: 'free', features: ['dashboard', 'products', 'settings'] },
    { id: 'pro', features: ['dashboard', 'products', 'settings', 'marketing_pixels', 'legal_pages'] },
  ];

  // 1. Default new/trial store with no explicit override -> both hidden initially
  const defaultStore: any = {
    id: 'store-default',
    planTier: 'free',
    themeConfig: {},
    storeServices: [],
  };
  assert.equal(isStoreFeatureAllowed(defaultStore, defaultPlans, 'marketing_pixels'), false);
  assert.equal(isStoreFeatureAllowed(defaultStore, defaultPlans, 'legal_pages'), false);
  const defaultSummary = resolveStorePermissionsSummary(defaultStore, defaultPlans);
  assert.equal(defaultSummary.marketingPixels.source, 'default_hidden');
  assert.equal(defaultSummary.legalPages.source, 'default_hidden');

  // 2. Super Admin grants marketingPixels=true directly on a free store (JSON string themeConfig)
  const grantedStore: any = {
    ...defaultStore,
    themeConfig: JSON.stringify({ permissions: { marketingPixels: true, legalPages: false } }),
  };
  assert.equal(isStoreFeatureAllowed(grantedStore, defaultPlans, 'marketing_pixels'), true);
  assert.equal(isStoreFeatureAllowed(grantedStore, defaultPlans, 'legal_pages'), false);
  const grantedSummary = resolveStorePermissionsSummary(grantedStore, defaultPlans);
  assert.equal(grantedSummary.marketingPixels.source, 'store_grant');
  assert.equal(grantedSummary.legalPages.source, 'store_hide');

  // 3. Plan grants both when store has no explicit override
  const proStore: any = { id: 'store-pro', planTier: 'pro', themeConfig: {} };
  assert.equal(isStoreFeatureAllowed(proStore, defaultPlans, 'marketing_pixels'), true);
  assert.equal(isStoreFeatureAllowed(proStore, defaultPlans, 'legal_pages'), true);
  assert.equal(resolveStorePermissionsSummary(proStore, defaultPlans).legalPages.source, 'plan');

  // 4. Explicit per-store hide (false) overrides plan grant
  const revokedProStore: any = {
    id: 'store-pro-revoked',
    planTier: 'pro',
    themeConfig: { permissions: { marketingPixels: false, legalPages: false } },
  };
  assert.equal(isStoreFeatureAllowed(revokedProStore, defaultPlans, 'marketing_pixels'), false);
  assert.equal(isStoreFeatureAllowed(revokedProStore, defaultPlans, 'legal_pages'), false);

  // 5. AI override via themeConfig.permissions.aiAdvisor works uniformly
  assert.equal(
    isAiAllowedForStore({ id: 's-ai', planTier: 'free', themeConfig: { permissions: { aiAdvisor: true } } } as any, [{ id: 'free', features: [] }] as any, 'true'),
    true
  );
  assert.equal(
    isAiAllowedForStore({ id: 's-ai2', planTier: 'pro', themeConfig: { permissions: { aiAdvisor: false } } } as any, [{ id: 'pro', features: ['ai_advisor'] }] as any, 'true'),
    false
  );
});

test('platform-mode: normalizes and enforces both, service_only, and store_only options accurately', () => {
  assert.equal(normalizePlatformOfferingMode(undefined), 'both');
  assert.equal(normalizePlatformOfferingMode('invalid_val'), 'both');
  assert.equal(normalizePlatformOfferingMode('service_only'), 'service_only');
  assert.equal(normalizePlatformOfferingMode(' STORE_ONLY '), 'store_only');

  // BOTH mode
  assert.equal(isServiceCreationAllowed('both'), true);
  assert.equal(isStoreCreationAllowed('both'), true);
  assert.deepEqual(getAllowedStoreCreationTypes('both'), ['PHYSICAL', 'SERVICE']);
  assert.equal(resolveStoreCreationType('both', 'service'), 'SERVICE');
  assert.equal(resolveStoreCreationType('both', 'store'), 'PHYSICAL');
  assert.equal(resolveEffectiveLandingChoice('both', 'store'), 'store');
  assert.equal(resolveEffectiveLandingChoice('both', 'service'), 'service');
  assert.equal(validateRequestedStoreCreationType('both', 'PHYSICAL').allowed, true);
  assert.equal(validateRequestedStoreCreationType('both', 'SERVICE').allowed, true);

  // SERVICE_ONLY mode
  assert.equal(isServiceCreationAllowed('service_only'), true);
  assert.equal(isStoreCreationAllowed('service_only'), false);
  assert.deepEqual(getAllowedStoreCreationTypes('service_only'), ['SERVICE']);
  assert.equal(resolveStoreCreationType('service_only', 'store'), 'SERVICE');
  assert.equal(resolveEffectiveLandingChoice('service_only', 'store'), 'service');
  assert.equal(validateRequestedStoreCreationType('service_only', 'PHYSICAL').allowed, false);
  assert.equal(validateRequestedStoreCreationType('service_only', 'SERVICE').allowed, true);

  // STORE_ONLY mode
  assert.equal(isServiceCreationAllowed('store_only'), false);
  assert.equal(isStoreCreationAllowed('store_only'), true);
  assert.deepEqual(getAllowedStoreCreationTypes('store_only'), ['PHYSICAL']);
  assert.equal(resolveStoreCreationType('store_only', 'service'), 'PHYSICAL');
  assert.equal(resolveEffectiveLandingChoice('store_only', 'service'), 'store');
  assert.equal(validateRequestedStoreCreationType('store_only', 'SERVICE').allowed, false);
  assert.equal(validateRequestedStoreCreationType('store_only', 'PHYSICAL').allowed, true);

  assert.equal(normalizeShowcaseSlug('  My-Store_123/../../x  '), 'my-store123x');
  assert.equal(normalizeShowcaseSlug('abbasalaghber'), 'abbasalaghber');
  assert.equal(normalizeShowcaseSlug(null), '');
});

test('account-cleanup: identifies orphaned STORE_OWNER accounts while protecting active owners and admins', () => {
  const onlyOrphan = partitionOrphanedStoreOwners([
    { id: 'u1', role: 'STORE_OWNER', stores: [] },
  ]);
  assert.equal(onlyOrphan.hasActiveConflict, false);
  assert.deepEqual(onlyOrphan.orphanUserIds, ['u1']);

  const activeOwner = partitionOrphanedStoreOwners([
    { id: 'u2', role: 'STORE_OWNER', stores: [{ id: 's1' }] },
  ]);
  assert.equal(activeOwner.hasActiveConflict, true);
  assert.deepEqual(activeOwner.orphanUserIds, []);

  const superAdmin = partitionOrphanedStoreOwners([
    { id: 'u3', role: 'SUPER_ADMIN', stores: [] },
  ]);
  assert.equal(superAdmin.hasActiveConflict, true);
  assert.deepEqual(superAdmin.orphanUserIds, []);
});

test('rate-limit: builds normalized keys, evaluates quota windows, and extracts client IP', () => {
  assert.equal(buildRateLimitKey('Auth:OTP:Send', ' User@Example.com '), 'rl:auth:otp:send:user@example.com');

  const future = new Date(1_700_000_060_000);
  const ok = evaluateRateLimitStatus(3, 5, future, 1_700_000_000_000);
  assert.equal(ok.allowed, true);
  assert.equal(ok.remaining, 2);
  assert.equal(ok.retryAfterSeconds, 0);

  const blocked = evaluateRateLimitStatus(6, 5, future, 1_700_000_000_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterSeconds, 60);

  const mockHeaders = new Headers({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' });
  assert.equal(extractClientIp(mockHeaders), '1.2.3.4');
  const cfHeaders = new Headers({ 'cf-connecting-ip': '9.9.9.9', 'x-forwarded-for': '1.2.3.4' });
  assert.equal(extractClientIp(cfHeaders), '9.9.9.9');
});

test('order-processor helpers: normalizes idempotency keys, detects P2002 conflicts, and parses order numbers', () => {
  assert.equal(normalizeIdempotencyKey('  idk_abc123  '), 'idk_abc123');
  assert.equal(normalizeIdempotencyKey('   '), null);
  assert.equal(normalizeIdempotencyKey(undefined), null);

  assert.equal(
    isPrismaUniqueConflict({ code: 'P2002', meta: { target: ['storeId', 'idempotencyKey'] } }, 'idempotencyKey'),
    true
  );
  assert.equal(
    isPrismaUniqueConflict({ code: 'P2002', meta: { target: ['storeId', 'orderNumber'] } }, 'idempotencyKey'),
    false
  );
  assert.equal(
    extractMaxNumericOrderNumber([{ orderNumber: '#1004' }, { orderNumber: '#1025' }, { orderNumber: 'bad' }]),
    1025
  );
});

test('blob-storage helpers: isolates preview contexts and builds valid object keys', () => {
  assert.equal(resolveBlobStoreName('production'), 'seen-digital-assets');
  assert.equal(resolveBlobStoreName('deploy-preview'), 'seen-digital-assets-preview');
  assert.equal(resolveBlobStoreName('branch-deploy'), 'seen-digital-assets-branch');
  assert.equal(buildBlobAssetKey('/1234_abc'), 'assets/1234_abc');
});

test('distributed-cache helpers: builds keys, detects Redis config, and generates Netlify CDN headers', () => {
  assert.equal(buildCacheKey('Store', ' My-Slug '), 'seen:cache:store:my-slug');
  assert.equal(isUpstashRedisConfigured({} as NodeJS.ProcessEnv), false);
  assert.equal(
    isUpstashRedisConfigured({
      UPSTASH_REDIS_REST_URL: 'https://redis.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'secret-tok',
    } as unknown as NodeJS.ProcessEnv),
    true
  );

  const cdnHeaders = buildNetlifyCacheHeaders({
    sMaxAgeSec: 30,
    staleWhileRevalidateSec: 90,
    tags: ['Stores-Directory', 'store-demo'],
    varyQuery: ['storeId'],
  });
  assert.equal(cdnHeaders['Cache-Control'], 'public, max-age=0, must-revalidate');
  assert.equal(cdnHeaders['Netlify-CDN-Cache-Control'], 'public, durable, s-maxage=30, stale-while-revalidate=90');
  assert.equal(cdnHeaders['Netlify-Cache-Tag'], 'stores-directory,store-demo');
  assert.equal(cdnHeaders['Netlify-Vary'], 'query=storeId');
});

test('observability helpers: parses Sentry DSN, detects slow durations, and redacts secrets', () => {
  const parsed = parseSentryDsn('https://abc123def456@o99.ingest.sentry.io/778899');
  assert.ok(parsed);
  assert.equal(parsed?.endpoint, 'https://o99.ingest.sentry.io/api/778899/envelope/');
  assert.ok(parsed?.authHeader.includes('sentry_key=abc123def456'));
  assert.equal(parseSentryDsn('not-a-dsn'), null);

  assert.equal(isSlowDuration(1200, 1000), true);
  assert.equal(isSlowDuration(400, 1000), false);

  const redacted = redactSensitiveFields({
    storeSlug: 'demo',
    apiKey: 'sk-secret',
    nested: { passwordHash: '123', latencyMs: 42 },
  });
  assert.equal(redacted.storeSlug, 'demo');
  assert.equal(redacted.apiKey, '[REDACTED]');
  assert.equal(redacted.nested.passwordHash, '[REDACTED]');
  assert.equal(redacted.nested.latencyMs, 42);
});

test('async-queue: retries transient failures with exponential backoff', async () => {
  assert.equal(computeRetryDelayMs(1, 100, 1000), 100);
  assert.equal(computeRetryDelayMs(2, 100, 1000), 200);
  assert.equal(computeRetryDelayMs(5, 100, 1000), 1000);

  let attempts = 0;
  const result = await runWithRetry(
    async () => {
      attempts++;
      if (attempts < 3) {
        throw new Error('transient error');
      }
      return 'delivered';
    },
    { maxAttempts: 3, baseDelayMs: 5 }
  );
  assert.equal(result, 'delivered');
  assert.equal(attempts, 3);
});

test('ai-resilience: fails over cleanly and trips circuit breaker after threshold failures', async () => {
  setTelemetryPersistenceEnabled(false);
  resetAiCircuitBreakersForTests();
  try {
    // 1. Primary (gemini) fails once -> automatically fails over to backup (openai)
    const failoverRes = await executeWithAiFailover({
      preferredProvider: 'gemini',
      keys: { gemini: 'gem-key', openai: 'oai-key' },
      execute: async (provider) => {
        if (provider === 'gemini') throw new Error('Gemini 503');
        return 'openai-ok';
      },
    });
    assert.equal(failoverRes.result, 'openai-ok');
    assert.equal(failoverRes.usedProvider, 'openai');
    assert.equal(failoverRes.failoverUsed, true);

    // 2. Trip gemini circuit with 2 more consecutive failures (total 3)
    for (let i = 0; i < 2; i++) {
      await executeWithAiFailover({
        preferredProvider: 'gemini',
        keys: { gemini: 'gem-key', openai: 'oai-key' },
        execute: async (provider) => {
          if (provider === 'gemini') throw new Error('Gemini down');
          return 'openai-backup';
        },
      });
    }
    const snap = getAiCircuitSnapshot();
    assert.equal(snap.gemini.effectiveState, 'OPEN');

    // 3. Subsequent request must skip gemini immediately while circuit is OPEN
    const calledProviders: string[] = [];
    const directFallback = await executeWithAiFailover({
      preferredProvider: 'gemini',
      keys: { gemini: 'gem-key', openai: 'oai-key' },
      execute: async (provider) => {
        calledProviders.push(provider);
        return 'openai-fast';
      },
    });
    assert.deepEqual(calledProviders, ['openai']);
    assert.equal(directFallback.usedProvider, 'openai');
  } finally {
    resetAiCircuitBreakersForTests();
    setTelemetryPersistenceEnabled(true);
  }
});

test('security-utils: blocks scanner dotfiles, sanitizes error leaks, and builds CSP directives', () => {
  assert.equal(isSensitiveScannerPath('/.env'), true);
  assert.equal(isSensitiveScannerPath('/.env.production'), true);
  assert.equal(isSensitiveScannerPath('/.git/config'), true);
  assert.equal(isSensitiveScannerPath('/wp-login.php'), true);
  assert.equal(isSensitiveScannerPath('/store/demo'), false);

  assert.equal(
    toSafeClientError(new Error('Invalid `prisma.order.findFirst()` invocation SQL syntax'), 'خطأ عام'),
    'خطأ عام'
  );
  assert.equal(toSafeClientError(new Error('المنتج غير متاح حالياً'), 'خطأ عام'), 'المنتج غير متاح حالياً');

  const globalCsp = buildContentSecurityPolicy("'none'");
  assert.ok(globalCsp.includes("object-src 'none'"));
  assert.ok(globalCsp.includes("frame-ancestors 'none'"));
  const storeCsp = buildContentSecurityPolicy("'self'");
  assert.ok(storeCsp.includes("frame-ancestors 'self'"));
});

test('order-auth: enforces order ownership and blocks sequential IDOR or partial phone enumeration', () => {
  assert.equal(isSequentialOrderNumberLookup('#1001'), true);
  assert.equal(isSequentialOrderNumberLookup('1005'), true);
  assert.equal(isSequentialOrderNumberLookup('cmw2abc123def456'), false);

  const sampleOrder = { storeId: 's1', customerId: 'c1', customerPhone: '+967 771 234 567' };
  assert.equal(isOrderOwnedByCustomer(sampleOrder, { storeId: 's1', customerId: 'c1' }), true);
  assert.equal(isOrderOwnedByCustomer(sampleOrder, { storeId: 's2', customerId: 'c1' }), false);
  assert.equal(isOrderOwnedByCustomer(sampleOrder, { storeId: 's1', customerId: 'c_other', phone: '771234567' }), true);
  assert.equal(isOrderOwnedByCustomer(sampleOrder, { storeId: 's1', customerId: 'c_other', phone: '779999999' }), false);

  assert.equal(doesGuestPhoneMatchOrder('+967 771 234 567', '771234567'), true);
  assert.equal(doesGuestPhoneMatchOrder('+967 771 234 567', '234567'), false);
});

test('currency-engine: converts YER_ADEN delivery cost accurately into SAR without treating 3000 as SAR or dividing by zero', () => {
  const sarFromYer = convertCurrency(3000, 'YER_ADEN', 'SAR');
  assert.ok(sarFromYer > 5 && sarFromYer < 10, `Expected ~5.89 SAR, got ${sarFromYer}`);

  // Zero rates inside flat customRates must fall back to defaults cleanly
  const withZeros = convertCurrency(3000, 'YER_ADEN', 'SAR', { YER_ADEN: 0, SAR: 0 });
  assert.equal(withZeros, sarFromYer);

  // Nested SAR -> YER_ADEN custom rate
  const nestedRate = convertCurrency(3000, 'YER_ADEN', 'SAR', { SAR: { YER_ADEN: 500 } });
  assert.equal(nestedRate, 6);
});

test('platform-mode: isStoreApprovalRequired defaults to true unless explicitly disabled', () => {
  assert.equal(isStoreApprovalRequired(undefined), true);
  assert.equal(isStoreApprovalRequired(null), true);
  assert.equal(isStoreApprovalRequired('true'), true);
  assert.equal(isStoreApprovalRequired('false'), false);
  assert.equal(isStoreApprovalRequired('FALSE'), false);
});

test('store-helpers: testimonial carousel computes RTL/LTR scroll deltas and safe reviewer initials', () => {
  assert.equal(computeCarouselScrollDelta(1000, 'next', true, 0.8), -800);
  assert.equal(computeCarouselScrollDelta(1000, 'prev', true, 0.8), 800);
  assert.equal(computeCarouselScrollDelta(1000, 'next', false, 0.8), 800);
  assert.equal(computeCarouselScrollDelta(1000, 'prev', false, 0.8), -800);
  assert.equal(computeCarouselScrollDelta(200, 'next', true, 0.8), -260);
  assert.equal(computeCarouselScrollDelta(0, 'prev', false, 0.8), -260);

  assert.equal(getReviewerInitial('أمل محمد'), 'أ');
  assert.equal(getReviewerInitial('  Yusef'), 'Y');
  assert.equal(getReviewerInitial(''), 'ع');
  assert.equal(getReviewerInitial(null), 'ع');
});

test('store-helpers: automatic 1-month renewal and manual subscription date-range validation', () => {
  // Dec 30 -> Jan 30 (exact 1 calendar month from today)
  const decBase = new Date(2026, 11, 30, 14, 30, 0, 0);
  const autoRange = buildAutoMonthlyRenewalRange(decBase, 1);
  assert.equal(autoRange.startDate.getTime(), decBase.getTime());
  assert.equal(toDateInputValue(autoRange.endDate), '2027-01-30');
  assert.equal(autoRange.daysCount, 31);

  // Month-end clamping: Jan 31 + 1 month -> Feb 28 (non-leap year 2027), never March 3
  const jan31 = new Date(2027, 0, 31, 10, 0, 0, 0);
  const febClamped = addCalendarMonths(jan31, 1);
  assert.equal(toDateInputValue(febClamped), '2027-02-28');

  // Expired store renewed via auto-month flips immediately from expired -> active
  const expiredStore = {
    planStatus: 'active',
    planStartDate: '2026-11-01T00:00:00.000Z',
    planEndDate: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(getSubscriptionExpiryInfo(expiredStore).isExpired, true);

  const renewedNow = buildAutoMonthlyRenewalRange(new Date(), 1);
  const renewedInfo = getSubscriptionExpiryInfo({
    planStatus: 'active',
    planStartDate: renewedNow.startDate.toISOString(),
    planEndDate: renewedNow.endDate.toISOString(),
  });
  assert.equal(renewedInfo.isExpired, false);
  assert.equal(renewedInfo.type, 'active');
  assert.ok(renewedInfo.daysLeft >= 28);

  // Manual range validation ("من ... إلى ...")
  const validManual = validateManualSubscriptionRange('2026-12-30', '2027-02-15');
  assert.equal(validManual.valid, true);
  if (validManual.valid) {
    assert.equal(formatSubscriptionDateShort(validManual.startDate), '2026/12/30');
    assert.equal(formatSubscriptionDateShort(validManual.endDate), '2027/02/15');
    assert.equal(validManual.endDate.getHours(), 23);
  }

  // Reject inverted manual range (end < start)
  const invalidManual = validateManualSubscriptionRange('2027-02-15', '2026-12-30');
  assert.equal(invalidManual.valid, false);
});

test('inventory-engine: resolveProductStockStatus detects out-of-stock, low-stock threshold, variants, and unlimited services', () => {
  // Out of stock (stock = 0)
  const outRes = resolveProductStockStatus({ stock: 0, lowStockAlert: 5 });
  assert.equal(outRes.isOut, true);
  assert.equal(outRes.isLow, false);
  assert.equal(outRes.cardBadgeText, 'نفذت الكمية');
  assert.equal(outRes.detailBadgeText, 'نفذت الكمية حالياً');

  // Low stock respecting merchant lowStockAlert = 5 (stock = 4 previously missed by <= 3 hardcode!)
  const low4 = resolveProductStockStatus({ stock: 4, lowStockAlert: 5 });
  assert.equal(low4.isOut, false);
  assert.equal(low4.isLow, true);
  assert.equal(low4.availableStock, 4);
  assert.equal(low4.cardBadgeText, 'متبقي 4 فقط');

  // Low stock count = 2 and 1 phrasing
  const low2 = resolveProductStockStatus({ stock: 2, lowStockAlert: 5 });
  assert.equal(low2.cardBadgeText, 'متبقي 2 فقط');
  assert.ok(low2.detailBadgeText?.includes('2'));
  const low1 = resolveProductStockStatus({ stock: 1, lowStockAlert: 5 });
  assert.equal(low1.cardBadgeText, 'متبقي 1 فقط!');

  // Healthy stock above lowStockAlert
  const ok = resolveProductStockStatus({ stock: 8, lowStockAlert: 5 });
  assert.equal(ok.isOut, false);
  assert.equal(ok.isLow, false);
  assert.equal(ok.cardBadgeText, null);

  // Variants aggregate vs selected variant override
  const prodWithVariants = {
    stock: 20,
    lowStockAlert: 5,
    variants: [{ stock: 0 }, { stock: 3 }],
  };
  const agg = resolveProductStockStatus(prodWithVariants);
  assert.equal(agg.availableStock, 3);
  assert.equal(agg.isLow, true);

  const selectedZeroVariant = resolveProductStockStatus(prodWithVariants, { stock: 0 });
  assert.equal(selectedZeroVariant.isOut, true);
  assert.equal(selectedZeroVariant.cardBadgeText, 'نفذت الكمية');

  // Unlimited service item (stock = 9999, lowStockAlert = 0) shows no scarcity warning
  const serviceItem = resolveProductStockStatus({ stock: 9999, lowStockAlert: 0, tags: ['service:consultation'] }, null, true);
  assert.equal(serviceItem.isUnlimited, true);
  assert.equal(serviceItem.isOut, false);
  assert.equal(serviceItem.isLow, false);
});

test('store-permissions: abandoned_carts store gating and owner-delegated delete permission for staff', () => {
  const starterPlanBlockedStore = { planTier: 'starter', themeConfig: '{}' };
  const starterGrantedStore = {
    planTier: 'starter',
    themeConfig: JSON.stringify({ permissions: { abandonedCarts: true } }),
  };
  const vipRevokedStore = {
    planTier: 'vip',
    themeConfig: JSON.stringify({ permissions: { abandonedCarts: false } }),
  };

  assert.equal(isStoreFeatureAllowed(starterPlanBlockedStore, [], 'abandoned_carts'), false);
  assert.equal(isStoreFeatureAllowed(starterGrantedStore, [], 'abandoned_carts'), true);
  assert.equal(isStoreFeatureAllowed(vipRevokedStore, [], 'abandoned_carts'), false);

  // Store owner can delete ONLY if SEEN allows abandoned_carts on store
  assert.equal(canUserDeleteAbandonedCarts({ role: 'STORE_OWNER' }, starterPlanBlockedStore, []), false);
  assert.equal(canUserDeleteAbandonedCarts({ role: 'STORE_OWNER' }, starterGrantedStore, []), true);
  assert.equal(canUserDeleteAbandonedCarts({ role: 'STORE_OWNER' }, vipRevokedStore, []), false);

  // Store staff can delete ONLY if store allows abandoned_carts AND owner granted delete_abandoned_carts
  assert.equal(
    canUserDeleteAbandonedCarts({ role: 'STORE_STAFF', permissions: ['manage_marketing'] }, starterGrantedStore, []),
    false
  );
  assert.equal(
    canUserDeleteAbandonedCarts({ role: 'STORE_STAFF', permissions: ['delete_abandoned_carts'] }, starterGrantedStore, []),
    true
  );
  assert.equal(
    canUserDeleteAbandonedCarts({ role: 'STORE_STAFF', permissions: ['delete_abandoned_carts'] }, vipRevokedStore, []),
    false
  );
  assert.equal(
    canUserDeleteAbandonedCarts({ role: 'SUPER_ADMIN' }, vipRevokedStore, []),
    true
  );

  // Staff sidebar access follows delegated permissions and restricts owner-only staff/subscription
  assert.equal(canStaffAccessNavSection('abandoned_carts', ['delete_abandoned_carts']), true);
  assert.equal(canStaffAccessNavSection('abandoned_carts', ['manage_orders']), false);
  assert.equal(canStaffAccessNavSection('staff', ['delete_abandoned_carts', 'manage_settings']), false);
});

test('notification-helpers: builds stable product-and-stock IDs, out-of-stock wording, and highlight links', () => {
  // Stable ID uses product.id + stock level instead of fragile array index
  const idA0 = buildLowStockNotificationId({ id: 'prod_a', name: 'ChatGPT Go', stock: 0 });
  const idB0 = buildLowStockNotificationId({ id: 'prod_b', name: 'Netflix', stock: 0 });
  const idA2 = buildLowStockNotificationId({ id: 'prod_a', name: 'ChatGPT Go', stock: 2 });
  assert.equal(idA0, 'low-stock-prod_a-s0');
  assert.notEqual(idA0, idB0);
  assert.notEqual(idA0, idA2);

  // Out-of-stock wording & direct product highlight link
  const outInfo = buildLowStockNotificationInfo({ id: 'prod_a', name: 'ChatGPT Go', stock: 0 }, 'bin-yaqoob');
  assert.equal(outInfo.isOut, true);
  assert.equal(outInfo.title, 'نفذت الكمية: ChatGPT Go');
  assert.equal(outInfo.link, '/merchant/bin-yaqoob/products?highlight=prod_a');

  // Low-stock wording for positive stock
  const lowInfo = buildLowStockNotificationInfo({ id: 'prod_c', name: 'Shahid VIP', stock: 3 }, 'bin-yaqoob');
  assert.equal(lowInfo.isOut, false);
  assert.equal(lowInfo.title, 'تنبيه انخفاض المخزون: Shahid VIP');
  assert.ok(lowInfo.message.includes('3 قطع'));
  assert.equal(lowInfo.link, '/merchant/bin-yaqoob/products?highlight=prod_c');

  // Abandoned cart ID reflects count + rounded total
  assert.equal(buildAbandonedCartNotificationId(5, 155.4), 'abandoned-5-155');
  assert.equal(buildAbandonedCartNotificationId(6, 180), 'abandoned-6-180');

  // Safely parses stored hidden/read ID arrays
  const parsed = parseStoredIdSet('["low-stock-prod_a-s0","order-ord_1"]');
  assert.equal(parsed.has('low-stock-prod_a-s0'), true);
  assert.equal(parsed.has('order-ord_1'), true);
  assert.equal(parseStoredIdSet('{bad json').size, 0);
});

test('network-lite: strips heavy base64 proof/avatars from list payloads while preserving flags and adaptive polling', () => {
  const bigBase64 = 'data:image/jpeg;base64,' + 'A'.repeat(4000);
  const shortUrl = 'https://cdn.example.com/proof.jpg';

  assert.equal(isHeavyInlineMedia(bigBase64), true);
  assert.equal(isHeavyInlineMedia(shortUrl), false);

  const sanitizedOrder = sanitizeOrderForList(
    {
      id: 'ord_1',
      orderNumber: '#1003',
      paymentProofUrl: bigBase64,
      items: JSON.stringify([{ productName: 'ChatGPT', productImage: bigBase64, quantity: 1 }]),
    },
    true
  );
  assert.equal(sanitizedOrder.hasPaymentProof, true);
  assert.equal(sanitizedOrder.paymentProofUrl, null);
  assert.equal(sanitizedOrder.items[0].productImage, '');

  // Keeps short remote proof URL and handles malformed items JSON safely
  const safeUrlOrder = sanitizeOrderForList({
    id: 'ord_2',
    paymentProofUrl: shortUrl,
    items: '{broken-json',
  });
  assert.equal(safeUrlOrder.hasPaymentProof, true);
  assert.equal(safeUrlOrder.paymentProofUrl, shortUrl);
  assert.deepEqual(safeUrlOrder.items, []);

  // Strips passwords & heavy inline avatars from customer lists
  const safeCust = sanitizeCustomerForList({
    id: 'c1',
    name: 'Test Customer',
    password: 'secret-bcrypt-hash',
    resetToken: 'tok123',
    avatarUrl: bigBase64,
  }) as any;
  assert.equal('password' in safeCust, false);
  assert.equal('resetToken' in safeCust, false);
  assert.equal(safeCust.avatarUrl, null);

  // Keeps lightweight remote https avatar URL
  const googleCust = sanitizeCustomerForList({
    id: 'c2',
    name: 'Google User',
    avatarUrl: 'https://lh3.googleusercontent.com/a/avatar',
  });
  assert.equal(googleCust.avatarUrl, 'https://lh3.googleusercontent.com/a/avatar');

  // Adaptive polling relaxes intervals on 0.5-1.5 Mbps connections
  const slowCfg = getAdaptivePollingConfig(true);
  assert.equal(slowCfg.ordersRefreshMs, 0);
  assert.ok(slowCfg.notificationsRefreshMs >= 60_000);
  assert.ok(slowCfg.visitorsRefreshMs >= 30_000);
});
