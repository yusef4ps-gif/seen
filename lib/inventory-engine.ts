import { Product, ProductVariant } from './types';

export interface InventoryOverview {
  totalProducts: number;
  totalUnitsInStock: number;
  totalStockValueUSD: number;
  lowStockItemsCount: number;
  outOfStockItemsCount: number;
  fastMovingCount: number;
  slowMovingCount: number;
}

export interface ProductStockStatus {
  availableStock: number;
  lowThreshold: number;
  isUnlimited: boolean;
  isOut: boolean;
  isLow: boolean;
  cardBadgeText: string | null;
  detailBadgeText: string | null;
}

/**
 * Resolves storefront stock visibility for a product (and optional selected variant),
 * honoring the merchant's `lowStockAlert` threshold while treating default unlimited
 * service items (`stock >= 9999` & `lowStockAlert === 0`) as non-scarce.
 */
export function resolveProductStockStatus(
  product:
    | {
        stock?: number | null;
        lowStockAlert?: number | null;
        variants?: Array<Pick<ProductVariant, 'stock'>> | null;
        tags?: string[] | string | null;
      }
    | null
    | undefined,
  selectedVariant?: Pick<ProductVariant, 'stock'> | null,
  isServiceStore = false
): ProductStockStatus {
  if (!product) {
    return {
      availableStock: 0,
      lowThreshold: 5,
      isUnlimited: false,
      isOut: true,
      isLow: false,
      cardBadgeText: 'نفذت الكمية',
      detailBadgeText: 'نفذت الكمية حالياً',
    };
  }

  const tags = Array.isArray(product.tags)
    ? product.tags
    : typeof product.tags === 'string'
      ? (() => {
          try {
            const parsed = JSON.parse(product.tags as any);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        })()
      : [];

  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
  const availableStock = selectedVariant
    ? Math.max(0, Number(selectedVariant.stock) || 0)
    : hasVariants
      ? product.variants!.reduce((sum, v) => sum + Math.max(0, Number(v?.stock) || 0), 0)
      : Math.max(0, Number(product.stock) || 0);

  const rawAlert = Number(product.lowStockAlert);
  const lowThreshold = rawAlert > 0 ? rawAlert : 5;

  const isTaggedService = tags.some(
    (t: string) => t === 'service:consultation' || t.startsWith('sessions:')
  );
  const isUnlimited =
    (isServiceStore && availableStock >= 9999) ||
    (isTaggedService && availableStock >= 9999) ||
    (rawAlert === 0 && availableStock >= 9999);

  if (isUnlimited) {
    return {
      availableStock,
      lowThreshold,
      isUnlimited: true,
      isOut: false,
      isLow: false,
      cardBadgeText: null,
      detailBadgeText: null,
    };
  }

  const isOut = availableStock <= 0;
  const isLow = availableStock > 0 && availableStock <= lowThreshold;

  const cardBadgeText = isOut
    ? 'نفذت الكمية'
    : isLow
      ? availableStock === 1
        ? 'متبقي 1 فقط!'
        : `متبقي ${availableStock} فقط`
      : null;

  const detailBadgeText = isOut
    ? 'نفذت الكمية حالياً'
    : isLow
      ? availableStock === 1
        ? 'على وشك النفاد — متبقي قطعة واحدة فقط!'
        : availableStock === 2
          ? 'على وشك النفاد — متبقي قطعتان (2) فقط'
          : `على وشك النفاد — المتبقي ${availableStock} فقط في المخزون`
      : null;

  return {
    availableStock,
    lowThreshold,
    isUnlimited: false,
    isOut,
    isLow,
    cardBadgeText,
    detailBadgeText,
  };
}

export function calculateInventoryOverview(products: Product[]): InventoryOverview {
  let totalUnits = 0;
  let totalValue = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let fastMovingCount = 0;
  let slowMovingCount = 0;

  products.forEach((p) => {
    // Total stock considering variants or main stock
    const currentStock = p.variants && p.variants.length > 0
      ? p.variants.reduce((sum, v) => sum + (v.stock || 0), 0)
      : (p.stock || 0);

    totalUnits += currentStock;
    totalValue += (currentStock * p.price);

    if (currentStock === 0) {
      outOfStockCount++;
    } else if (currentStock <= (p.lowStockAlert || 5)) {
      lowStockCount++;
    }

    if (p.salesCount >= 20) {
      fastMovingCount++;
    } else if (p.salesCount < 5 && p.viewsCount > 100) {
      slowMovingCount++;
    }
  });

  return {
    totalProducts: products.length,
    totalUnitsInStock: totalUnits,
    totalStockValueUSD: totalValue,
    lowStockItemsCount: lowStockCount,
    outOfStockItemsCount: outOfStockCount,
    fastMovingCount,
    slowMovingCount,
  };
}
