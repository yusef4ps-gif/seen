/**
 * Pure platform offering mode helpers shared between Landing Page, Navbar,
 * Create-Store wizard, Server Actions, and Super Admin settings.
 */

export type PlatformOfferingMode = 'both' | 'service_only' | 'store_only';
export type LandingPreviewFocus = 'service' | 'store';
export type StoreCreationModelType = 'SERVICE' | 'PHYSICAL';

export const PLATFORM_OFFERING_MODE_KEY = 'platform_offering_mode';
export const PINNED_SHOWCASE_STORE_SLUG_KEY = 'pinned_showcase_store_slug';
export const PINNED_SHOWCASE_SERVICE_SLUG_KEY = 'pinned_showcase_service_slug';
export const LANDING_HERO_LAPTOP_IMAGE_KEY = 'landing_hero_laptop_image';
export const LANDING_HERO_PHONE_IMAGE_KEY = 'landing_hero_phone_image';
export const REQUIRE_STORE_APPROVAL_KEY = 'require_store_approval';

export function isStoreApprovalRequired(raw?: string | null): boolean {
  return (raw || '').trim().toLowerCase() !== 'false';
}

export interface PinnedShowcaseItem {
  id: string;
  name: string;
  price: number;
  category: string;
  productType?: string;
}

export interface PinnedShowcaseProfile {
  slug: string;
  name: string;
  description: string;
  category: string;
  logo?: string;
  primaryColor: string;
  baseCurrency: string;
  storeType: StoreCreationModelType;
  professionalTitle?: string;
  sampleItems: PinnedShowcaseItem[];
}

export function normalizeShowcaseSlug(raw?: string | null): string {
  return (raw || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
}

export interface PlatformOfferingOptionMeta {
  id: PlatformOfferingMode;
  title: string;
  badge: string;
  desc: string;
  bullets: string[];
}

export const PLATFORM_OFFERING_OPTIONS: PlatformOfferingOptionMeta[] = [
  {
    id: 'both',
    title: 'عرض الخيارين معاً (الصفحة المهنية + المتجر الإلكتروني)',
    badge: 'الوضع الشامل الافتراضي',
    desc: 'يظهر للزوار خيار إنشاء الصفحة المهنية وخيار إنشاء المتجر الإلكتروني مع اللابتوب التفاعلي لكلا النموذجين.',
    bullets: [
      'إظهار بطاقتي الاختيار في الصفحة الرئيسية مع التبديل التفاعلي في اللابتوب',
      'إتاحة إنشاء المتاجر الإلكترونية والصفحات المهنية في معالج التسجيل',
      'إظهار جميع روابط المسارين في الشريط العلوي والتذييل',
    ],
  },
  {
    id: 'service_only',
    title: 'إظهار إنشاء الصفحة المهنية فقط',
    badge: 'وضع الفريلانسر والاستشارات',
    desc: 'يتم إخفاء خيار المتجر الإلكتروني كلياً من الواجهة الرئيسية ومعالج التسجيل، ويتم توجيه العملاء لإنشاء صفحتهم المهنية فقط.',
    bullets: [
      'إخفاء أزرار وبطاقة إنشاء المتجر الإلكتروني عن العملاء',
      'توجيه اللابتوب التفاعلي لعرض الصفحة المهنية (للعميل وللتاجر)',
      'حصر معالج التسجيل /create-store على نوع الصفحة المهنية تلقائياً',
    ],
  },
  {
    id: 'store_only',
    title: 'إظهار إنشاء المتجر الإلكتروني فقط',
    badge: 'وضع التجارة الإلكترونية',
    desc: 'يتم إخفاء خيار الصفحة المهنية كلياً من الواجهة الرئيسية ومعالج التسجيل، ويتم توجيه العملاء لإنشاء متجر إلكتروني فقط.',
    bullets: [
      'إخفاء أزرار وبطاقة إنشاء الصفحة المهنية عن العملاء',
      'توجيه اللابتوب التفاعلي لعرض المتجر الإلكتروني التفاعلي',
      'حصر معالج التسجيل /create-store على نوع المتجر الإلكتروني تلقائياً',
    ],
  },
];

export function normalizePlatformOfferingMode(raw?: string | null): PlatformOfferingMode {
  const normalized = (raw || '').trim().toLowerCase();
  if (normalized === 'service_only') return 'service_only';
  if (normalized === 'store_only') return 'store_only';
  return 'both';
}

export function isServiceCreationAllowed(mode: PlatformOfferingMode): boolean {
  return mode === 'both' || mode === 'service_only';
}

export function isStoreCreationAllowed(mode: PlatformOfferingMode): boolean {
  return mode === 'both' || mode === 'store_only';
}

export function getAllowedStoreCreationTypes(mode: PlatformOfferingMode): StoreCreationModelType[] {
  if (mode === 'service_only') return ['SERVICE'];
  if (mode === 'store_only') return ['PHYSICAL'];
  return ['PHYSICAL', 'SERVICE'];
}

export function resolveStoreCreationType(
  mode: PlatformOfferingMode,
  requested?: string | null
): StoreCreationModelType {
  if (mode === 'service_only') return 'SERVICE';
  if (mode === 'store_only') return 'PHYSICAL';

  const normalized = (requested || '').trim().toLowerCase();
  if (normalized === 'service') return 'SERVICE';
  return 'PHYSICAL';
}

export function resolveEffectiveLandingChoice(
  mode: PlatformOfferingMode,
  preferred?: LandingPreviewFocus | null
): LandingPreviewFocus {
  if (mode === 'service_only') return 'service';
  if (mode === 'store_only') return 'store';
  return preferred === 'store' ? 'store' : 'service';
}

export function validateRequestedStoreCreationType(
  mode: PlatformOfferingMode,
  requestedType?: string | null
): { allowed: boolean; effectiveType: StoreCreationModelType; error?: string } {
  const normalizedUpper = (requestedType || 'PHYSICAL').trim().toUpperCase();
  if (mode === 'service_only' && normalizedUpper === 'PHYSICAL') {
    return {
      allowed: false,
      effectiveType: 'SERVICE',
      error: 'المنصة مفعّلة حالياً لإنشاء الصفحات المهنية فقط حسب إعدادات الإدارة.',
    };
  }
  if (mode === 'store_only' && normalizedUpper === 'SERVICE') {
    return {
      allowed: false,
      effectiveType: 'PHYSICAL',
      error: 'المنصة مفعّلة حالياً لإنشاء المتاجر الإلكترونية فقط حسب إعدادات الإدارة.',
    };
  }

  return {
    allowed: true,
    effectiveType: normalizedUpper === 'SERVICE' ? 'SERVICE' : 'PHYSICAL',
  };
}
