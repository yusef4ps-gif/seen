export const READ_NOTIFS_STORAGE_PREFIX = 'seen_read_notifs_';
export const HIDDEN_NOTIFS_STORAGE_PREFIX = 'seen_hidden_notifs_';
export const NOTIFS_UPDATED_EVENT = 'seen-notifs-updated';

export function getReadNotifsStorageKey(slug: string): string {
  return `${READ_NOTIFS_STORAGE_PREFIX}${slug}`;
}

export function getHiddenNotifsStorageKey(slug: string): string {
  return `${HIDDEN_NOTIFS_STORAGE_PREFIX}${slug}`;
}

export function parseStoredIdSet(raw: string | null): Set<string> {
  if (!raw) return new Set<string>();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set<string>();
    return new Set(parsed.map((item) => String(item)));
  } catch {
    return new Set<string>();
  }
}

export function readStoredIdSet(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set<string>();
  try {
    return parseStoredIdSet(window.localStorage.getItem(key));
  } catch {
    return new Set<string>();
  }
}

export function persistStoredIdSet(key: string, ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore quota errors
  }
}

export function readReadNotifIds(slug: string): Set<string> {
  return slug ? readStoredIdSet(getReadNotifsStorageKey(slug)) : new Set<string>();
}

export function readHiddenNotifIds(slug: string): Set<string> {
  return slug ? readStoredIdSet(getHiddenNotifsStorageKey(slug)) : new Set<string>();
}

export function dispatchNotifsUpdated(slug: string): void {
  if (typeof window === 'undefined' || !slug) return;
  try {
    window.dispatchEvent(new CustomEvent(NOTIFS_UPDATED_EVENT, { detail: { slug } }));
  } catch {
    // ignore
  }
}

export function buildBroadcastNotificationId(broadcastId: string): string {
  return `broadcast-${String(broadcastId)}`;
}

export function buildOrderNotificationId(orderId: string): string {
  return `order-${String(orderId)}`;
}

export function buildAbandonedCartNotificationId(count: number, total?: number | null): string {
  const safeCount = Math.max(0, Number(count) || 0);
  const roundedTotal = Math.round(Number(total) || 0);
  return `abandoned-${safeCount}-${roundedTotal}`;
}

export interface LowStockNotificationProduct {
  id?: string | null;
  name?: string | null;
  stock: number;
}

export function buildLowStockNotificationId(prod: LowStockNotificationProduct): string {
  const rawKey = prod.id && String(prod.id).trim() ? String(prod.id).trim() : String(prod.name || 'item').trim();
  const safeStock = Math.max(0, Number(prod.stock) || 0);
  return `low-stock-${rawKey}-s${safeStock}`;
}

export interface LowStockNotificationInfo {
  id: string;
  isOut: boolean;
  title: string;
  message: string;
  link: string;
}

export function buildLowStockNotificationInfo(
  prod: LowStockNotificationProduct,
  slug: string
): LowStockNotificationInfo {
  const productName = String(prod.name || 'منتج').trim();
  const safeStock = Math.max(0, Number(prod.stock) || 0);
  const isOut = safeStock <= 0;
  const id = buildLowStockNotificationId({ ...prod, stock: safeStock });
  const link = prod.id
    ? `/merchant/${slug}/products?highlight=${encodeURIComponent(String(prod.id))}`
    : `/merchant/${slug}/products`;

  return {
    id,
    isOut,
    title: isOut ? `نفذت الكمية: ${productName}` : `تنبيه انخفاض المخزون: ${productName}`,
    message: isOut
      ? `المنتج "${productName}" نفدت كميته بالكامل (0 متبقي)، اضغط للانتقال إلى صفحة المنتج.`
      : `تنبيه: مخزون "${productName}" قارب على النفاذ (باقي ${safeStock} ${safeStock === 1 ? 'قطعة' : 'قطع'} فقط).`,
    link,
  };
}
