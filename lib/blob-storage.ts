import { getStore } from '@netlify/blobs';
import prisma from '@/lib/prisma';
import { incrementMetric, recordOperationalEvent } from '@/lib/observability';

export type AssetStorageBackend = 'netlify-blobs' | 'postgres';

export interface StoredAssetPointer {
  storage?: AssetStorageBackend;
  blobKey?: string;
  fileName?: string;
  ext?: string;
  mimeType?: string;
  size?: number;
  dataBase64?: string;
}

export interface LoadedDigitalAsset {
  storage: AssetStorageBackend;
  fileName: string;
  ext: string;
  mimeType: string;
  buffer: Buffer;
}

export function resolveBlobStoreName(context = process.env.CONTEXT): string {
  const normalized = (context || '').trim().toLowerCase();
  if (normalized === 'deploy-preview') return 'seen-digital-assets-preview';
  if (normalized === 'branch-deploy') return 'seen-digital-assets-branch';
  return 'seen-digital-assets';
}

export function buildBlobAssetKey(assetId: string): string {
  const cleanId = String(assetId || '').replace(/^\/+/, '').trim();
  return `assets/${cleanId}`;
}

export function isNetlifyBlobsRuntimeConfigured(): boolean {
  const globalCtx = (globalThis as unknown as { netlifyBlobsContext?: unknown }).netlifyBlobsContext;
  if (globalCtx) return true;
  if (process.env.NETLIFY_BLOBS_CONTEXT) return true;
  if (process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN) return true;
  return false;
}

function getNetlifyBlobStoreInstance() {
  const name = resolveBlobStoreName();
  const explicitSiteId = process.env.NETLIFY_SITE_ID?.trim();
  const explicitToken = process.env.NETLIFY_AUTH_TOKEN?.trim();

  try {
    if (explicitSiteId && explicitToken) {
      return getStore({
        name,
        siteID: explicitSiteId,
        token: explicitToken,
        consistency: 'strong',
      });
    }
    return getStore({ name, consistency: 'strong' });
  } catch {
    return null;
  }
}

export function getBlobStorageBackendInfo() {
  const configured = isNetlifyBlobsRuntimeConfigured();
  return {
    mode: configured ? ('netlify-blobs' as const) : ('postgres-fallback' as const),
    storeName: resolveBlobStoreName(),
    configured,
  };
}

export async function saveDigitalAsset(params: {
  assetId: string;
  fileName: string;
  ext: string;
  mimeType: string;
  size: number;
  buffer: Buffer;
}): Promise<{ storage: AssetStorageBackend; blobKey?: string }> {
  const blobKey = buildBlobAssetKey(params.assetId);
  const blobStore = isNetlifyBlobsRuntimeConfigured() ? getNetlifyBlobStoreInstance() : null;

  if (blobStore) {
    try {
      const ab = params.buffer.buffer.slice(
        params.buffer.byteOffset,
        params.buffer.byteOffset + params.buffer.byteLength
      ) as ArrayBuffer;

      await blobStore.set(blobKey, ab, {
        metadata: {
          encodedFileName: encodeURIComponent(params.fileName),
          ext: params.ext,
          mimeType: params.mimeType,
          size: String(params.size),
        },
      });

      // Store only lightweight pointer metadata (~180 bytes) in PostgreSQL (zero Base64 bloat)
      const pointer: StoredAssetPointer = {
        storage: 'netlify-blobs',
        blobKey,
        fileName: params.fileName,
        ext: params.ext,
        mimeType: params.mimeType,
        size: params.size,
      };

      await prisma.siteContent.create({
        data: {
          key: `digital_asset_${params.assetId}`,
          group: 'digital_assets',
          label: params.fileName,
          value: JSON.stringify(pointer),
        },
      });

      incrementMetric('blobUploads');
      return { storage: 'netlify-blobs', blobKey };
    } catch (blobErr) {
      recordOperationalEvent({
        action: 'STORAGE_FALLBACK',
        severity: 'warn',
        message: 'Netlify Blobs write failed; falling back to PostgreSQL storage',
        metadata: {
          scope: 'blob-upload',
          assetId: params.assetId,
          error: blobErr instanceof Error ? blobErr.message : String(blobErr),
        },
        cooldownMs: 60_000,
      }).catch(() => {});
    }
  }

  // Fallback for local dev or environments without Netlify Blobs credentials
  const fallbackRecord: StoredAssetPointer = {
    storage: 'postgres',
    fileName: params.fileName,
    ext: params.ext,
    mimeType: params.mimeType,
    size: params.size,
    dataBase64: params.buffer.toString('base64'),
  };

  await prisma.siteContent.create({
    data: {
      key: `digital_asset_${params.assetId}`,
      group: 'digital_assets',
      label: params.fileName,
      value: JSON.stringify(fallbackRecord),
    },
  });

  incrementMetric('postgresFallbackUploads');
  return { storage: 'postgres' };
}

export async function loadDigitalAsset(assetId: string): Promise<LoadedDigitalAsset | null> {
  const row = await prisma.siteContent.findUnique({
    where: { key: `digital_asset_${assetId}` },
  });

  if (row && row.group === 'digital_assets' && row.value) {
    let payload: StoredAssetPointer;
    try {
      payload = JSON.parse(row.value) as StoredAssetPointer;
    } catch {
      return null;
    }

    if (payload.storage === 'netlify-blobs' && payload.blobKey) {
      const blobStore = getNetlifyBlobStoreInstance();
      if (!blobStore) return null;

      const ab = await blobStore.get(payload.blobKey, { type: 'arrayBuffer' });
      if (!ab) return null;

      return {
        storage: 'netlify-blobs',
        fileName: payload.fileName || row.label || `asset${payload.ext || ''}`,
        ext: payload.ext || '',
        mimeType: payload.mimeType || 'application/octet-stream',
        buffer: Buffer.from(ab),
      };
    }

    if (payload.dataBase64) {
      return {
        storage: 'postgres',
        fileName: payload.fileName || row.label || `asset${payload.ext || ''}`,
        ext: payload.ext || '',
        mimeType: payload.mimeType || 'application/octet-stream',
        buffer: Buffer.from(payload.dataBase64, 'base64'),
      };
    }
  }

  // Direct blob lookup fallback if DB pointer row was pruned separately
  const blobStore = isNetlifyBlobsRuntimeConfigured() ? getNetlifyBlobStoreInstance() : null;
  if (!blobStore) return null;

  try {
    const entry = await blobStore.getWithMetadata(buildBlobAssetKey(assetId), {
      type: 'arrayBuffer',
    });
    if (!entry || !entry.data) return null;
    const meta = (entry.metadata || {}) as Record<string, string>;
    let fileName = `asset${meta.ext || ''}`;
    if (meta.encodedFileName) {
      try {
        fileName = decodeURIComponent(meta.encodedFileName);
      } catch {
        fileName = meta.encodedFileName;
      }
    }
    return {
      storage: 'netlify-blobs',
      fileName,
      ext: meta.ext || '',
      mimeType: meta.mimeType || 'application/octet-stream',
      buffer: Buffer.from(entry.data),
    };
  } catch {
    return null;
  }
}

export async function deleteDigitalAsset(assetId: string): Promise<void> {
  const blobStore = isNetlifyBlobsRuntimeConfigured() ? getNetlifyBlobStoreInstance() : null;
  if (blobStore) {
    await blobStore.delete(buildBlobAssetKey(assetId)).catch(() => {});
  }
  await prisma.siteContent
    .delete({ where: { key: `digital_asset_${assetId}` } })
    .catch(() => {});
}
