import { NextRequest, NextResponse } from 'next/server';
import {
  CANONICAL_MIME_BY_EXT,
  buildContentDisposition,
} from '@/lib/digital-assets';
import {
  getCachedDigitalAsset,
  setCachedDigitalAsset,
} from '@/lib/server-cache';
import { loadDigitalAsset } from '@/lib/blob-storage';
import { measureOperation } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const assetId = params?.id || '';
    if (!/^[a-zA-Z0-9_-]{4,80}$/.test(assetId)) {
      return NextResponse.json({ error: 'Invalid asset ID' }, { status: 400 });
    }

    const etag = `"asset-${assetId}"`;
    const ifNoneMatch = req.headers.get('if-none-match');
    if (ifNoneMatch && ifNoneMatch.trim() === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=31536000, stale-while-revalidate=86400',
          'Netlify-Cache-Tag': `digital-assets,digital-asset-${assetId}`,
        },
      });
    }

    let fileName = '';
    let ext = '';
    let mimeType = '';
    let buffer: Buffer | null = null;
    let storageSource = 'memory-cache';

    const cached = getCachedDigitalAsset(assetId);
    if (cached?.dataBase64) {
      fileName = cached.fileName;
      ext = cached.ext;
      mimeType = cached.mimeType;
      buffer = Buffer.from(cached.dataBase64, 'base64');
    } else {
      const loaded = await measureOperation(
        'digital:load_asset',
        () => loadDigitalAsset(assetId),
        { slowThresholdMs: 2000, metadata: { assetId } }
      );
      if (!loaded) {
        return NextResponse.json({ error: 'الملف غير موجود' }, { status: 404 });
      }
      fileName = loaded.fileName;
      ext = loaded.ext;
      mimeType = loaded.mimeType;
      buffer = loaded.buffer;
      storageSource = loaded.storage;

      if (buffer.length <= 3 * 1024 * 1024) {
        setCachedDigitalAsset(assetId, {
          fileName,
          ext,
          mimeType,
          dataBase64: buffer.toString('base64'),
        });
      }
    }

    if (!buffer) {
      return NextResponse.json({ error: 'بيانات الملف غير صالحة' }, { status: 404 });
    }

    const normalizedExt = ext.toLowerCase();
    const safeMime =
      CANONICAL_MIME_BY_EXT[normalizedExt] ||
      (mimeType && !mimeType.includes('html') && !mimeType.includes('svg')
        ? mimeType
        : 'application/octet-stream');

    const isImage = safeMime.startsWith('image/');
    const resolvedName = fileName || `asset${normalizedExt || ''}`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': safeMime,
        'Content-Length': String(buffer.length),
        'Content-Disposition': buildContentDisposition(resolvedName, isImage),
        'X-Content-Type-Options': 'nosniff',
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=31536000, stale-while-revalidate=86400',
        'Netlify-Cache-Tag': `digital-assets,digital-asset-${assetId}`,
        'X-Asset-Storage': storageSource,
      },
    });
  } catch (error) {
    console.error('Digital asset download error:', error);
    return NextResponse.json({ error: 'تعذر تحميل الملف' }, { status: 500 });
  }
}
