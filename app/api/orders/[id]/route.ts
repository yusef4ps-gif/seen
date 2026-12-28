import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, requireStoreOwner } from '@/app/actions/auth';
import { enforceServerRateLimit } from '@/lib/rate-limit';
import { authorizeOrderAccess, isSequentialOrderNumberLookup } from '@/lib/order-auth';

// GET /api/orders/[id] - Protected: owner, admin, or authenticated owning customer / exact guest phone match
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const rl = await enforceServerRateLimit({
      scope: 'order:lookup',
      maxRequests: 25,
      windowMs: 10 * 60 * 1000,
      headersLike: request.headers,
      errorMessage: 'تم تجاوز الحد المسموح للاستعلام عن الطلبات. يرجى الانتظار قليلاً.',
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

    const { id } = params;
    const { searchParams } = new URL(request.url);
    const phoneParam = searchParams.get('phone');
    const sequentialLookup = isSequentialOrderNumberLookup(id);

    const order = await prisma.order.findFirst({
      where: sequentialLookup
        ? { orderNumber: id }
        : { OR: [{ id }, { orderNumber: id }] },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const access = await authorizeOrderAccess(order, {
      guestPhone: phoneParam,
      allowGuestPhoneMatch: !sequentialLookup,
    });

    if (!access.authorized || (sequentialLookup && access.actor !== 'owner')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return NextResponse.json({
      ...order,
      items: JSON.parse(order.items || '[]'),
    });
  } catch (error) {
    console.error('Error fetching order by id:', error);
    return NextResponse.json({ error: 'Failed to fetch order' }, { status: 500 });
  }
}

// PATCH /api/orders/[id] - Update status or verify payment proof (Store Owner / Super Admin only)
export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    try {
      await requireAuth();
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const { id } = params;
    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    try {
      await requireStoreOwner(existing.storeId);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const dataToUpdate: any = {};
    if (body.status !== undefined) dataToUpdate.status = body.status;
    if (body.paymentProofStatus !== undefined) {
      dataToUpdate.paymentProofStatus = body.paymentProofStatus;
      if (body.paymentProofStatus === 'verified') {
        dataToUpdate.status = 'processing';
      }
    }
    if (body.notes !== undefined) dataToUpdate.notes = body.notes;

    const updated = await prisma.order.update({
      where: { id },
      data: dataToUpdate,
    });

    return NextResponse.json({
      ...updated,
      items: JSON.parse(updated.items || '[]'),
    });
  } catch (error) {
    console.error('Error updating order:', error);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}
