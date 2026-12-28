import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import crypto from 'crypto';
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  CANONICAL_MIME_BY_EXT,
  MAX_DOCUMENT_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
  isDocumentExtension,
} from '@/lib/digital-assets';
import { enforceServerRateLimit } from '@/lib/rate-limit';
import { saveDigitalAsset } from '@/lib/blob-storage';
import { measureOperation, recordOperationalEvent } from '@/lib/observability';
import { toSafeClientError } from '@/lib/security-utils';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const rl = await enforceServerRateLimit({
      scope: 'upload:file',
      maxRequests: 60,
      windowMs: 10 * 60 * 1000,
      headersLike: req.headers,
      errorMessage: 'تم تجاوز الحد المسموح لرفع الملفات مؤقتاً. يرجى الانتظار قليلاً.',
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: rl.error },
        {
          status: 429,
          headers: { 'Retry-After': String(rl.retryAfterSeconds) },
        }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ success: false, error: 'لم يتم إرسال أي ملف' }, { status: 400 });
    }

    const ext = path.extname(file.name).toLowerCase();
    const allowedMimes = ALLOWED_UPLOAD_EXTENSIONS[ext];
    if (!allowedMimes) {
      return NextResponse.json(
        {
          success: false,
          error:
            'نوع الملف غير مدعوم. المسموح: الصور (JPG, PNG, WEBP, GIF) والمستندات (PDF, Word, Excel, PowerPoint, ZIP, RAR, EPUB, TXT).',
        },
        { status: 400 }
      );
    }

    const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
    if (rawMime && !allowedMimes.includes(rawMime)) {
      return NextResponse.json(
        { success: false, error: 'نوع محتوى الملف (MIME) لا يطابق الامتداد المسموح.' },
        { status: 400 }
      );
    }

    const maxBytes = isDocumentExtension(ext) ? MAX_DOCUMENT_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
    if (file.size > maxBytes) {
      return NextResponse.json(
        {
          success: false,
          error:
            'حجم الملف يتجاوز الحد المسموح للرفع المباشر (4.5 ميجابايت). للملفات الأكبر يُنصح برفعها على Google Drive وإدخال الرابط الخارجي.',
        },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const assetId = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    const canonicalMime = CANONICAL_MIME_BY_EXT[ext] || rawMime || 'application/octet-stream';

    const saved = await measureOperation(
      'upload:save_asset',
      () =>
        saveDigitalAsset({
          assetId,
          fileName: file.name,
          ext,
          mimeType: canonicalMime,
          size: file.size,
          buffer,
        }),
      { slowThresholdMs: 2500, metadata: { ext, size: file.size } }
    );

    const publicUrl = `/api/digital/${assetId}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      fileName: file.name,
      fileSize: file.size,
      storage: saved.storage,
    });
  } catch (error: any) {
    console.error('File upload error:', error);
    recordOperationalEvent({
      action: 'API_ERROR',
      severity: 'error',
      message: 'File upload endpoint error',
      metadata: { scope: 'POST /api/upload', error: error?.message || String(error) },
    }).catch(() => {});
    return NextResponse.json(
      { success: false, error: toSafeClientError(error, 'فشل رفع الملف، يرجى المحاولة مرة أخرى.') },
      { status: 500 }
    );
  }
}
