'use server';

import bcrypt from 'bcryptjs';
import { revalidatePath } from 'next/cache';
import prisma from '@/lib/prisma';
import { requireStoreOwner } from '@/app/actions/auth';
import { parseStaffPermissions } from '@/lib/store-permissions';
import { StaffPermission } from '@/lib/types';

function mapDbMember(user: any, store: { id: string; slug: string; name: string }) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    storeId: store.id,
    storeSlug: store.slug,
    storeName: store.name,
    staffTitle: user.staffTitle || (user.role === 'STORE_OWNER' ? 'مالك المتجر' : 'موظف'),
    permissions: user.role === 'STORE_OWNER' ? [] : parseStaffPermissions(user.staffPermissions),
    status: user.status === 'suspended' ? 'suspended' : 'active',
    avatarUrl: user.avatarUrl || '',
    salary: typeof user.salary === 'number' ? user.salary : undefined,
    startDate: user.startDate || undefined,
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : new Date().toISOString(),
    lastLoginAt: user.lastLoginAt ? new Date(user.lastLoginAt).toISOString() : undefined,
  };
}

export async function getStoreStaffAction(storeIdOrSlug: string) {
  try {
    await requireStoreOwner(storeIdOrSlug, 'OWNER_ONLY');
    const store = await prisma.store.findFirst({
      where: { OR: [{ id: storeIdOrSlug }, { slug: storeIdOrSlug }] },
      select: { id: true, slug: true, name: true, ownerId: true },
    });
    if (!store) return { success: false, error: 'المتجر غير موجود', members: [] };

    const [owner, staffRows] = await Promise.all([
      store.ownerId
        ? prisma.user.findUnique({
            where: { id: store.ownerId },
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              role: true,
              staffTitle: true,
              staffPermissions: true,
              status: true,
              avatarUrl: true,
              salary: true,
              startDate: true,
              createdAt: true,
              lastLoginAt: true,
            },
          })
        : Promise.resolve(null),
      prisma.user.findMany({
        where: { staffStoreId: store.id, role: 'STORE_STAFF' },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          staffTitle: true,
          staffPermissions: true,
          status: true,
          avatarUrl: true,
          salary: true,
          startDate: true,
          createdAt: true,
          lastLoginAt: true,
        },
      }),
    ]);

    const members = [
      ...(owner ? [mapDbMember(owner, store)] : []),
      ...staffRows.map((u) => mapDbMember(u, store)),
    ];

    return { success: true, members };
  } catch (error: any) {
    return { success: false, error: error?.message || 'غير مصرح', members: [] };
  }
}

export async function createStoreStaffAction(
  storeIdOrSlug: string,
  data: {
    name: string;
    email?: string;
    phone: string;
    password: string;
    staffTitle: string;
    salary?: number;
    startDate?: string;
    permissions: StaffPermission[];
  }
) {
  try {
    await requireStoreOwner(storeIdOrSlug, 'OWNER_ONLY');
    const store = await prisma.store.findFirst({
      where: { OR: [{ id: storeIdOrSlug }, { slug: storeIdOrSlug }] },
      select: { id: true, slug: true, name: true },
    });
    if (!store) return { success: false, error: 'المتجر غير موجود' };

    const cleanPhone = String(data.phone || '').trim();
    const cleanEmail = String(data.email || '').trim().toLowerCase() || `${cleanPhone.replace(/[^0-9]/g, '') || Date.now()}@staff.${store.slug}.seen`;
    const cleanPassword = String(data.password || '').trim();
    if (!data.name?.trim() || !cleanPhone || !cleanPassword) {
      return { success: false, error: 'يرجى تعبئة الاسم ورقم الهاتف وكلمة المرور' };
    }

    const existing = await prisma.user.findUnique({ where: { email: cleanEmail }, select: { id: true } });
    if (existing) {
      return { success: false, error: 'البريد الإلكتروني مستخدم مسبقاً، يرجى اختيار بريد آخر للموظف.' };
    }

    const hashedPassword = await bcrypt.hash(cleanPassword, 10);
    const safePerms = parseStaffPermissions(data.permissions);

    const created = await prisma.user.create({
      data: {
        name: data.name.trim(),
        email: cleanEmail,
        phone: cleanPhone,
        password: hashedPassword,
        role: 'STORE_STAFF',
        staffTitle: (data.staffTitle || 'موظف').trim(),
        staffStoreId: store.id,
        staffPermissions: JSON.stringify(safePerms),
        salary: typeof data.salary === 'number' && Number.isFinite(data.salary) ? data.salary : null,
        startDate: data.startDate || null,
        status: 'active',
      },
    });

    revalidatePath(`/merchant/${store.slug}/staff`);
    return { success: true, member: mapDbMember(created, store) };
  } catch (error: any) {
    return { success: false, error: error?.message || 'تعذر إضافة الموظف' };
  }
}

export async function updateStoreStaffAction(
  storeIdOrSlug: string,
  staffId: string,
  data: {
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
    staffTitle?: string;
    salary?: number | null;
    startDate?: string | null;
    permissions?: StaffPermission[];
  }
) {
  try {
    await requireStoreOwner(storeIdOrSlug, 'OWNER_ONLY');
    const store = await prisma.store.findFirst({
      where: { OR: [{ id: storeIdOrSlug }, { slug: storeIdOrSlug }] },
      select: { id: true, slug: true, name: true },
    });
    if (!store) return { success: false, error: 'المتجر غير موجود' };

    const target = await prisma.user.findFirst({
      where: { id: staffId, staffStoreId: store.id, role: 'STORE_STAFF' },
    });
    if (!target) return { success: false, error: 'الموظف غير موجود ضمن هذا المتجر' };

    const updateData: Record<string, any> = {};
    if (typeof data.name === 'string' && data.name.trim()) updateData.name = data.name.trim();
    if (typeof data.phone === 'string' && data.phone.trim()) updateData.phone = data.phone.trim();
    if (typeof data.staffTitle === 'string' && data.staffTitle.trim()) updateData.staffTitle = data.staffTitle.trim();
    if (typeof data.email === 'string' && data.email.trim()) {
      const nextEmail = data.email.trim().toLowerCase();
      if (nextEmail !== target.email) {
        const conflict = await prisma.user.findUnique({ where: { email: nextEmail }, select: { id: true } });
        if (conflict) return { success: false, error: 'البريد الإلكتروني مستخدم مسبقاً لحساب آخر' };
        updateData.email = nextEmail;
      }
    }
    if (typeof data.password === 'string' && data.password.trim()) {
      updateData.password = await bcrypt.hash(data.password.trim(), 10);
    }
    if (data.permissions !== undefined) {
      updateData.staffPermissions = JSON.stringify(parseStaffPermissions(data.permissions));
    }
    if (data.salary !== undefined) {
      updateData.salary = typeof data.salary === 'number' && Number.isFinite(data.salary) ? data.salary : null;
    }
    if (data.startDate !== undefined) {
      updateData.startDate = data.startDate || null;
    }

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: updateData,
    });

    revalidatePath(`/merchant/${store.slug}/staff`);
    revalidatePath(`/merchant/${store.slug}/abandoned-carts`);
    return { success: true, member: mapDbMember(updated, store) };
  } catch (error: any) {
    return { success: false, error: error?.message || 'تعذر تعديل بيانات الموظف' };
  }
}

export async function toggleStoreStaffStatusAction(storeIdOrSlug: string, staffId: string) {
  try {
    await requireStoreOwner(storeIdOrSlug, 'OWNER_ONLY');
    const store = await prisma.store.findFirst({
      where: { OR: [{ id: storeIdOrSlug }, { slug: storeIdOrSlug }] },
      select: { id: true, slug: true, name: true },
    });
    if (!store) return { success: false, error: 'المتجر غير موجود' };

    const target = await prisma.user.findFirst({
      where: { id: staffId, staffStoreId: store.id, role: 'STORE_STAFF' },
    });
    if (!target) return { success: false, error: 'الموظف غير موجود' };

    const nextStatus = target.status === 'active' ? 'suspended' : 'active';
    const updated = await prisma.user.update({
      where: { id: target.id },
      data: { status: nextStatus },
    });

    revalidatePath(`/merchant/${store.slug}/staff`);
    return { success: true, member: mapDbMember(updated, store) };
  } catch (error: any) {
    return { success: false, error: error?.message || 'تعذر تحديث حالة الموظف' };
  }
}

export async function deleteStoreStaffAction(storeIdOrSlug: string, staffId: string) {
  try {
    await requireStoreOwner(storeIdOrSlug, 'OWNER_ONLY');
    const store = await prisma.store.findFirst({
      where: { OR: [{ id: storeIdOrSlug }, { slug: storeIdOrSlug }] },
      select: { id: true, slug: true },
    });
    if (!store) return { success: false, error: 'المتجر غير موجود' };

    const deleted = await prisma.user.deleteMany({
      where: { id: staffId, staffStoreId: store.id, role: 'STORE_STAFF' },
    });
    if (deleted.count === 0) return { success: false, error: 'الموظف غير موجود' };

    revalidatePath(`/merchant/${store.slug}/staff`);
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error?.message || 'تعذر حذف الموظف' };
  }
}
