import { StaffPermission, Store, StoreFeaturePermissions, SubscriptionPlan } from '@/lib/types';
import { storeEngine } from '@/lib/store-engine';

export type StoreOptionalFeature = 'marketing_pixels' | 'legal_pages' | 'abandoned_carts';

export type StorePermissionSubject =
  | {
      planTier?: string | null;
      themeConfig?: Store['themeConfig'] | string | null;
      storeServices?: unknown;
    }
  | null
  | undefined;

export type FeatureAccessSource = 'store_grant' | 'store_hide' | 'plan' | 'default_hidden';

export interface StoreFeatureSummaryItem {
  allowed: boolean;
  explicit?: boolean;
  planAllowed: boolean;
  source: FeatureAccessSource;
}

/**
 * Parses a JSON object safely from a string or returns the plain object if already parsed.
 */
export function parseJsonObject(value: unknown): Record<string, any> | null {
  if (!value) return null;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, any>;
  }
  return null;
}

function getPermissionFieldKey(feature: StoreOptionalFeature): keyof StoreFeaturePermissions {
  if (feature === 'marketing_pixels') return 'marketingPixels';
  if (feature === 'abandoned_carts') return 'abandonedCarts';
  return 'legalPages';
}

/**
 * Reads explicit per-store override (true = granted, false = hidden, undefined = follow plan/default).
 */
export function getStoreExplicitFeatureOverride(
  store: StorePermissionSubject,
  feature: StoreOptionalFeature
): boolean | undefined {
  if (!store) return undefined;
  const fieldKey = getPermissionFieldKey(feature);

  const cfg = parseJsonObject(store.themeConfig);
  const perms = parseJsonObject(cfg?.permissions);
  if (perms && typeof perms[fieldKey] === 'boolean') {
    return perms[fieldKey];
  }

  const svcs = parseJsonObject((store as any).storeServices);
  if (svcs && typeof svcs[fieldKey] === 'boolean') {
    return svcs[fieldKey];
  }

  return undefined;
}

function getPlanFeatureAllowed(
  store: StorePermissionSubject,
  plans: SubscriptionPlan[] | undefined,
  feature: StoreOptionalFeature
): boolean {
  if (!store) return false;
  const candidatePlans = (plans && plans.length > 0) ? plans : storeEngine.getPlans();
  const tier = store.planTier?.toLowerCase();
  const plan =
    candidatePlans.find((p) => p.id?.toLowerCase() === tier) ||
    storeEngine.getPlans().find((p) => p.id?.toLowerCase() === tier);

  if (plan && Array.isArray(plan.features)) {
    return plan.features.includes(feature);
  }
  return false;
}

/**
 * Resolves whether an optional merchant settings feature ('marketing_pixels' | 'legal_pages')
 * is enabled for a store. Defaults to false (hidden initially) unless explicitly granted
 * on the store by Super Admin or enabled on the store's subscription plan.
 */
export function isStoreFeatureAllowed(
  store: StorePermissionSubject,
  plans?: SubscriptionPlan[],
  feature: StoreOptionalFeature = 'marketing_pixels'
): boolean {
  if (!store) return false;
  const explicit = getStoreExplicitFeatureOverride(store, feature);
  if (typeof explicit === 'boolean') {
    return explicit;
  }
  return getPlanFeatureAllowed(store, plans, feature);
}

/**
 * Returns full resolution details for Super Admin controls and UI badges.
 */
export function resolveStorePermissionsSummary(
  store: StorePermissionSubject,
  plans?: SubscriptionPlan[]
): {
  marketingPixels: StoreFeatureSummaryItem;
  legalPages: StoreFeatureSummaryItem;
  abandonedCarts: StoreFeatureSummaryItem;
} {
  const buildSummary = (feature: StoreOptionalFeature): StoreFeatureSummaryItem => {
    const explicit = getStoreExplicitFeatureOverride(store, feature);
    const planAllowed = getPlanFeatureAllowed(store, plans, feature);
    if (explicit === true) {
      return { allowed: true, explicit: true, planAllowed, source: 'store_grant' };
    }
    if (explicit === false) {
      return { allowed: false, explicit: false, planAllowed, source: 'store_hide' };
    }
    if (planAllowed) {
      return { allowed: true, explicit: undefined, planAllowed: true, source: 'plan' };
    }
    return { allowed: false, explicit: undefined, planAllowed: false, source: 'default_hidden' };
  };

  return {
    marketingPixels: buildSummary('marketing_pixels'),
    legalPages: buildSummary('legal_pages'),
    abandonedCarts: buildSummary('abandoned_carts'),
  };
}

/**
 * Safely parses stored staff permissions from a JSON string or array.
 */
export function parseStaffPermissions(raw: unknown): StaffPermission[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is StaffPermission => typeof item === 'string');
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is StaffPermission => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Determines whether the active dashboard user may delete abandoned carts for a store:
 * - Store must have 'abandoned_carts' allowed by SEEN Admin / plan (SUPER_ADMIN may override).
 * - SUPER_ADMIN & STORE_OWNER may delete when store feature is active.
 * - STORE_STAFF may delete ONLY if granted 'delete_abandoned_carts' by the store owner.
 */
export function canUserDeleteAbandonedCarts(
  user: { role?: string | null; permissions?: unknown } | null | undefined,
  store: StorePermissionSubject,
  plans?: SubscriptionPlan[]
): boolean {
  if (!user?.role || !store) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (!isStoreFeatureAllowed(store, plans, 'abandoned_carts')) return false;
  if (user.role === 'STORE_OWNER') return true;
  if (user.role === 'STORE_STAFF') {
    return parseStaffPermissions(user.permissions).includes('delete_abandoned_carts');
  }
  return false;
}

/**
 * Maps merchant sidebar navigation sections to staff permissions for STORE_STAFF filtering.
 */
export function canStaffAccessNavSection(navId: string, permissions: unknown): boolean {
  const perms = parseStaffPermissions(permissions);
  if (navId === 'notifications') return true;
  if (navId === 'staff' || navId === 'subscription') return false;
  if (navId === 'dashboard' || navId === 'reports' || navId === 'audit') {
    return perms.includes('view_analytics') || perms.length > 0;
  }
  if (navId === 'products') return perms.includes('manage_products');
  if (navId === 'inventory') return perms.includes('manage_inventory');
  if (navId === 'orders' || navId === 'payments' || navId === 'returns') return perms.includes('manage_orders');
  if (navId === 'crm' || navId === 'reviews') return perms.includes('manage_customers');
  if (navId === 'abandoned_carts') {
    return perms.includes('manage_marketing') || perms.includes('delete_abandoned_carts');
  }
  if (navId === 'coupons' || navId === 'offers') return perms.includes('manage_marketing');
  if (navId === 'settings') return perms.includes('manage_settings');
  if (navId === 'theme_builder') return perms.includes('manage_theme');
  if (navId === 'ai_advisor') return perms.includes('manage_marketing') || perms.includes('manage_products');
  return false;
}
