export type LiteModePreference = 'auto' | 'lite' | 'normal';

export const LITE_MODE_STORAGE_KEY = 'seen_lite_mode_pref';
export const LITE_MODE_EVENT = 'seen-lite-mode-changed';
const SWR_CACHE_PREFIX = 'seen_swr_cache_v1_';
const MAX_LOCAL_CACHE_BYTES = 180_000;

export function isHeavyInlineMedia(value?: unknown, maxLen = 512): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:') && trimmed.length > maxLen) return true;
  return trimmed.length > 2048;
}

export function parseOrderItemsSafe(rawItems: unknown): any[] {
  let list: any[] = [];
  if (Array.isArray(rawItems)) {
    list = rawItems;
  } else if (typeof rawItems === 'string' && rawItems.trim()) {
    try {
      const parsed = JSON.parse(rawItems);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return [];
    }
  }

  return list.map((item) => {
    if (!item || typeof item !== 'object') return item;
    if (isHeavyInlineMedia(item.productImage)) {
      return { ...item, productImage: '' };
    }
    return item;
  });
}

export function sanitizeOrderForList<T extends Record<string, any>>(
  order: T,
  hasProofHint?: boolean
): Omit<T, 'items' | 'paymentProofUrl'> & {
  items: any[];
  paymentProofUrl: string | null;
  hasPaymentProof: boolean;
} {
  const rawProof = typeof order.paymentProofUrl === 'string' ? order.paymentProofUrl.trim() : '';
  const hasPaymentProof = Boolean(hasProofHint || rawProof.length > 0);
  const lightweightProof = rawProof && !isHeavyInlineMedia(rawProof) ? rawProof : null;

  return {
    ...order,
    items: parseOrderItemsSafe(order.items),
    paymentProofUrl: lightweightProof,
    hasPaymentProof,
  };
}

export function sanitizeCustomerForList<T extends Record<string, any>>(
  customer: T
): Omit<T, 'password' | 'resetToken' | 'resetTokenExpiry' | 'otpCode' | 'otpExpiry' | 'avatarUrl'> & {
  avatarUrl: string | null;
} {
  const {
    password: _pw,
    resetToken: _rt,
    resetTokenExpiry: _rte,
    otpCode: _oc,
    otpExpiry: _oe,
    avatarUrl,
    ...rest
  } = customer;

  const cleanAvatar =
    typeof avatarUrl === 'string' && avatarUrl.trim() && !isHeavyInlineMedia(avatarUrl)
      ? avatarUrl.trim()
      : null;

  return {
    ...rest,
    avatarUrl: cleanAvatar,
  };
}

export function getLiteModePreference(): LiteModePreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const val = window.localStorage.getItem(LITE_MODE_STORAGE_KEY);
    if (val === 'lite' || val === 'normal' || val === 'auto') return val;
  } catch {}
  return 'auto';
}

export function setLiteModePreference(pref: LiteModePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LITE_MODE_STORAGE_KEY, pref);
    window.dispatchEvent(new CustomEvent(LITE_MODE_EVENT, { detail: { pref } }));
  } catch {}
}

export function isSlowNetworkDetected(): boolean {
  const pref = getLiteModePreference();
  if (pref === 'lite') return true;
  if (pref === 'normal') return false;

  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  if (typeof conn.effectiveType === 'string' && ['slow-2g', '2g', '3g'].includes(conn.effectiveType)) {
    return true;
  }
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink <= 1.8) {
    return true;
  }
  return false;
}

export interface AdaptivePollingConfig {
  isSlow: boolean;
  ordersRefreshMs: number;
  notificationsRefreshMs: number;
  visitorsRefreshMs: number;
  dedupingIntervalMs: number;
}

export function getAdaptivePollingConfig(slowOverride?: boolean): AdaptivePollingConfig {
  const isSlow = typeof slowOverride === 'boolean' ? slowOverride : isSlowNetworkDetected();
  if (isSlow) {
    return {
      isSlow: true,
      ordersRefreshMs: 0, // Manual or mutation refresh only on constrained 0.5-1.5 Mbps connections
      notificationsRefreshMs: 90_000,
      visitorsRefreshMs: 45_000,
      dedupingIntervalMs: 60_000,
    };
  }
  return {
    isSlow: false,
    ordersRefreshMs: 90_000,
    notificationsRefreshMs: 45_000,
    visitorsRefreshMs: 25_000,
    dedupingIntervalMs: 30_000,
  };
}

export function readMerchantSwrFallback<T>(key?: string | null): T | undefined {
  if (typeof window === 'undefined' || !key) return undefined;
  try {
    const raw = window.localStorage.getItem(`${SWR_CACHE_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && 'data' in parsed) {
      return parsed.data as T;
    }
  } catch {}
  return undefined;
}

export function writeMerchantSwrFallback<T>(key?: string | null, data?: T): void {
  if (typeof window === 'undefined' || !key || data === undefined || data === null) return;
  try {
    const serialized = JSON.stringify({ ts: Date.now(), data });
    if (serialized.length > MAX_LOCAL_CACHE_BYTES) {
      // Never bloat localStorage on constrained devices
      return;
    }
    window.localStorage.setItem(`${SWR_CACHE_PREFIX}${key}`, serialized);
  } catch {}
}
