import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireStoreOwner, requireSuperAdmin } from '@/app/actions/auth';
import { createAuthoritativeOrder } from '@/lib/order-processor';
import { enforceServerRateLimit } from '@/lib/rate-limit';

// GET /api/orders - Protected: requires Super Admin or Store Owner
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId');

    try {
      if (storeId) {
        await requireStoreOwner(storeId);
      } else {
        await requireSuperAdmin();
      }
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const orders = await prisma.order.findMany({
      where: storeId ? { storeId } : undefined,
      orderBy: { createdAt: 'desc' },
    });

    const parsed = orders.map((o) => ({
      ...o,
      items: JSON.parse(o.items || '[]'),
    }));

    return NextResponse.json(parsed);
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}

// POST /api/orders - Create new order with rate limiting, idempotency, and atomic stock transaction
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { storeId, customerName, customerPhone, items } = body || {};

    if (!storeId || !customerName || !customerPhone || !items) {
      return NextResponse.json({ error: 'Missing required order fields' }, { status: 400 });
    }

    const rl = await enforceServerRateLimit({
      scope: 'order:create',
      identifierSuffix: String(storeId),
      maxRequests: 30,
      windowMs: 5 * 60 * 1000,
      headersLike: request.headers,
      errorMessage: 'Too many order requests. Please retry shortly.',
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: rl.error },
        {
          status: 429,
          headers: { 'Retry-After': String(rl.retryAfterSeconds) },
        }
      );
    }

    const idempotencyKey =
      request.headers.get('x-idempotency-key') ||
      request.headers.get('idempotency-key') ||
      body.idempotencyKey;

    const result = await createAuthoritativeOrder({
      ...body,
      idempotencyKey,
      skipDigitalOwnershipDedupe: true,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Failed to create order' },
        { status: result.statusCode || 400 }
      );
    }

    return NextResponse.json({
      ...result.order,
      idempotentReplay: Boolean(result.idempotentReplay),
    });
  } catch (error) {
    console.error('Error creating order:', error);
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
  }
}
