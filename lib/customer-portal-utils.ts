export type CustomerPortalItemKind = 'digital' | 'consultation' | 'product';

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
  productById?: Map<string, any>
): CustomerPortalOrderItem {
  const matchedProduct = item?.productId && productById ? productById.get(item.productId) : undefined;
  const price = Number(item?.price) || 0;
  const orderTotal = Number(order?.total) || 0;
  const isFree = orderTotal === 0 || price === 0;
  const digitalFileUrl = item?.digitalFileUrl || matchedProduct?.digitalFileUrl;
  const digitalFileName = item?.digitalFileName || matchedProduct?.digitalFileName;
  const digitalFileAccess = item?.digitalFileAccess || matchedProduct?.digitalFileAccess;

  const canDownload = Boolean(
    digitalFileUrl &&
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
    kind,
    kindLabel,
  };
}
