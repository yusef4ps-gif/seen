import { prisma } from '@/lib/prisma';
import { CurrencyCode } from '@/lib/types';
import { EmailTemplates } from '@/lib/notification-engine';
import { dispatchEmailJob } from '@/lib/async-queue';
import { measureOperation } from '@/lib/observability';
import { convertCurrency } from '@/lib/currency-engine';
import { extractDigitalMetaFromTags } from '@/lib/digital-assets';
import { getCustomerProductOwnershipMap } from '@/lib/customer-portal-utils';
import {
  invalidateCachedProducts,
  invalidateCachedCoupons,
  invalidateCachedNotifications,
  invalidateCachedOrders,
} from '@/lib/server-cache';
import { distributedCacheDelete, purgeNetlifyCacheTags } from '@/lib/distributed-cache';

export function normalizeIdempotencyKey(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 128);
  return trimmed.length > 0 ? trimmed : null;
}

export function isPrismaUniqueConflict(
  error: unknown,
  fieldName?: string
): boolean {
  const err = error as { code?: string; meta?: { target?: unknown } } | null;
  if (!err || err.code !== 'P2002') return false;
  if (!fieldName) return true;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.some((t) => String(t).includes(fieldName));
  if (typeof target === 'string') return target.includes(fieldName);
  return false;
}

export function extractMaxNumericOrderNumber(
  orderNumbers: Array<{ orderNumber: string }>
): number {
  let maxNum = 1000;
  for (const row of orderNumbers) {
    const match = String(row.orderNumber || '').match(/(\d+)/);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return maxNum;
}

export interface CreateOrderInput {
  id?: string;
  idempotencyKey?: string;
  storeId: string;
  customerId?: string | null;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  city?: string;
  address?: string;
  deliveryType?: string;
  items: any[] | string;
  currency?: string;
  paymentMethod?: string;
  paymentProofUrl?: string;
  paymentProofStatus?: string;
  notes?: string;
  couponCode?: string;
  skipDigitalOwnershipDedupe?: boolean;
}

export interface CreateOrderResult {
  success: boolean;
  order?: any;
  alreadyOwned?: boolean;
  idempotentReplay?: boolean;
  error?: string;
  statusCode?: number;
}

class OrderValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function createAuthoritativeOrder(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  return measureOperation(
    'order:create_authoritative',
    () => createAuthoritativeOrderInner(input),
    {
      slowThresholdMs: 2500,
      metadata: { storeId: input?.storeId || '' },
    }
  );
}

async function createAuthoritativeOrderInner(
  input: CreateOrderInput
): Promise<CreateOrderResult> {
  try {
    if (!input?.storeId) {
      return { success: false, error: 'معرّف المتجر مطلوب.', statusCode: 400 };
    }

    const store = await prisma.store.findFirst({
      where: {
        OR: [{ id: input.storeId }, { slug: input.storeId }],
      },
    });
    if (!store) {
      return { success: false, error: 'المتجر غير موجود.', statusCode: 404 };
    }
    if (store.planStatus === 'suspended') {
      return {
        success: false,
        error: 'المتجر موقوف مؤقتاً ولا يمكن استقبال طلبات جديدة حالياً.',
        statusCode: 403,
      };
    }

    const effectiveStoreId = store.id;
    const idempotencyKey = normalizeIdempotencyKey(input.idempotencyKey);

    // Fast pre-check for idempotent replay before touching inventory or transactions
    if (idempotencyKey) {
      const existingByKey = await prisma.order.findUnique({
        where: {
          storeId_idempotencyKey: { storeId: effectiveStoreId, idempotencyKey },
        },
      });
      if (existingByKey) {
        return {
          success: true,
          idempotentReplay: true,
          order: {
            ...existingByKey,
            items: parseJsonSafe(existingByKey.items, []),
          },
        };
      }
    }

    const rawItems: any[] =
      typeof input.items === 'string'
        ? parseJsonSafe<any[]>(input.items, [])
        : Array.isArray(input.items)
          ? input.items
          : [];

    if (rawItems.length === 0) {
      return { success: false, error: 'السلة فارغة.', statusCode: 400 };
    }

    const orderCurrency = (input.currency || store.baseCurrency || 'SAR') as CurrencyCode;
    const customRates = parseJsonSafe<Record<string, any>>(store.customRates, {});
    const themeCfg = parseJsonSafe<Record<string, any>>(store.themeConfig, {});
    const isServiceStore =
      themeCfg?.storeType === 'SERVICE' ||
      themeCfg?.storeType === 'DIGITAL' ||
      themeCfg?.presetId === 'service-expert';

    const prodIds = rawItems.map((i) => i?.productId).filter(Boolean);
    const dbProducts = await prisma.product.findMany({
      where: { id: { in: prodIds }, storeId: effectiveStoreId },
      include: { variants: true },
    });

    if (prodIds.length > 0 && dbProducts.length === 0) {
      return {
        success: false,
        error: 'لم يتم العثور على منتجات صالحة ضمن كتالوج المتجر.',
        statusCode: 400,
      };
    }

    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    let authoritativeSubtotalBase = 0;
    const sanitizedItems = rawItems.map((item) => {
      const qty = Math.max(1, Math.round(Number(item?.quantity) || 1));
      const dbProd = item?.productId ? productMap.get(item.productId) : undefined;
      if (dbProd) {
        if (dbProd.isAvailable === false) {
          throw new OrderValidationError(
            `المنتج "${dbProd.name}" غير متاح للطلب حالياً.`,
            400
          );
        }
        const variant = item.variantId
          ? dbProd.variants.find((v) => v.id === item.variantId)
          : undefined;
        const unitBase = variant?.priceOverride ?? dbProd.price;
        const digitalMeta = extractDigitalMetaFromTags(dbProd.tags);
        authoritativeSubtotalBase += unitBase * qty;
        return {
          ...item,
          productName: dbProd.name,
          price: unitBase,
          quantity: qty,
          total: unitBase * qty,
          digitalFileUrl: digitalMeta.digitalFileUrl || item?.digitalFileUrl || '',
          digitalFileName: digitalMeta.digitalFileName || item?.digitalFileName || '',
          digitalFileAccess: digitalMeta.digitalFileUrl
            ? digitalMeta.digitalFileAccess
            : item?.digitalFileAccess || 'instant',
        };
      }
      const fallbackPrice = Math.max(0, Number(item?.price) || 0);
      authoritativeSubtotalBase += fallbackPrice * qty;
      return {
        ...item,
        price: fallbackPrice,
        quantity: qty,
        total: fallbackPrice * qty,
      };
    });

    const baseProdCurrency = (dbProducts[0]?.baseCurrency ||
      store.baseCurrency ||
      'SAR') as CurrencyCode;
    const authoritativeSubtotal = convertCurrency(
      authoritativeSubtotalBase,
      baseProdCurrency,
      orderCurrency,
      customRates
    );

    let authoritativeShipping = 0;
    const isDeliveryFeeEnabled =
      themeCfg?.showDeliveryFee !== undefined ? Boolean(themeCfg.showDeliveryFee) : true;
    if (!isServiceStore && isDeliveryFeeEnabled && input.deliveryType !== 'pickup') {
      const shippingList = parseJsonSafe<any[]>(store.shippingMethods, []);
      const activeDelivery = shippingList.find((m: any) => m.isActive && !m.isPickup);
      if (activeDelivery && Number(activeDelivery.cost) > 0) {
        const shipCurrency = (activeDelivery.currency || store.baseCurrency || 'YER_ADEN') as CurrencyCode;
        authoritativeShipping = convertCurrency(
          Number(activeDelivery.cost) || 0,
          shipCurrency,
          orderCurrency,
          customRates
        );
      }
    }

    let authoritativeDiscount = 0;
    let validCoupon: { id: string; maxUses: number } | null = null;
    if (input.couponCode && typeof input.couponCode === 'string') {
      const coupon = await prisma.coupon.findUnique({
        where: {
          storeId_code: {
            storeId: effectiveStoreId,
            code: input.couponCode.trim().toUpperCase(),
          },
        },
      });
      if (
        coupon &&
        coupon.isActive &&
        (coupon.maxUses === 0 || coupon.usageCount < coupon.maxUses) &&
        (!coupon.expiry || new Date() <= coupon.expiry)
      ) {
        validCoupon = { id: coupon.id, maxUses: coupon.maxUses };
        if (coupon.type === 'shipping') {
          authoritativeShipping = 0;
        } else if (coupon.type === 'percentage') {
          authoritativeDiscount =
            Math.round(authoritativeSubtotal * (coupon.discount / 100) * 100) / 100;
        } else if (coupon.type === 'fixed') {
          authoritativeDiscount = convertCurrency(
            coupon.discount,
            (store.baseCurrency || 'SAR') as CurrencyCode,
            orderCurrency,
            customRates
          );
        }
      }
    }

    const authoritativeTotal = Math.max(
      0,
      Math.round((authoritativeSubtotal + authoritativeShipping - authoritativeDiscount) * 100) /
        100
    );
    const effectivePaymentMethod =
      authoritativeTotal <= 0 ? 'free' : input.paymentMethod || 'cod';
    const effectiveStatus =
      authoritativeTotal <= 0 || effectivePaymentMethod === 'cod' ? 'new' : 'pending_payment';

    let linkedCustomerId = input.customerId || null;
    const cleanPhone = input.customerPhone
      ? input.customerPhone.replace(/[^0-9]/g, '')
      : '';
    const cleanEmail = input.customerEmail
      ? String(input.customerEmail).trim().toLowerCase()
      : '';

    if (!linkedCustomerId && (cleanPhone || cleanEmail)) {
      const existingCustomer = await prisma.customer.findFirst({
        where: {
          storeId: effectiveStoreId,
          OR: [
            ...(cleanPhone ? [{ phone: cleanPhone }, { phone: input.customerPhone }] : []),
            ...(cleanEmail
              ? [{ email: { equals: cleanEmail, mode: 'insensitive' as const } }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (existingCustomer) {
        linkedCustomerId = existingCustomer.id;
      }
    }

    // Prevent duplicate free/digital claims for already-owned items
    if (
      !input.skipDigitalOwnershipDedupe &&
      linkedCustomerId &&
      sanitizedItems.length === 1 &&
      sanitizedItems[0]?.productId
    ) {
      const targetProdId = sanitizedItems[0].productId;
      const targetProd = productMap.get(targetProdId);
      const targetHasDigital = Boolean(sanitizedItems[0].digitalFileUrl);
      const targetIsTracked = Boolean(targetHasDigital || authoritativeTotal <= 0);
      if (targetIsTracked) {
        const existingOrders = await prisma.order.findMany({
          where: {
            storeId: effectiveStoreId,
            customerId: linkedCustomerId,
            status: { not: 'cancelled' },
          },
          orderBy: { createdAt: 'desc' },
          take: 40,
        });
        const enrichedProducts = dbProducts.map((p) => ({
          ...p,
          ...extractDigitalMetaFromTags(p.tags),
        }));
        const ownershipMap = getCustomerProductOwnershipMap(
          existingOrders,
          enrichedProducts,
          isServiceStore
        );
        const existingActive = ownershipMap.get(targetProdId);
        if (
          existingActive?.isActive &&
          (existingActive.digitalFileUrl || targetProd?.price === 0)
        ) {
          const matchedOrder = existingOrders.find((o) => o.id === existingActive.orderId);
          return {
            success: true,
            alreadyOwned: true,
            order: matchedOrder
              ? { ...matchedOrder, items: parseJsonSafe(matchedOrder.items, []) }
              : matchedOrder,
          };
        }
      }
    }

    // Execute atomic DB transaction with automatic retry on concurrent orderNumber collisions
    let createdOrder: any = null;
    let sequentialOrderNumber = '';

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        createdOrder = await prisma.$transaction(async (tx) => {
          // 1. Inside-TX idempotency check
          if (idempotencyKey) {
            const existingInTx = await tx.order.findUnique({
              where: {
                storeId_idempotencyKey: { storeId: effectiveStoreId, idempotencyKey },
              },
            });
            if (existingInTx) {
              return { __idempotentReplay: true, order: existingInTx };
            }
          }

          // 2. Compute unique sequential orderNumber cleanly
          const [orderCount, recentOrders] = await Promise.all([
            tx.order.count({ where: { storeId: effectiveStoreId } }),
            tx.order.findMany({
              where: { storeId: effectiveStoreId },
              orderBy: { createdAt: 'desc' },
              take: 15,
              select: { orderNumber: true },
            }),
          ]);
          const maxExistingNum = extractMaxNumericOrderNumber(recentOrders);
          const nextNumeric = Math.max(1000 + orderCount, maxExistingNum) + 1 + attempt;
          sequentialOrderNumber = `#${nextNumeric}`;

          // 3. Atomic coupon redemption check & increment
          if (validCoupon) {
            const couponRes = await tx.coupon.updateMany({
              where: {
                id: validCoupon.id,
                isActive: true,
                ...(validCoupon.maxUses > 0 ? { usageCount: { lt: validCoupon.maxUses } } : {}),
              },
              data: { usageCount: { increment: 1 } },
            });
            if (couponRes.count === 0) {
              throw new OrderValidationError(
                'عذراً، استُنفد الحد الأقصى لاستخدام كود الخصم.',
                409
              );
            }
          }

          // 4. Atomic stock & variant deduction (guards against concurrent oversell)
          for (const item of sanitizedItems) {
            if (!item?.productId) continue;
            const qty = Math.max(1, Number(item.quantity) || 1);
            const dbProd = productMap.get(item.productId);
            if (!dbProd) continue;

            const hasVariants = dbProd.variants.length > 0;
            const isUnlimitedService =
              (isServiceStore && dbProd.stock >= 9999 && dbProd.lowStockAlert === 0) ||
              (isServiceStore && dbProd.stock === 0 && dbProd.lowStockAlert === 0 && !hasVariants);

            if (!isUnlimitedService) {
              if (item.variantId) {
                const dbVariant = dbProd.variants.find((v) => v.id === item.variantId);
                if (dbVariant) {
                  if (dbVariant.stock <= 0) {
                    throw new OrderValidationError(
                      `عذراً، نفذت كمية الخيار المحدد "${dbVariant.name}" من "${dbProd.name}".`,
                      409
                    );
                  }
                  const varStockRes = await tx.productVariant.updateMany({
                    where: { id: dbVariant.id, stock: { gte: qty } },
                    data: { stock: { decrement: qty } },
                  });
                  if (varStockRes.count === 0) {
                    throw new OrderValidationError(
                      `عذراً، الخيار المحدد "${dbVariant.name}" من "${dbProd.name}" نفد للتو.`,
                      409
                    );
                  }
                }
              }

              if (!hasVariants && dbProd.stock <= 0) {
                throw new OrderValidationError(
                  `عذراً، نفذت كمية المنتج "${dbProd.name}" من المخزون.`,
                  409
                );
              }

              if (dbProd.stock > 0) {
                const prodStockRes = await tx.product.updateMany({
                  where: { id: dbProd.id, stock: { gte: qty } },
                  data: {
                    stock: { decrement: qty },
                    salesCount: { increment: qty },
                  },
                });
                if (prodStockRes.count === 0) {
                  throw new OrderValidationError(
                    `عذراً، الكمية المتوفرة من المنتج "${dbProd.name}" غير كافية لإتمام الطلب.`,
                    409
                  );
                }
              } else {
                await tx.product.updateMany({
                  where: { id: dbProd.id },
                  data: { salesCount: { increment: qty } },
                });
              }
            } else {
              await tx.product.updateMany({
                where: { id: dbProd.id },
                data: { salesCount: { increment: qty } },
              });
            }
          }

          // 5. Persist order atomically
          const newOrder = await tx.order.create({
            data: {
              ...(attempt === 0 && input.id && !idempotencyKey ? { id: input.id } : {}),
              idempotencyKey,
              orderNumber: sequentialOrderNumber,
              storeId: effectiveStoreId,
              customerId: linkedCustomerId,
              customerName: input.customerName || 'عميل المتجر',
              customerPhone: input.customerPhone || 'غير مسجل',
              city: input.city || store.city || 'عدن',
              address: input.address || '',
              deliveryType: input.deliveryType || 'delivery',
              items: JSON.stringify(sanitizedItems),
              subtotal: authoritativeSubtotal,
              shippingCost: authoritativeShipping,
              discount: authoritativeDiscount,
              total: authoritativeTotal,
              currency: orderCurrency,
              paymentMethod: effectivePaymentMethod,
              paymentProofUrl: authoritativeTotal <= 0 ? undefined : input.paymentProofUrl,
              paymentProofStatus:
                authoritativeTotal <= 0 ? undefined : input.paymentProofStatus || 'unverified',
              status: effectiveStatus,
              notes: input.notes || '',
            },
          });

          // 6. CRM stats & abandoned cart recovery atomically
          if (linkedCustomerId) {
            await tx.customer
              .update({
                where: { id: linkedCustomerId },
                data: {
                  ordersCount: { increment: 1 },
                  totalSpent: { increment: authoritativeTotal },
                  lastLoginAt: new Date(),
                },
              })
              .catch(() => null);
          }

          if (input.customerPhone) {
            await tx.abandonedCart
              .updateMany({
                where: {
                  storeId: effectiveStoreId,
                  customerPhone: input.customerPhone,
                  recovered: false,
                },
                data: { recovered: true },
              })
              .catch(() => null);
          }

          return { __idempotentReplay: false, order: newOrder };
        }, { maxWait: 10000, timeout: 20000 });

        break;
      } catch (txErr) {
        // Re-check whether a concurrent duplicate with the exact same idempotencyKey
        // already committed while this transaction was blocked on coupon/stock locks or collided on unique keys
        if (idempotencyKey) {
          const existingWinner = await prisma.order.findUnique({
            where: {
              storeId_idempotencyKey: { storeId: effectiveStoreId, idempotencyKey },
            },
          });
          if (existingWinner) {
            return {
              success: true,
              idempotentReplay: true,
              order: {
                ...existingWinner,
                items: parseJsonSafe(existingWinner.items, []),
              },
            };
          }
        }

        if (txErr instanceof OrderValidationError) {
          return {
            success: false,
            error: txErr.message,
            statusCode: txErr.statusCode,
          };
        }

        // Retry cleanly if orderNumber collided concurrently
        if (isPrismaUniqueConflict(txErr, 'orderNumber') && attempt < 3) {
          continue;
        }

        throw txErr;
      }
    }

    if (!createdOrder) {
      return {
        success: false,
        error: 'تعذر إنشاء الطلب بعد عدة محاولات، يرجى المحاولة مرة أخرى.',
        statusCode: 500,
      };
    }

    if (createdOrder.__idempotentReplay) {
      return {
        success: true,
        idempotentReplay: true,
        order: {
          ...createdOrder.order,
          items: parseJsonSafe(createdOrder.order.items, []),
        },
      };
    }

    const savedOrder = createdOrder.order;

    invalidateCachedProducts(effectiveStoreId);
    invalidateCachedCoupons(effectiveStoreId);
    invalidateCachedNotifications(effectiveStoreId);
    invalidateCachedOrders(effectiveStoreId);
    void distributedCacheDelete('products', [effectiveStoreId]);
    void purgeNetlifyCacheTags([`products-${effectiveStoreId}`, 'products-all']);

    if (store.email) {
      void dispatchEmailJob(
        {
          to: store.email,
          subject: `🛒 طلب جديد في متجرك (${savedOrder.orderNumber}) بقيمة ${authoritativeTotal} ${orderCurrency}`,
          html: EmailTemplates.MerchantNewOrder(
            store.name,
            savedOrder.orderNumber,
            input.customerName || 'عميل المتجر',
            authoritativeTotal,
            orderCurrency,
            `/merchant/${store.slug}/orders`
          ),
        },
        savedOrder.id
      );
    }

    return {
      success: true,
      order: {
        ...savedOrder,
        items: parseJsonSafe(savedOrder.items, sanitizedItems),
      },
    };
  } catch (error) {
    if (error instanceof OrderValidationError) {
      return {
        success: false,
        error: error.message,
        statusCode: error.statusCode,
      };
    }
    console.error('Error creating authoritative order:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      statusCode: 500,
    };
  }
}
