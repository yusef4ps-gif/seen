import prisma from '@/lib/prisma';

export interface AccountMatchResult {
  hasActiveConflict: boolean;
  orphanUserIds: string[];
}

/**
 * Classifies matching User records by whether they represent an active account
 * (any role other than STORE_OWNER, or a STORE_OWNER who still owns >= 1 store)
 * versus an orphaned STORE_OWNER left behind when their store was deleted.
 */
export function partitionOrphanedStoreOwners<
  T extends { id: string; role: string; stores: { id: string }[] }
>(users: T[]): AccountMatchResult {
  const active = users.some(
    (u) => u.role !== 'STORE_OWNER' || (u.stores && u.stores.length > 0)
  );
  const orphanUserIds = users
    .filter((u) => u.role === 'STORE_OWNER' && (!u.stores || u.stores.length === 0))
    .map((u) => u.id);

  return {
    hasActiveConflict: active,
    orphanUserIds,
  };
}

export async function inspectUserConflictByEmail(email: string): Promise<AccountMatchResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return { hasActiveConflict: false, orphanUserIds: [] };

  const matches = await prisma.user.findMany({
    where: { email: { equals: cleanEmail, mode: 'insensitive' } },
    select: {
      id: true,
      role: true,
      stores: { select: { id: true } },
    },
  });

  return partitionOrphanedStoreOwners(matches);
}

export async function inspectUserConflictByPhone(phone: string): Promise<AccountMatchResult> {
  const cleanPhone = phone.trim();
  if (!cleanPhone) return { hasActiveConflict: false, orphanUserIds: [] };

  // Phone is not @unique in User schema; only guard active merchant accounts (STORE_OWNER / STORE_STAFF)
  const matches = await prisma.user.findMany({
    where: {
      phone: cleanPhone,
      role: { in: ['STORE_OWNER', 'STORE_STAFF'] },
    },
    select: {
      id: true,
      role: true,
      stores: { select: { id: true } },
    },
  });

  return partitionOrphanedStoreOwners(matches);
}

export async function purgeOrphanedUsers(ids: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  await prisma.user.deleteMany({
    where: {
      id: { in: uniqueIds },
      role: 'STORE_OWNER',
      stores: { none: {} },
    },
  });
}
