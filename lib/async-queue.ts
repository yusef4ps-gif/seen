import { sendEmail } from '@/lib/notification-engine';
import { incrementMetric, recordOperationalEvent } from '@/lib/observability';

export function computeRetryDelayMs(attempt: number, baseMs = 250, maxMs = 4000): number {
  const safeAttempt = Math.max(1, Math.round(attempt));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
}

export async function runWithRetry<T>(
  fn: () => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    onRetry?: (attempt: number, error: unknown) => void;
  }
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? 250);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts) {
        break;
      }
      options?.onRetry?.(attempt, error);
      const waitMs = computeRetryDelayMs(attempt, baseDelayMs);
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
  }

  throw lastError;
}

export interface EmailJobPayload {
  to: string | string[];
  subject: string;
  html: string;
}

async function publishToQStash(jobType: string, payload: unknown): Promise<boolean> {
  const qstashToken = process.env.QSTASH_TOKEN?.trim();
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (!qstashToken || !baseUrl) return false;

  const targetUrl = `${baseUrl.replace(/\/+$/, '')}/api/jobs/process`;
  const signingSecret = process.env.AUTH_SECRET || process.env.QSTASH_TOKEN || '';

  try {
    const res = await fetch(`https://qstash.upstash.io/v2/publish/${targetUrl}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${qstashToken}`,
        'Content-Type': 'application/json',
        'Upstash-Retries': '3',
        ...(signingSecret ? { 'Upstash-Forward-x-seen-job-secret': signingSecret } : {}),
      },
      body: JSON.stringify({ jobType, payload }),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Dispatches non-critical background side-effects (emails, post-order hooks, etc.)
 * asynchronously with exponential-backoff retries or external QStash queuing when configured.
 */
export function dispatchBackgroundTask(params: {
  jobType: string;
  entityId?: string;
  payload?: unknown;
  qstashEligible?: boolean;
  maxAttempts?: number;
  baseDelayMs?: number;
  run: () => Promise<void>;
}): Promise<void> {
  incrementMetric('backgroundJobsDispatched');

  const execPromise = (async () => {
    if (params.qstashEligible && process.env.QSTASH_TOKEN && process.env.NEXT_PUBLIC_BASE_URL) {
      const queued = await publishToQStash(params.jobType, params.payload);
      if (queued) return;
    }

    try {
      await runWithRetry(params.run, {
        maxAttempts: params.maxAttempts ?? 3,
        baseDelayMs: params.baseDelayMs ?? 300,
        onRetry: () => {
          incrementMetric('backgroundJobsRetried');
        },
      });
    } catch (err) {
      incrementMetric('backgroundJobsFailed');
      await recordOperationalEvent({
        action: 'BACKGROUND_JOB_FAILED',
        severity: 'error',
        message: `Background job failed after retries: ${params.jobType}`,
        metadata: {
          scope: params.jobType,
          entityId: params.entityId || '',
          error: err instanceof Error ? err.message : String(err),
        },
        cooldownMs: 30_000,
      });
    }
  })();

  return execPromise;
}

export function dispatchEmailJob(payload: EmailJobPayload, entityId?: string): Promise<void> {
  return dispatchBackgroundTask({
    jobType: 'send-email',
    entityId,
    payload,
    qstashEligible: true,
    run: async () => {
      const res = await sendEmail(payload);
      if (!res?.success) {
        throw new Error(
          res?.error ? String(res.error) : 'Email provider returned unsuccessful status'
        );
      }
    },
  });
}

export function getQueueBackendInfo() {
  return {
    mode:
      process.env.QSTASH_TOKEN && process.env.NEXT_PUBLIC_BASE_URL
        ? ('upstash-qstash' as const)
        : ('async-retry' as const),
  };
}
