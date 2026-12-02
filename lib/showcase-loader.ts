import prisma from '@/lib/prisma';
import { parseJsonObject } from '@/lib/store-permissions';
import {
  PinnedShowcaseProfile,
  StoreCreationModelType,
  normalizeShowcaseSlug,
} from '@/lib/platform-mode';

function mapRecordToShowcaseProfile(
  record: {
    slug: string;
    name: string;
    description: string | null;
    category: string;
    logo: string;
    primaryColor: string;
    baseCurrency: string;
    planStatus: string;
    themeConfig: string;
    products: {
      id: string;
      name: string;
      price: number;
      category: string;
    }[];
  } | undefined,
  fallbackType: StoreCreationModelType
): PinnedShowcaseProfile | null {
  if (!record || record.planStatus === 'suspended') {
    return null;
  }

  const parsedTheme = parseJsonObject(record.themeConfig);
  const storeType: StoreCreationModelType =
    parsedTheme?.storeType === 'SERVICE' ? 'SERVICE' : fallbackType;

  return {
    slug: record.slug,
    name: record.name,
    description: record.description || '',
    category: record.category || 'عام',
    logo: record.logo || '',
    primaryColor: record.primaryColor || '#0d9488',
    baseCurrency: record.baseCurrency || 'SAR',
    storeType,
    professionalTitle:
      typeof parsedTheme?.professionalTitle === 'string'
        ? parsedTheme.professionalTitle
        : undefined,
    sampleItems: (record.products || []).map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      category: p.category || 'عام',
    })),
  };
}

/**
 * Loads public, non-sensitive showcase metadata for the Super Admin's pinned
 * reference store and reference service profile in a single Prisma query.
 */
export async function getPinnedShowcaseProfilesServer(
  rawStoreSlug?: string | null,
  rawServiceSlug?: string | null
): Promise<{
  pinnedStore: PinnedShowcaseProfile | null;
  pinnedService: PinnedShowcaseProfile | null;
}> {
  const storeSlug = normalizeShowcaseSlug(rawStoreSlug);
  const serviceSlug = normalizeShowcaseSlug(rawServiceSlug);

  const uniqueSlugs = Array.from(
    new Set([storeSlug, serviceSlug].filter(Boolean))
  );
  if (uniqueSlugs.length === 0) {
    return { pinnedStore: null, pinnedService: null };
  }

  try {
    const records = await prisma.store.findMany({
      where: { slug: { in: uniqueSlugs } },
      select: {
        slug: true,
        name: true,
        description: true,
        category: true,
        logo: true,
        primaryColor: true,
        baseCurrency: true,
        planStatus: true,
        themeConfig: true,
        products: {
          where: { isAvailable: true },
          take: 4,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            price: true,
            category: true,
          },
        },
      },
    });

    const bySlug = new Map(records.map((r) => [r.slug.toLowerCase(), r]));

    return {
      pinnedStore: storeSlug
        ? mapRecordToShowcaseProfile(bySlug.get(storeSlug), 'PHYSICAL')
        : null,
      pinnedService: serviceSlug
        ? mapRecordToShowcaseProfile(bySlug.get(serviceSlug), 'SERVICE')
        : null,
    };
  } catch (error) {
    console.error('Error loading pinned showcase profiles:', error);
    return { pinnedStore: null, pinnedService: null };
  }
}
