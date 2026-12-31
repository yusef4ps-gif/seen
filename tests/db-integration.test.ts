import test from 'node:test';
import assert from 'node:assert/strict';
import 'dotenv/config';
import { prisma } from '../lib/prisma';
import { isStoreFeatureAllowed } from '../lib/store-permissions';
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
