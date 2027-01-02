import { prisma } from '@/lib/prisma';
import { getCachedNotifications, setCachedNotifications } from '@/lib/server-cache';
import { parseOrderItemsSafe } from '@/lib/network-lite';

export async function fetchStoreNotificationsData(storeId: string) {
  const cached = getCachedNotifications(storeId);
  if (cached) {
    return cached;
  }

  // Execute all notification queries in parallel via Promise.all to cut database latency
  const [
    abandonedCarts,
    lowStockProducts,
    store,
    recentNewOrders,
    newOrdersCount,
    newReturnsCount,
    systemBroadcasts,
  ] = await Promise.all([
    prisma.abandonedCart.findMany({
      where: {
        storeId,
        recovered: false,
      },
      select: {
        total: true,
      },
    }),

    prisma.product.findMany({
      where: {
        storeId,
        stock: {
          lte: 50,
        },
      },
      orderBy: {
        stock: 'asc',
      },
      select: {
        id: true,
        name: true,
        stock: true,
        lowStockAlert: true,
      },
      take: 30,
    }),

    prisma.store.findUnique({
      where: { id: storeId },
      select: { createdAt: true, planStatus: true, planTier: true, planStartDate: true, planEndDate: true },
    }),

    prisma.order.findMany({
      where: {
        storeId,
        status: 'new',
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
      },
    }),

    prisma.order.count({
      where: {
        storeId,
        status: 'new',
      },
    }),

    prisma.orderReturn.count({
      where: {
        storeId,
        status: 'pending_approval',
      },
    }),

    prisma.systemBroadcast.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    }),
  ]);

  const filteredLowStock = lowStockProducts
    .filter((p) => {
      const threshold = p.lowStockAlert && p.lowStockAlert > 0 ? p.lowStockAlert : 5;
      return p.stock <= threshold;
    })
    .slice(0, 12);

  const sanitizedRecentOrders = recentNewOrders.map((ord) => ({
    ...ord,
    items: parseOrderItemsSafe(ord.items),
  }));

  const abandonedCount = abandonedCarts.length;
  let abandonedTotal = 0;
  for (let i = 0; i < abandonedCarts.length; i++) {
    abandonedTotal += abandonedCarts[i].total;
  }

  const responseData = {
    abandoned: {
      count: abandonedCount,
      total: abandonedTotal,
    },
    lowStock: filteredLowStock,
    storeDetails: store,
    newOrdersCount,
    recentNewOrders: sanitizedRecentOrders,
    newReturnsCount,
    systemBroadcasts: systemBroadcasts || [],
  };

  setCachedNotifications(storeId, responseData, 15_000);
  return responseData;
}
