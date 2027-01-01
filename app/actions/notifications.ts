'use server';

import { prisma } from '@/lib/prisma';
import { requireStoreOwner } from '@/app/actions/auth';
import { getCachedNotifications, setCachedNotifications } from '@/lib/server-cache';

export async function getStoreNotificationsAction(storeId: string) {
  try {
    await requireStoreOwner(storeId);

    const cached = getCachedNotifications(storeId);
    if (cached) {
      return { success: true, data: cached };
    }

    // Execute all notification queries in parallel via Promise.all to cut database latency
    const [
      abandonedCarts,
      lowStockProducts,
      store,
      recentNewOrders,
      newOrdersCount,
      newReturnsCount,
      systemBroadcasts
    ] = await Promise.all([
      // 1. Abandoned carts total & count (select only total to minimize payload)
      prisma.abandonedCart.findMany({
        where: {
          storeId,
          recovered: false
        },
        select: {
          total: true
        }
      }),

      // 2. Low Stock & Out-of-Stock Products (respecting custom lowStockAlert thresholds)
      prisma.product.findMany({
        where: {
          storeId,
          stock: {
            lte: 50
          }
        },
        orderBy: {
          stock: 'asc'
        },
        select: {
          id: true,
          name: true,
          stock: true,
          lowStockAlert: true
        },
        take: 30
      }),

      // 3. Store Details for Trial Calculation
      prisma.store.findUnique({
        where: { id: storeId },
        select: { createdAt: true, planStatus: true, planTier: true, planStartDate: true, planEndDate: true }
      }),

      // 4. Recent New Orders
      prisma.order.findMany({
        where: {
          storeId,
          status: 'new'
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          customerPhone: true,
          total: true,
          currency: true,
          createdAt: true,
          items: true,
        }
      }),

      // 5. Total New Orders Count
      prisma.order.count({
        where: {
          storeId,
          status: 'new'
        }
      }),

      // 6. New Returns Count
      prisma.orderReturn.count({
        where: {
          storeId,
          status: 'pending_approval'
        }
      }),

      // 7. Active System Broadcasts & Platform Updates from Admin
      prisma.systemBroadcast.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 10
      })
    ]);

    const filteredLowStock = lowStockProducts
      .filter((p) => {
        const threshold = p.lowStockAlert && p.lowStockAlert > 0 ? p.lowStockAlert : 5;
        return p.stock <= threshold;
      })
      .slice(0, 12);

    const abandonedCount = abandonedCarts.length;
    let abandonedTotal = 0;
    for (let i = 0; i < abandonedCarts.length; i++) {
      abandonedTotal += abandonedCarts[i].total;
    }

    const responseData = {
      abandoned: {
        count: abandonedCount,
        total: abandonedTotal
      },
      lowStock: filteredLowStock,
      storeDetails: store,
      newOrdersCount,
      recentNewOrders,
      newReturnsCount,
      systemBroadcasts: systemBroadcasts || []
    };

    setCachedNotifications(storeId, responseData, 15_000);

    return {
      success: true,
      data: responseData
    };
  } catch (error) {
    console.error('Error fetching notifications:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
