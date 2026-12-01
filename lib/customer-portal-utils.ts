export type CustomerPortalItemKind = 'digital' | 'consultation' | 'product';

export interface SubscriptionDurationInfo {
  days: number;
  label: string;
}

export interface CustomerOwnedProductInfo {
  productId: string;
  orderId: string;
  orderNumber: string;
  orderDate: string | Date;
  orderStatus: string;
  isActive: boolean;
  isExpired: boolean;
  expiresAt: string | null;
  isSubscription: boolean;
  subscriptionCycleLabel: string | null;
  kind: CustomerPortalItemKind;
  detailKey: string;
  digitalFileUrl?: string;
  digitalFileName?: string;
  canDownload: boolean;
}

export function getProductSubscriptionDurationDays(
  rawTags?: string[] | string | null
): SubscriptionDurationInfo | null {
  let tags: string[] = [];
  if (Array.isArray(rawTags)) {
    tags = rawTags;
  } else if (typeof rawTags === 'string') {
    try {
      const parsed = JSON.parse(rawTags);
      if (Array.isArray(parsed)) tags = parsed;
    } catch {
      tags = [rawTags];
    }
  }

  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const trimmed = tag.trim().toLowerCase();
    if (trimmed === 'subscription:weekly') return { days: 7, label: 'أسبوعي' };
    if (trimmed === 'subscription:monthly') return { days: 30, label: 'شهري' };
    if (trimmed === 'subscription:quarterly') return { days: 90, label: 'ربع سنوي' };
    if (trimmed === 'subscription:yearly') return { days: 365, label: 'سنوي' };
    const match = trimmed.match(/^subscription:(\d+)([dmwy]?)$/);
    if (match) {
      const n = Number(match[1]);
      if (n > 0) {
        const unit = match[2] || 'd';
        const multiplier = unit === 'y' ? 365 : unit === 'm' ? 30 : unit === 'w' ? 7 : 1;
        return { days: n * multiplier, label: `${n * multiplier} يوم` };
      }
    }
  }
  return null;
}

export function getCustomerProductOwnershipMap(
  orders: any[],
  products: any[],
  isServiceStore: boolean,
  now: Date = new Date()
): Map<string, CustomerOwnedProductInfo> {
  const ownershipMap = new Map<string, CustomerOwnedProductInfo>();
  const productById = new Map<string, any>();
  (products || []).forEach((p: any) => {
    if (p?.id) productById.set(p.id, p);
  });

  const sortedOrders = [...(orders || [])].sort(
    (a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
  );

  for (const order of sortedOrders) {
    if (!order || order.status === 'cancelled') continue;
    let orderItems: any[] = [];
    try {
      orderItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items || [];
    } catch {
      orderItems = [];
    }

    for (const rawItem of orderItems) {
      const productId = rawItem?.productId;
      if (!productId) continue;

      const matchedProduct = productById.get(productId);
      const classified = classifyCustomerOrderItem(rawItem, order, isServiceStore, productById);
      const subscriptionInfo = getProductSubscriptionDurationDays(
        matchedProduct?.tags ?? rawItem?.tags
      );

      // Pure retail physical items without digital attachment or subscription can be re-ordered freely
      const tracksSingleOwnership = Boolean(
        classified.digitalFileUrl ||
          subscriptionInfo ||
          classified.kind === 'consultation' ||
          isServiceStore
      );
      if (!tracksSingleOwnership) continue;

      const existing = ownershipMap.get(productId);
      if (existing?.isActive) continue;

      const createdAtMs = new Date(order.createdAt || now).getTime();
      let isExpired = false;
      let expiresAt: string | null = null;
      if (subscriptionInfo && !isNaN(createdAtMs)) {
        const expMs = createdAtMs + subscriptionInfo.days * 86_400_000;
        expiresAt = new Date(expMs).toISOString();
        isExpired = now.getTime() >= expMs;
      }

      const isActive = !isExpired;
      ownershipMap.set(productId, {
        productId,
        orderId: order.id,
        orderNumber: order.orderNumber || '',
        orderDate: order.createdAt || now.toISOString(),
        orderStatus: order.status || 'new',
        isActive,
        isExpired,
        expiresAt,
        isSubscription: Boolean(subscriptionInfo),
        subscriptionCycleLabel: subscriptionInfo?.label || null,
        kind: classified.kind,
        detailKey: `${order.id}-${productId}`,
        digitalFileUrl: classified.digitalFileUrl,
        digitalFileName: classified.digitalFileName,
        canDownload: classified.canDownload && isActive,
      });
    }
  }

  return ownershipMap;
}

export interface CustomerPortalOrderItem {
  uniqueId: string;
  productId?: string;
  orderId: string;
  orderNumber: string;
  orderDate: string | Date;
  orderStatus: string;
  orderTotal: number;
  name: string;
  image?: string;
  description?: string;
  price: number;
  quantity: number;
  variantName?: string;
  isFree: boolean;
  digitalFileUrl?: string;
  digitalFileName?: string;
  digitalFileAccess?: string;
  canDownload: boolean;
  isSubscription?: boolean;
  subscriptionCycleLabel?: string | null;
  expiresAt?: string | null;
  isExpired?: boolean;
  kind: CustomerPortalItemKind;
  kindLabel: string;
}

export function getDigitalFileBadge(fileName?: string | null, url?: string | null): string {
  const source = `${fileName || ''} ${url || ''}`.toLowerCase();
  if (source.includes('.pdf')) return 'PDF';
  if (source.includes('.docx') || source.includes('.doc')) return 'WORD';
  if (source.includes('.xlsx') || source.includes('.xls')) return 'EXCEL';
  if (source.includes('.pptx') || source.includes('.ppt')) return 'PPT';
  if (source.includes('.zip') || source.includes('.rar')) return 'ZIP';
  if (source.includes('.mp4') || source.includes('.mov')) return 'VIDEO';
  if (source.includes('.mp3') || source.includes('.wav')) return 'AUDIO';
  return 'ملف رقمي';
}

export function classifyCustomerOrderItem(
  item: any,
  order: any,
  isServiceStore: boolean,
  productById?: Map<string, any>,
  now: Date = new Date()
): CustomerPortalOrderItem {
  const matchedProduct = item?.productId && productById ? productById.get(item.productId) : undefined;
  const price = Number(item?.price) || 0;
  const orderTotal = Number(order?.total) || 0;
  const isFree = orderTotal === 0 || price === 0;
  const digitalFileUrl = item?.digitalFileUrl || matchedProduct?.digitalFileUrl;
  const digitalFileName = item?.digitalFileName || matchedProduct?.digitalFileName;
  const digitalFileAccess = item?.digitalFileAccess || matchedProduct?.digitalFileAccess;

  const subscriptionInfo = getProductSubscriptionDurationDays(
    matchedProduct?.tags ?? item?.tags
  );
  let isExpired = false;
  let expiresAt: string | null = null;
  if (subscriptionInfo && order?.createdAt) {
    const createdMs = new Date(order.createdAt).getTime();
    if (!isNaN(createdMs)) {
      const expMs = createdMs + subscriptionInfo.days * 86_400_000;
      expiresAt = new Date(expMs).toISOString();
      isExpired = now.getTime() >= expMs;
    }
  }

  const canDownload = Boolean(
    digitalFileUrl &&
    !isExpired &&
    (isFree ||
      digitalFileAccess === 'instant' ||
      order?.status === 'delivered' ||
      order?.status === 'processing' ||
      order?.paymentProofStatus === 'verified')
  );

  const tags: string[] = Array.isArray(matchedProduct?.tags) ? matchedProduct.tags : [];
  const rawName = String(item?.productName || item?.name || matchedProduct?.name || '');
  const looksLikeConsultation =
    tags.some((t) => t === 'service:consultation' || t.startsWith('sessions:')) ||
    /استشار|جلس|حجز|استكشاف|لقاء/i.test(rawName);

  let kind: CustomerPortalItemKind = 'product';
  if (digitalFileUrl && !looksLikeConsultation) {
    kind = 'digital';
  } else if (looksLikeConsultation || isServiceStore) {
    kind = 'consultation';
  }

  const kindLabel =
    kind === 'digital' ? 'منتج رقمي' : kind === 'consultation' ? 'استشارة / خدمة' : 'منتج';

  return {
    uniqueId: `${order?.id || 'ord'}-${item?.productId || rawName || 'item'}`,
    productId: item?.productId,
    orderId: order?.id || '',
    orderNumber: order?.orderNumber || '',
    orderDate: order?.createdAt || new Date().toISOString(),
    orderStatus: order?.status || 'new',
    orderTotal,
    name: rawName || (kind === 'consultation' ? 'خدمة واستشارة' : 'منتج رقمي'),
    image: item?.productImage || item?.image || matchedProduct?.images?.[0],
    description: matchedProduct?.description || '',
    price,
    quantity: Number(item?.quantity) || 1,
    variantName: item?.variantName,
    isFree,
    digitalFileUrl,
    digitalFileName,
    digitalFileAccess,
    canDownload,
    isSubscription: Boolean(subscriptionInfo),
    subscriptionCycleLabel: subscriptionInfo?.label || null,
    expiresAt,
    isExpired,
    kind,
    kindLabel,
  };
}
