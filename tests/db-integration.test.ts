import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { prisma } from '../lib/prisma';
import { isStoreFeatureAllowed, canUserDeleteAbandonedCarts, parseStaffPermissions } from '../lib/store-permissions';
import { buildLowStockNotificationInfo } from '../lib/notification-helpers';
import { sanitizeCustomerForList, sanitizeOrderForList } from '../lib/network-lite';
import { createAuthoritativeOrder } from '../lib/order-processor';
import { buildRateLimitKey, consumeRateLimit } from '../lib/rate-limit';

test.after(async () => {
  await prisma.$disconnect();
});

const TEST_PREFIX = `__audit_test_${Date.now()}`;

test('DB integration: full store -> product -> variant -> coupon -> order -> return lifecycle with cleanup', async () => {
  let storeId: string | null = null;
  let ownerId: string | null = null;

  try {
    // 1. Create synthetic test owner & store
    const owner = await prisma.user.create({
      data: {
        name: 'Audit Test Owner',
        email: `${TEST_PREFIX}@example.test`,
        phone: '779999999',
        password: '$2b$10$syntheticHashValueForIntegrationTestingOnly123456',
        role: 'STORE_OWNER',
        status: 'active',
      },
    });
    ownerId = owner.id;

    const store = await prisma.store.create({
      data: {
        slug: `${TEST_PREFIX}-store`,
        name: 'Audit Test Store',
        phone: '779999999',
        baseCurrency: 'SAR',
        ownerId: owner.id,
        planTier: 'pro',
        planStatus: 'active',
      },
    });
    storeId = store.id;

    // 2. Create product & variant
    const product = await prisma.product.create({
      data: {
        storeId: store.id,
        name: 'Audit Product',
        description: 'Synthetic product for integration verification',
        category: 'اختبار',
        price: 120,
        baseCurrency: 'SAR',
        stock: 10,
        variants: {
          create: [{ name: 'Large', stock: 5, priceOverride: 150 }],
        },
      },
      include: { variants: true },
    });
    assert.equal(product.variants.length, 1);

    // 3. Create coupon & order
    const coupon = await prisma.coupon.create({
      data: {
        storeId: store.id,
        code: `${TEST_PREFIX}_CODE`.toUpperCase(),
        discount: 10,
        type: 'percentage',
        maxUses: 5,
      },
    });
    assert.equal(coupon.discount, 10);

    const order = await prisma.order.create({
      data: {
        orderNumber: '#9001',
        storeId: store.id,
        customerName: 'Synthetic Customer',
        customerPhone: '778888888',
        city: 'عدن',
        items: JSON.stringify([
          {
            productId: product.id,
            productName: product.name,
            variantId: product.variants[0].id,
            price: 150,
            quantity: 2,
            total: 300,
          },
        ]),
        subtotal: 300,
        shippingCost: 0,
        discount: 30,
        total: 270,
        currency: 'SAR',
        paymentMethod: 'cod',
        status: 'delivered',
      },
    });

    // 4. Create return linked cleanly via foreign keys
    const ret = await prisma.orderReturn.create({
      data: {
        orderId: order.id,
        storeId: store.id,
        refundAmount: 150,
        reason: 'Integration check',
        items: JSON.stringify([{ productId: product.id, quantity: 1 }]),
        status: 'pending_approval',
      },
    });
    assert.equal(ret.refundAmount, 150);

    // 5. Query back via relational include and verify consistency
    const loadedStore = await prisma.store.findUnique({
      where: { id: store.id },
      include: { products: true, orders: true, coupons: true, returns: true },
    });
    assert.ok(loadedStore);
    assert.equal(loadedStore.products.length, 1);
    assert.equal(loadedStore.orders.length, 1);
    assert.equal(loadedStore.coupons.length, 1);
    assert.equal(loadedStore.returns.length, 1);

    // 6. Verify store optional settings permissions default to hidden and persist overrides cleanly
    assert.equal(isStoreFeatureAllowed(loadedStore as any, [], 'marketing_pixels'), false);
    assert.equal(isStoreFeatureAllowed(loadedStore as any, [], 'legal_pages'), false);

    const updatedWithPerms = await prisma.store.update({
      where: { id: store.id },
      data: {
        themeConfig: JSON.stringify({
          permissions: { marketingPixels: true, legalPages: false },
          legalPages: { privacy: 'سياسة خاصة مخفية عن التاجر حتى الإتاحة' },
        }),
      },
    });
    assert.equal(isStoreFeatureAllowed(updatedWithPerms as any, [], 'marketing_pixels'), true);
    assert.equal(isStoreFeatureAllowed(updatedWithPerms as any, [], 'legal_pages'), false);
  } finally {
    if (storeId) {
      await prisma.store.delete({ where: { id: storeId } }).catch(() => {});
    }
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => {});
    }
  }
});

test('DB integration: concurrent idempotency prevents duplicate orders, prevents oversell, and enforces Postgres rate limits', async () => {
  const uniquePrefix = `__atomic_rl_test_${Date.now()}`;
  let storeId: string | null = null;
  let ownerId: string | null = null;
  const rlScope = `${uniquePrefix}_scope`;
  const rlId = 'client_127';

  try {
    const owner = await prisma.user.create({
      data: {
        name: 'Concurrency Owner',
        email: `${uniquePrefix}@example.test`,
        phone: '779990001',
        password: '$2b$10$syntheticHashValueForIntegrationTestingOnly123456',
        role: 'STORE_OWNER',
        status: 'active',
      },
    });
    ownerId = owner.id;

    const store = await prisma.store.create({
      data: {
        slug: `${uniquePrefix}-store`,
        name: 'Concurrency Store',
        phone: '779990001',
        email: '',
        baseCurrency: 'SAR',
        ownerId: owner.id,
        planTier: 'pro',
        planStatus: 'active',
      },
    });
    storeId = store.id;

    const limitedProduct = await prisma.product.create({
      data: {
        storeId: store.id,
        name: 'Limited Item',
        category: 'اختبار',
        price: 50,
        baseCurrency: 'SAR',
        stock: 3,
      },
    });

    const singleCoupon = await prisma.coupon.create({
      data: {
        storeId: store.id,
        code: `${uniquePrefix}_ONCE`.toUpperCase(),
        discount: 10,
        type: 'fixed',
        maxUses: 1,
      },
    });

    // 1. Concurrent identical idempotencyKey -> creates ONLY 1 order, decrements stock once (3 -> 1), increments coupon once
    const sharedKey = `idk_${uniquePrefix}_same`;
    const [r1, r2] = await Promise.all([
      createAuthoritativeOrder({
        storeId: store.id,
        idempotencyKey: sharedKey,
        customerName: 'Idempotent Shopper',
        customerPhone: '771112223',
        deliveryType: 'pickup',
        items: [{ productId: limitedProduct.id, quantity: 2 }],
        couponCode: singleCoupon.code,
        skipDigitalOwnershipDedupe: true,
      }),
      createAuthoritativeOrder({
        storeId: store.id,
        idempotencyKey: sharedKey,
        customerName: 'Idempotent Shopper',
        customerPhone: '771112223',
        deliveryType: 'pickup',
        items: [{ productId: limitedProduct.id, quantity: 2 }],
        couponCode: singleCoupon.code,
        skipDigitalOwnershipDedupe: true,
      }),
    ]);

    assert.equal(r1.success, true);
    assert.equal(r2.success, true);
    assert.equal(r1.order.id, r2.order.id);
    assert.ok(r1.idempotentReplay || r2.idempotentReplay);
    assert.equal(r1.order.total, 90); // (2 * 50) - 10

    const ordersAfterReplay = await prisma.order.count({ where: { storeId: store.id } });
    assert.equal(ordersAfterReplay, 1);

    const productAfterReplay = await prisma.product.findUnique({ where: { id: limitedProduct.id } });
    assert.equal(productAfterReplay?.stock, 1);

    const couponAfterReplay = await prisma.coupon.findUnique({ where: { id: singleCoupon.id } });
    assert.equal(couponAfterReplay?.usageCount, 1);

    // 2. Concurrent oversell guard on last remaining unit (stock = 1, two buyers buy qty = 1 concurrently)
    const [race1, race2] = await Promise.all([
      createAuthoritativeOrder({
        storeId: store.id,
        idempotencyKey: `idk_${uniquePrefix}_raceA`,
        customerName: 'Buyer A',
        customerPhone: '770000001',
        deliveryType: 'pickup',
        items: [{ productId: limitedProduct.id, quantity: 1 }],
        skipDigitalOwnershipDedupe: true,
      }),
      createAuthoritativeOrder({
        storeId: store.id,
        idempotencyKey: `idk_${uniquePrefix}_raceB`,
        customerName: 'Buyer B',
        customerPhone: '770000002',
        deliveryType: 'pickup',
        items: [{ productId: limitedProduct.id, quantity: 1 }],
        skipDigitalOwnershipDedupe: true,
      }),
    ]);

    const raceSuccesses = [race1, race2].filter((r) => r.success);
    const raceFailures = [race1, race2].filter((r) => !r.success);
    assert.equal(raceSuccesses.length, 1);
    assert.equal(raceFailures.length, 1);

    const finalProduct = await prisma.product.findUnique({ where: { id: limitedProduct.id } });
    assert.equal(finalProduct?.stock, 0);

    // 2b. Delivery fee visibility permission (`showDeliveryFee: false` -> free 0, `true` -> converted ~5.89 SAR)
    await prisma.store.update({
      where: { id: store.id },
      data: {
        shippingMethods: JSON.stringify([
          { id: 'ship-1', name: 'توصيل محلي', cost: 3000, currency: 'YER_ADEN', isActive: true },
        ]),
        themeConfig: JSON.stringify({ storeType: 'PHYSICAL', showDeliveryFee: false }),
      },
    });
    await prisma.product.update({ where: { id: limitedProduct.id }, data: { stock: 3 } });

    const freeDeliveryRes = await createAuthoritativeOrder({
      storeId: store.id,
      idempotencyKey: `idk_${uniquePrefix}_ship_hidden`,
      customerName: 'Hidden Fee Shopper',
      customerPhone: '770000004',
      deliveryType: 'delivery',
      currency: 'SAR',
      items: [{ productId: limitedProduct.id, quantity: 1 }],
      skipDigitalOwnershipDedupe: true,
    });
    assert.equal(freeDeliveryRes.success, true);
    assert.equal(freeDeliveryRes.order.shippingCost, 0);
    assert.equal(freeDeliveryRes.order.total, 50);

    await prisma.store.update({
      where: { id: store.id },
      data: {
        themeConfig: JSON.stringify({ storeType: 'PHYSICAL', showDeliveryFee: true }),
      },
    });

    const deliveryRes = await createAuthoritativeOrder({
      storeId: store.id,
      idempotencyKey: `idk_${uniquePrefix}_ship`,
      customerName: 'Delivery Shopper',
      customerPhone: '770000003',
      deliveryType: 'delivery',
      currency: 'SAR',
      items: [{ productId: limitedProduct.id, quantity: 1 }],
      skipDigitalOwnershipDedupe: true,
    });
    assert.equal(deliveryRes.success, true);
    assert.ok(
      deliveryRes.order.shippingCost > 5 && deliveryRes.order.shippingCost < 10,
      `Expected ~5.89 SAR shipping, got ${deliveryRes.order.shippingCost}`
    );
    assert.equal(
      deliveryRes.order.total,
      Math.round((50 + deliveryRes.order.shippingCost) * 100) / 100
    );

    // 2c. Private coupon visibility: hidden from public store query (`isPublic: true`), yet still valid at checkout
    const privateCoupon = await prisma.coupon.create({
      data: {
        storeId: store.id,
        code: `${uniquePrefix}_PRIVATE`.toUpperCase(),
        discount: 20,
        type: 'percentage',
        maxUses: 1,
        isActive: true,
        isPublic: false,
      },
    });
    const publicCoupons = await prisma.coupon.findMany({
      where: { storeId: store.id, isActive: true, isPublic: true },
    });
    assert.equal(publicCoupons.some((c) => c.id === privateCoupon.id), false);

    const privOrderRes = await createAuthoritativeOrder({
      storeId: store.id,
      idempotencyKey: `idk_${uniquePrefix}_priv_coupon`,
      customerName: 'VIP Shopper',
      customerPhone: '770000005',
      deliveryType: 'pickup',
      currency: 'SAR',
      items: [{ productId: limitedProduct.id, quantity: 1 }],
      couponCode: privateCoupon.code,
      skipDigitalOwnershipDedupe: true,
    });
    assert.equal(privOrderRes.success, true);
    assert.equal(privOrderRes.order.discount, 10); // 20% of 50 SAR
    assert.equal(privOrderRes.order.total, 40);

    // 2d. Out-of-stock guard: once stock hits 0 on a physical product, subsequent orders are rejected (409)
    const outOfStockRes = await createAuthoritativeOrder({
      storeId: store.id,
      idempotencyKey: `idk_${uniquePrefix}_out_of_stock`,
      customerName: 'Late Shopper',
      customerPhone: '770000006',
      deliveryType: 'pickup',
      currency: 'SAR',
      items: [{ productId: limitedProduct.id, quantity: 1 }],
      skipDigitalOwnershipDedupe: true,
    });
    assert.equal(outOfStockRes.success, false);
    assert.equal(outOfStockRes.statusCode, 409);

    // 3. Distributed PostgreSQL rate limit verification
    const rl1 = await consumeRateLimit({ scope: rlScope, identifier: rlId, maxRequests: 2, windowMs: 30_000 });
    const rl2 = await consumeRateLimit({ scope: rlScope, identifier: rlId, maxRequests: 2, windowMs: 30_000 });
    const rl3 = await consumeRateLimit({ scope: rlScope, identifier: rlId, maxRequests: 2, windowMs: 30_000 });
    assert.equal(rl1.allowed, true);
    assert.equal(rl2.allowed, true);
    assert.equal(rl3.allowed, false);
    assert.ok(rl3.retryAfterSeconds >= 1);
  } finally {
    await prisma.rateLimitEntry
      .deleteMany({ where: { key: buildRateLimitKey(rlScope, rlId) } })
      .catch(() => {});
    if (storeId) {
      await prisma.store.delete({ where: { id: storeId } }).catch(() => {});
    }
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => {});
    }
  }
});

test('DB integration: staff delegation, abandoned cart delete lifecycle, and custom lowStockAlert notification queries', async () => {
  const uniquePrefix = `__staff_notif_test_${Date.now()}`;
  let storeId: string | null = null;
  let ownerId: string | null = null;
  let staffId: string | null = null;

  try {
    const owner = await prisma.user.create({
      data: {
        name: 'Owner With Staff',
        email: `${uniquePrefix}_owner@example.test`,
        phone: '779991111',
        password: '$2b$10$syntheticHashValueForIntegrationTestingOnly123456',
        role: 'STORE_OWNER',
        status: 'active',
      },
    });
    ownerId = owner.id;

    const store = await prisma.store.create({
      data: {
        slug: `${uniquePrefix}-store`,
        name: 'Staff & Alert Store',
        phone: '779991111',
        baseCurrency: 'SAR',
        ownerId: owner.id,
        planTier: 'starter',
        planStatus: 'active',
        themeConfig: JSON.stringify({ permissions: { abandonedCarts: true } }),
      },
    });
    storeId = store.id;

    const staff = await prisma.user.create({
      data: {
        name: 'Store Staff Member',
        email: `${uniquePrefix}_staff@example.test`,
        phone: '779992222',
        password: '$2b$10$syntheticHashValueForIntegrationTestingOnly123456',
        role: 'STORE_STAFF',
        status: 'active',
        staffStoreId: store.id,
        staffPermissions: JSON.stringify(['manage_orders', 'delete_abandoned_carts']),
      },
    });
    staffId = staff.id;

    const parsedPerms = parseStaffPermissions(staff.staffPermissions);
    assert.deepEqual(parsedPerms, ['manage_orders', 'delete_abandoned_carts']);
    assert.equal(canUserDeleteAbandonedCarts({ role: staff.role, permissions: parsedPerms }, store, []), true);

    // Revoking abandoned_carts at store level immediately blocks even delegated staff
    const revokedStore = {
      ...store,
      themeConfig: JSON.stringify({ permissions: { abandonedCarts: false } }),
    };
    assert.equal(canUserDeleteAbandonedCarts({ role: staff.role, permissions: parsedPerms }, revokedStore, []), false);

    // Abandoned cart creation & deletion in Postgres
    const cart = await prisma.abandonedCart.create({
      data: {
        storeId: store.id,
        customerName: 'Abandoned Buyer',
        customerPhone: '771234567',
        total: 95,
        items: JSON.stringify([{ productName: 'Test Item', quantity: 1, price: 95 }]),
      },
    });
    await prisma.abandonedCart.delete({ where: { id: cart.id } });
    const deletedCart = await prisma.abandonedCart.findUnique({ where: { id: cart.id } });
    assert.equal(deletedCart, null);

    // Low-stock notification threshold respect & direct product highlight links
    const prodOut = await prisma.product.create({
      data: { storeId: store.id, name: 'Sold Out Item', category: 'عام', price: 25, stock: 0, lowStockAlert: 5 },
    });
    const prodCustomLow = await prisma.product.create({
      data: { storeId: store.id, name: 'Custom Alert Item', category: 'عام', price: 30, stock: 8, lowStockAlert: 10 },
    });
    const prodHealthy = await prisma.product.create({
      data: { storeId: store.id, name: 'Healthy Item', category: 'عام', price: 40, stock: 12, lowStockAlert: 5 },
    });

    const candidates = await prisma.product.findMany({
      where: { storeId: store.id, stock: { lte: 50 } },
      orderBy: { stock: 'asc' },
      select: { id: true, name: true, stock: true, lowStockAlert: true },
    });
    const filtered = candidates.filter((p) => p.stock <= (p.lowStockAlert && p.lowStockAlert > 0 ? p.lowStockAlert : 5));
    assert.equal(filtered.some((p) => p.id === prodOut.id), true);
    assert.equal(filtered.some((p) => p.id === prodCustomLow.id), true);
    assert.equal(filtered.some((p) => p.id === prodHealthy.id), false);

    const outInfo = buildLowStockNotificationInfo(prodOut, store.slug);
    assert.equal(outInfo.id, `low-stock-${prodOut.id}-s0`);
    assert.equal(outInfo.link, `/merchant/${store.slug}/products?highlight=${prodOut.id}`);

    // Lightweight list sanitization for slow-network dashboards (strips base64 proofs/avatars while preserving lazy lookup)
    const heavyDataUri = 'data:image/jpeg;base64,' + 'Z'.repeat(5000);
    const heavyOrder = await prisma.order.create({
      data: {
        orderNumber: '#9100',
        storeId: store.id,
        customerName: 'Slow Net Customer',
        customerPhone: '771234568',
        city: 'عدن',
        items: JSON.stringify([{ productId: prodOut.id, productName: prodOut.name, price: 25, quantity: 1, total: 25 }]),
        subtotal: 25,
        total: 25,
        paymentMethod: 'kuraimi',
        paymentProofUrl: heavyDataUri,
      },
    });
    const [slimRows, proofIds] = await Promise.all([
      prisma.order.findMany({
        where: { storeId: store.id },
        select: {
          id: true,
          orderNumber: true,
          storeId: true,
          customerName: true,
          customerPhone: true,
          items: true,
          subtotal: true,
          total: true,
          paymentMethod: true,
          paymentProofStatus: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.order.findMany({
        where: { storeId: store.id, AND: [{ paymentProofUrl: { not: null } }, { paymentProofUrl: { not: '' } }] },
        select: { id: true },
      }),
    ]);
    const proofSet = new Set(proofIds.map((r) => r.id));
    const listItem = sanitizeOrderForList(slimRows[0], proofSet.has(slimRows[0].id));
    assert.equal(listItem.hasPaymentProof, true);
    assert.equal(listItem.paymentProofUrl, null);
    assert.ok(Buffer.byteLength(JSON.stringify(listItem)) < 1024);

    // Lazy payment proof query retrieves full base64 on demand
    const lazyProof = await prisma.order.findUnique({
      where: { id: heavyOrder.id },
      select: { paymentProofUrl: true },
    });
    assert.equal(lazyProof?.paymentProofUrl, heavyDataUri);

    const custWithAvatar = await prisma.customer.create({
      data: {
        storeId: store.id,
        name: 'Avatar Customer',
        phone: '771234569',
        avatarUrl: heavyDataUri,
      },
    });
    const safeCust = sanitizeCustomerForList(custWithAvatar);
    assert.equal(safeCust.avatarUrl, null);
  } finally {
    if (staffId) {
      await prisma.user.delete({ where: { id: staffId } }).catch(() => {});
    }
    if (storeId) {
      await prisma.store.delete({ where: { id: storeId } }).catch(() => {});
    }
    if (ownerId) {
      await prisma.user.delete({ where: { id: ownerId } }).catch(() => {});
    }
  }
});
