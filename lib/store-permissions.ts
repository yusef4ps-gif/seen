import { Store, StoreFeaturePermissions, SubscriptionPlan } from '@/lib/types';
import { storeEngine } from '@/lib/store-engine';

export type StoreOptionalFeature = 'marketing_pixels' | 'legal_pages';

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
  return feature === 'marketing_pixels' ? 'marketingPixels' : 'legalPages';
}

/**
 * Reads explicit per-store override (true = granted, false = hidden, undefined = follow plan/default).
 */
export function getStoreExplicitFeatureOverride(
  store: Partial<Store> | null | undefined,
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
  store: Partial<Store> | null | undefined,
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
  store: Partial<Store> | null | undefined,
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
  store: Partial<Store> | null | undefined,
  plans?: SubscriptionPlan[]
): {
  marketingPixels: StoreFeatureSummaryItem;
  legalPages: StoreFeatureSummaryItem;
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
  };
}
