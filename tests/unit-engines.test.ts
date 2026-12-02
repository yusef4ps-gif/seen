import test from 'node:test';
import assert from 'node:assert/strict';
import { convertCurrency, formatCurrency } from '../lib/currency-engine';
import { calculateInventoryOverview } from '../lib/inventory-engine';
import { isAiAllowedForStore } from '../lib/ai-access';
import { isStoreFeatureAllowed, resolveStorePermissionsSummary } from '../lib/store-permissions';
import {
  normalizePlatformOfferingMode,
  isServiceCreationAllowed,
  isStoreCreationAllowed,
  getAllowedStoreCreationTypes,
  resolveStoreCreationType,
  resolveEffectiveLandingChoice,
  validateRequestedStoreCreationType,
  normalizeShowcaseSlug,
} from '../lib/platform-mode';
import { partitionOrphanedStoreOwners } from '../lib/account-cleanup';
import { getSubscriptionExpiryInfo } from '../lib/store-helpers';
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
