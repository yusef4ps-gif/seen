import { NextRequest, NextResponse } from 'next/server';
import { sendEmail } from '@/lib/notification-engine';
import { recordOperationalEvent } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.AUTH_SECRET || process.env.QSTASH_TOKEN || '';
    const providedSecret = req.headers.get('x-seen-job-secret') || '';

    if (!expectedSecret || providedSecret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized job invocation' }, { status: 401 });
    }

    const body = await req.json();
    const { jobType, payload } = body || {};

    if (jobType === 'send-email' && payload?.to && payload?.subject && payload?.html) {
      const res = await sendEmail({
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
      });
      if (!res?.success) {
        return NextResponse.json({ success: false, error: 'Email dispatch failed' }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown jobType' }, { status: 400 });
  } catch (err: any) {
    await recordOperationalEvent({
      action: 'BACKGROUND_JOB_FAILED',
      severity: 'error',
      message: 'Failed processing queued job callback',
      metadata: { scope: 'POST /api/jobs/process', error: err?.message || String(err) },
    });
    return NextResponse.json({ success: false, error: 'Job execution failed' }, { status: 500 });
  }
}
