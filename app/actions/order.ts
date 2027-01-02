'use server';

import { prisma } from '@/lib/prisma';
import { CurrencyCode, OrderItem } from '@/lib/types';
import { requireStoreOwner, requireAuth } from '@/app/actions/auth';
import { getPlansAction } from '@/app/actions/store';
import { isStoreFeatureAllowed, parseStaffPermissions } from '@/lib/store-permissions';
import { dispatchEmailJob } from '@/lib/async-queue';
import { convertCurrency } from '@/lib/currency-engine';
import { extractDigitalMetaFromTags } from '@/lib/digital-assets';
import { createAuthoritativeOrder } from '@/lib/order-processor';
import { enforceServerRateLimit } from '@/lib/rate-limit';
import { invalidateCachedProducts, invalidateCachedCoupons, invalidateCachedNotifications, invalidateCachedOrders } from '@/lib/server-cache';
import { authorizeOrderAccess, isSequentialOrderNumberLookup } from '@/lib/order-auth';
import { getCurrentCustomerAction } from '@/app/actions/customer-auth';
import { toSafeClientError } from '@/lib/security-utils';

export async function createOrderAction(data: any) {
  const rl = await enforceServerRateLimit({
    scope: 'order:create',
    identifierSuffix: data?.storeId ? String(data.storeId) : undefined,
    maxRequests: 30,
    windowMs: 5 * 60 * 1000,
    errorMessage: 'تم إرسال عدد كبير من الطلبات في وقت قصير. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.',
  });
  if (!rl.allowed) {
    return { success: false, error: rl.error };
  }

  return createAuthoritativeOrder(data);
}

export async function updateOrderStatusAction(id: string, status: string) {
  try {
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return { success: false, error: 'Order not found' };

    await requireStoreOwner(order.storeId);

    // If order is transitioning to cancelled, restore stock
    if (status === 'cancelled' && order.status !== 'cancelled') {
      const items = JSON.parse(order.items);
      for (const item of items) {
        // Restore product stock and sales count
        await prisma.product.update({
          where: { id: item.productId },
          data: {
            stock: { increment: item.quantity },
            salesCount: { decrement: item.quantity }
          }
        });

        // Restore variant stock
        if (item.variantId) {
          await prisma.productVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } }
          });
        }
      }
      invalidateCachedProducts(order.storeId);

      // Decrement customer stats if cancelled
      if (order.customerId) {
        await prisma.customer.update({
          where: { id: order.customerId },
          data: {
            ordersCount: { decrement: 1 },
            totalSpent: { decrement: order.total }
          }
        }).catch(() => {});
      }
    } else if (order.status === 'cancelled' && status !== 'cancelled' && order.customerId) {
      // Re-increment customer stats if un-cancelled
      await prisma.customer.update({
        where: { id: order.customerId },
        data: {
          ordersCount: { increment: 1 },
          totalSpent: { increment: order.total }
        }
      }).catch(() => {});
    }

    const updatedOrder = await prisma.order.update({
      where: { id },
      data: { status }
    });

    invalidateCachedNotifications(order.storeId);
    invalidateCachedOrders(order.storeId);

    // Send Delivery Notification and Review Request
    if (status === 'delivered' && order.status !== 'delivered') {
      let customerEmail = null;
      if (order.customerId) {
        const customer = await prisma.customer.findUnique({ where: { id: order.customerId } });
        if (customer && customer.email) customerEmail = customer.email;
      }
      
      if (customerEmail) {
        const store = await prisma.store.findUnique({ where: { id: order.storeId } });
        if (store) {
          try {
            const storeUrl = `${process.env.NEXT_PUBLIC_BASE_URL || 'https://seens.net'}/store/${store.slug}`;
            void dispatchEmailJob(
              {
                to: customerEmail,
                subject: `تم استلام طلبك! شكراً لاختيارك متجر ${store.name}`,
                html: `
                <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #f8fafc; padding: 20px; border-radius: 10px;">
                  <h2 style="color: #0f172a; text-align: center;">تم تسليم طلبك بنجاح 🎉</h2>
                  <p style="color: #475569; font-size: 16px; line-height: 1.5; text-align: right;">
                    أهلاً بك،<br/>
                    سعداء بإبلاغك أنه تم تسليم طلبك رقم <strong>${updatedOrder.orderNumber}</strong> بنجاح. نتمنى أن تنال المنتجات إعجابك!
                  </p>
                  <div style="background-color: #ffffff; padding: 20px; border-radius: 8px; margin: 20px 0; text-align: center; border: 1px solid #e2e8f0;">
                    <h3 style="color: #0f172a; margin-top: 0;">رأيك يهمنا!</h3>
                    <p style="color: #64748b; font-size: 14px; margin-bottom: 20px;">
                      شارِكنا تجربتك وتقييمك للمنتجات لمساعدتنا على تحسين خدماتنا.
                    </p>
                    <a href="${storeUrl}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-weight: bold; font-size: 16px;">
                      أعطنا رأيك
                    </a>
                  </div>
                  <p style="color: #94a3b8; font-size: 12px; text-align: center; margin-top: 30px;">
                    شكراً لتسوقك من متجر ${store.name}
                  </p>
                </div>
              `,
              },
              updatedOrder.id
            );
          } catch (emailError) {
            console.error('Failed to queue delivery email:', emailError);
          }
        }
      }
    }

    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error('Error updating order status:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر تحديث حالة الطلب.') };
  }
}

export async function verifyPaymentProofAction(id: string, status: string) {
  try {
    const orderObj = await prisma.order.findUnique({ where: { id } });
    if (!orderObj) return { success: false, error: 'Order not found' };
    
    await requireStoreOwner(orderObj.storeId);

    const order = await prisma.order.update({
      where: { id },
      data: { 
        paymentProofStatus: status,
        status: status === 'verified' ? 'processing' : 'pending_payment'
      }
    });
    invalidateCachedNotifications(orderObj.storeId);
    invalidateCachedOrders(orderObj.storeId);
    return { success: true, order };
  } catch (error) {
    console.error('Error verifying payment:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر تأكيد إيصال الدفع.') };
  }
}

export async function getOrderPaymentProofAction(orderId: string) {
  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        storeId: true,
        paymentProofUrl: true,
        paymentProofStatus: true,
      },
    });
    if (!order) {
      return { success: false, error: 'الطلب غير موجود' };
    }
    await requireStoreOwner(order.storeId);
    return {
      success: true,
      paymentProofUrl: order.paymentProofUrl || '',
      paymentProofStatus: order.paymentProofStatus || 'unverified',
    };
  } catch (error) {
    console.error('Error loading payment proof:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر تحميل صورة الإيصال.') };
  }
}

export async function captureAbandonedCartAction(data: any) {
  try {
    const existing = await prisma.abandonedCart.findFirst({
      where: {
        storeId: data.storeId,
        customerPhone: data.customerPhone
      },
      orderBy: { abandonedAt: 'desc' }
    });

    if (existing && !existing.recovered) {
      const updated = await prisma.abandonedCart.update({
        where: { id: existing.id },
        data: {
          customerName: data.customerName,
          items: JSON.stringify(data.items),
          total: data.total,
          currency: data.currency,
          abandonedAt: new Date()
        }
      });
      return { success: true, cart: updated };
    } else {
      const cart = await prisma.abandonedCart.create({
        data: {
          storeId: data.storeId,
          customerName: data.customerName || '',
          customerPhone: data.customerPhone,
          items: JSON.stringify(data.items),
          total: data.total,
          currency: data.currency,
        }
      });
      return { success: true, cart };
    }
  } catch (error) {
    console.error('Error capturing abandoned cart:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر حفظ السلة المتروكة.') };
  }
}

export async function getStoreReturnsAction(storeId: string) {
  try {
    await requireStoreOwner(storeId);
    const returns = await prisma.orderReturn.findMany({
      where: { storeId },
      include: {
        order: true
      },
      orderBy: { createdAt: 'desc' }
    });
    return { success: true, returns };
  } catch (error) {
    console.error('Error fetching returns:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر جلب طلبات الاسترجاع.'), returns: [] };
  }
}

export async function createOrderReturnAction(data: { orderId: string; storeId: string; refundAmount: number; reason: string; items: any[] }) {
  try {
    await requireStoreOwner(data.storeId);
    
    // Create the return record
    const orderReturn = await prisma.orderReturn.create({
      data: {
        orderId: data.orderId,
        storeId: data.storeId,
        refundAmount: data.refundAmount,
        reason: data.reason,
        items: JSON.stringify(data.items),
        status: 'pending_inspection',
      }
    });

    // Update order status to partially_returned or returned based on total items
    const order = await prisma.order.findUnique({ where: { id: data.orderId } });
    if (order) {
      const orderItems = JSON.parse(order.items);
      const isFullReturn = data.items.length === orderItems.length; // Simplified check, could also check quantities
      
      await prisma.order.update({
        where: { id: data.orderId },
        data: { status: isFullReturn ? 'returned' : 'partially_returned' }
      });
    }
    invalidateCachedNotifications(data.storeId);
    invalidateCachedOrders(data.storeId);

    return { success: true, orderReturn };
  } catch (error) {
    console.error('Error creating order return:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر إنشاء طلب الاسترجاع.') };
  }
}

export async function updateOrderReturnStatusAction(returnId: string, storeId: string, status: string) {
  try {
    await requireStoreOwner(storeId);
    
    const orderReturn = await prisma.orderReturn.findUnique({ where: { id: returnId } });
    if (!orderReturn) return { success: false, error: 'Return not found' };

    // If restocked, update product inventory
    if (status === 'restocked' && orderReturn.status !== 'restocked') {
      const items = JSON.parse(orderReturn.items);
      for (const item of items) {
        // Restore product stock (but don't decrement sales count as it's a return, not a cancellation before shipping, wait actually returns usually decrement net sales but let's keep it simple and just restock)
        await prisma.product.update({
          where: { id: item.productId },
          data: {
            stock: { increment: item.quantity },
          }
        });

        // Restore variant stock
        if (item.variantId) {
          await prisma.productVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } }
          });
        }
      }
    }

    const updatedReturn = await prisma.orderReturn.update({
      where: { id: returnId },
      data: { status }
    });

    return { success: true, orderReturn: updatedReturn };
  } catch (error) {
    console.error('Error updating order return status:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر تحديث حالة الاسترجاع.') };
  }
}

export async function customerConfirmDeliveryAction(orderId: string) {
  try {
    const order = await prisma.order.findUnique({ where: { id: orderId } });

    if (!order) {
      return { success: false, error: 'الطلب غير موجود' };
    }

    const access = await authorizeOrderAccess(order);
    if (!access.authorized) {
      return { success: false, error: 'غير مصرح لك بتعديل حالة هذا الطلب' };
    }

    if (order.status !== 'shipped') {
      return { success: false, error: 'لا يمكن تأكيد الاستلام إلا للطلبات المشحونة' };
    }

    const updatedOrder = await prisma.order.update({
      where: { id: orderId },
      data: { status: 'delivered' }
    });

    invalidateCachedNotifications(order.storeId);
    invalidateCachedOrders(order.storeId);

    return { success: true, order: updatedOrder };
  } catch (error) {
    console.error('Error confirming delivery:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر تأكيد استلام الطلب.') };
  }
}

export async function getOrderByIdAction(orderId: string, expectedStoreId?: string) {
  try {
    if (!orderId || typeof orderId !== 'string') return null;
    const trimmed = orderId.trim();
    const sequentialLookup = isSequentialOrderNumberLookup(trimmed);

    const order = await prisma.order.findFirst({
      where: {
        ...(expectedStoreId ? { storeId: expectedStoreId } : {}),
        ...(sequentialLookup
          ? { orderNumber: trimmed }
          : {
              OR: [{ id: trimmed }, { orderNumber: trimmed }],
            }),
      },
    });

    if (!order) return null;

    const access = await authorizeOrderAccess(order);
    if (!access.authorized) {
      return null;
    }

    // Sequential #orderNumber lookup is restricted strictly to store owners / super admins
    if (sequentialLookup && access.actor !== 'owner') {
      return null;
    }

    return {
      ...order,
      items: typeof order.items === 'string' ? JSON.parse(order.items) : order.items
    };
  } catch (error) {
    console.error('Error fetching order:', error);
    return null;
  }
}

export async function getCustomerOrdersAction(storeId: string, identifier: string, type: 'phone' | 'email' | 'id' = 'phone', secondaryIdentifier?: string) {
  try {
    let authorized = false;
    try {
      await requireStoreOwner(storeId);
      authorized = true;
    } catch {}

    let verifiedCustomerPhone: string | undefined;
    if (!authorized) {
      const customerSession = await getCurrentCustomerAction();
      if (
        customerSession &&
        customerSession.storeId === storeId &&
        type === 'id' &&
        customerSession.customerId === identifier
      ) {
        authorized = true;
        verifiedCustomerPhone = customerSession.phone || undefined;
      }
    }

    if (!authorized) {
      return [];
    }

    const whereClause: any = { storeId };

    if (type === 'id') {
      const fallbackPhone = verifiedCustomerPhone || secondaryIdentifier;
      whereClause.OR = [
        { customerId: identifier },
        ...(fallbackPhone ? [{ customerPhone: fallbackPhone }] : [])
      ];
    } else {
      whereClause.customerPhone = identifier;
    }

    const orders = await prisma.order.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' }
    });

    // Enrich any order items missing digitalFileUrl using the store's live catalog
    // so older free/digital orders automatically display newly attached files.
    const parsedLists = orders.map((o) => {
      try {
        return typeof o.items === 'string' ? JSON.parse(o.items) : (o.items || []);
      } catch {
        return [];
      }
    });
    const missingProdIds = Array.from(
      new Set(
        parsedLists
          .flat()
          .filter((it: any) => it?.productId && !it?.digitalFileUrl)
          .map((it: any) => String(it.productId))
      )
    );

    if (missingProdIds.length === 0) {
      return orders;
    }

    const liveProducts = await prisma.product.findMany({
      where: { storeId, id: { in: missingProdIds } },
      select: { id: true, tags: true },
    });
    const metaByProdId = new Map(
      liveProducts.map((p) => [p.id, extractDigitalMetaFromTags(p.tags)])
    );

    return orders.map((o, idx) => {
      const items = parsedLists[idx];
      let changed = false;
      const enriched = items.map((it: any) => {
        if (!it?.digitalFileUrl && it?.productId) {
          const meta = metaByProdId.get(it.productId);
          if (meta?.digitalFileUrl) {
            changed = true;
            return {
              ...it,
              digitalFileUrl: meta.digitalFileUrl,
              digitalFileName: meta.digitalFileName || it.digitalFileName || '',
              digitalFileAccess: meta.digitalFileAccess || it.digitalFileAccess || 'instant',
            };
          }
        }
        return it;
      });
      if (!changed) return o;
      return {
        ...o,
        items: typeof o.items === 'string' ? JSON.stringify(enriched) : enriched,
      };
    });
  } catch (error) {
    console.error('Error fetching customer orders:', error);
    return [];
  }
}
async function ensureAbandonedCartFeatureAndAccess(
  storeId: string,
  actionKind: 'read' | 'delete'
) {
  const { userId, role } = await requireAuth();
  if (actionKind === 'delete') {
    await requireStoreOwner(storeId, 'delete_abandoned_carts');
  } else {
    await requireStoreOwner(storeId);
    if (role === 'STORE_STAFF') {
      const staffUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { staffPermissions: true },
      });
      const perms = parseStaffPermissions(staffUser?.staffPermissions);
      if (!perms.includes('manage_marketing') && !perms.includes('delete_abandoned_carts')) {
        throw new Error('Forbidden: غير مصرح لك بالوصول إلى السلات المتروكة.');
      }
    }
  }

  if (role !== 'SUPER_ADMIN') {
    const [store, plans] = await Promise.all([
      prisma.store.findUnique({ where: { id: storeId } }),
      getPlansAction(),
    ]);
    if (!store || !isStoreFeatureAllowed(store as any, plans, 'abandoned_carts')) {
      throw new Error('Forbidden: ميزة استعادة السلات المتروكة غير مفعلة لهذا المتجر من إدارة سِين.');
    }
  }
}

export async function getAbandonedCartsAction(storeId: string) {
  try {
    await ensureAbandonedCartFeatureAndAccess(storeId, 'read');
    const carts = await prisma.abandonedCart.findMany({
      where: { storeId },
      orderBy: { abandonedAt: 'desc' }
    });
    return carts.map(cart => ({
      ...cart,
      items: typeof cart.items === 'string' ? JSON.parse(cart.items) : cart.items
    }));
  } catch (error) {
    console.error('Error fetching abandoned carts:', error);
    return [];
  }
}
export async function markAbandonedCartRecoveredAction(cartId: string) {
  try {
    const existing = await prisma.abandonedCart.findUnique({ where: { id: cartId }, select: { storeId: true } });
    if (!existing) return { success: false, error: 'Cart not found' };
    await ensureAbandonedCartFeatureAndAccess(existing.storeId, 'read');
    const updated = await prisma.abandonedCart.update({
      where: { id: cartId },
      data: { recoverySentAt: new Date(), recovered: true }
    });
    return { success: true, cart: updated };
  } catch (error) {
    console.error('Error marking cart recovered:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر تحديث حالة السلة.') };
  }
}

export async function deleteAbandonedCartAction(cartId: string) {
  try {
    const existing = await prisma.abandonedCart.findUnique({
      where: { id: cartId },
      select: { id: true, storeId: true },
    });
    if (!existing) return { success: false, error: 'السلة غير موجودة' };

    await ensureAbandonedCartFeatureAndAccess(existing.storeId, 'delete');

    await prisma.abandonedCart.delete({ where: { id: existing.id } });
    return { success: true };
  } catch (error) {
    console.error('Error deleting abandoned cart:', error);
    return {
      success: false,
      error: toSafeClientError(error, 'تعذر حذف السلة — تأكد من امتلاكك صلاحية حذف السلات المتروكة.'),
    };
  }
}


export async function requestOrderReturnAction(data: { orderId: string; reason: string; items: any[]; attachments?: string[] }) {
  try {
    const order = await prisma.order.findUnique({ where: { id: data.orderId } });
    if (!order) return { success: false, error: 'الطلب غير موجود' };

    const access = await authorizeOrderAccess(order);
    if (!access.authorized) {
      return { success: false, error: 'غير مصرح لك بتقديم طلب استرجاع لهذا الطلب' };
    }

    if (order.status !== 'delivered') {
      return { success: false, error: 'لا يمكن إرجاع هذا الطلب لأن حالته ليست مكتملة' };
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      return { success: false, error: 'يرجى تحديد منتج واحد على الأقل للاسترجاع' };
    }

    const safeAttachments = Array.isArray(data.attachments)
      ? data.attachments
          .filter(
            (att): att is string =>
              typeof att === 'string' &&
              att.length <= 2_500_000 &&
              (att.startsWith('data:image/') || att.startsWith('/api/digital/') || att.startsWith('https://'))
          )
          .slice(0, 5)
      : [];

    let refundAmount = 0;
    const orderItems = typeof order.items === 'string' ? JSON.parse(order.items) : (order.items || []);
    
    data.items.forEach(retItem => {
      const targetId = retItem.productId || retItem.item?.productId || retItem.item?.id || retItem.id;
      const origItem = orderItems.find((i: any) =>
        (targetId && (i.productId === targetId || i.id === targetId)) ||
        (retItem.productName && i.productName === retItem.productName)
      );
      if (origItem) {
        const retQty = Math.min(Math.max(1, Number(origItem.quantity) || 1), Math.max(1, Number(retItem.quantity) || 1));
        refundAmount += (Number(origItem.price) || 0) * retQty;
      }
    });

    const orderReturn = await prisma.orderReturn.create({
      data: {
        orderId: data.orderId,
        storeId: order.storeId,
        refundAmount: refundAmount,
        reason: String(data.reason || '').slice(0, 1000),
        items: JSON.stringify(data.items),
        attachments: safeAttachments.length > 0 ? JSON.stringify(safeAttachments) : null,
        status: 'pending_approval',
      }
    });

    const isFullReturn = data.items.length === orderItems.length && data.items.every((it: any, idx: number) => it.quantity === (orderItems[idx]?.quantity || 1));
    
    await prisma.order.update({
      where: { id: data.orderId },
      data: { status: isFullReturn ? 'returned' : 'partially_returned' }
    });

    invalidateCachedNotifications(order.storeId);
    invalidateCachedOrders(order.storeId);

    return { success: true, orderReturn };
  } catch (error) {
    console.error('Error requesting order return:', error);
    return { success: false, error: toSafeClientError(error, 'تعذر إرسال طلب الاسترجاع، حاول مرة أخرى.') };
  }
}
