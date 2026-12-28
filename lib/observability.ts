import prisma from '@/lib/prisma';

export type OperationalSeverity = 'info' | 'warn' | 'error';

export type MetricCounterKey =
  | 'apiErrors'
  | 'slowOperations'
  | 'aiRequests'
  | 'aiFailovers'
  | 'aiCircuitTrips'
  | 'backgroundJobsDispatched'
  | 'backgroundJobsRetried'
  | 'backgroundJobsFailed'
  | 'blobUploads'
  | 'postgresFallbackUploads'
  | 'cacheDistributedHits'
  | 'cacheDistributedMisses';

export interface LatencySample {
  name: string;
  durationMs: number;
  ok: boolean;
  at: string;
}

interface TelemetryStore {
  counters: Record<MetricCounterKey, number>;
  recentLatencies: LatencySample[];
  dbLogCooldowns: Map<string, number>;
  startedAt: string;
  dbPersistenceEnabled: boolean;
}

const DEFAULT_COUNTERS: Record<MetricCounterKey, number> = {
  apiErrors: 0,
  slowOperations: 0,
  aiRequests: 0,
  aiFailovers: 0,
  aiCircuitTrips: 0,
  backgroundJobsDispatched: 0,
  backgroundJobsRetried: 0,
  backgroundJobsFailed: 0,
  blobUploads: 0,
  postgresFallbackUploads: 0,
  cacheDistributedHits: 0,
  cacheDistributedMisses: 0,
};

const SENSITIVE_FIELD_REGEX = /(pass|secret|token|apikey|api_key|authorization|cookie|credential)/i;

const globalForTelemetry = globalThis as unknown as {
  __seenTelemetry?: TelemetryStore;
};

function getTelemetryStore(): TelemetryStore {
  if (!globalForTelemetry.__seenTelemetry) {
    globalForTelemetry.__seenTelemetry = {
      counters: { ...DEFAULT_COUNTERS },
      recentLatencies: [],
      dbLogCooldowns: new Map<string, number>(),
      startedAt: new Date().toISOString(),
      dbPersistenceEnabled: true,
    };
  }
  return globalForTelemetry.__seenTelemetry;
}

export function setTelemetryPersistenceEnabled(enabled: boolean): void {
  getTelemetryStore().dbPersistenceEnabled = enabled;
}

export function incrementMetric(key: MetricCounterKey, delta = 1): void {
  const store = getTelemetryStore();
  store.counters[key] = (store.counters[key] || 0) + delta;
}

export function isSlowDuration(durationMs: number, thresholdMs = 800): boolean {
  return Number.isFinite(durationMs) && durationMs >= thresholdMs;
}

export function redactSensitiveFields(input: Record<string, any> | undefined | null): Record<string, any> {
  if (!input || typeof input !== 'object') return {};
  const cleaned: Record<string, any> = {};
  for (const [key, val] of Object.entries(input)) {
    if (SENSITIVE_FIELD_REGEX.test(key)) {
      cleaned[key] = '[REDACTED]';
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      cleaned[key] = redactSensitiveFields(val);
    } else if (typeof val === 'string' && val.length > 500) {
      cleaned[key] = `${val.slice(0, 500)}...[truncated]`;
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
}

export function parseSentryDsn(
  dsn: string | undefined | null
): { endpoint: string; authHeader: string } | null {
  if (!dsn || typeof dsn !== 'string') return null;
  try {
    const parsed = new URL(dsn.trim());
    if (!parsed.username || !parsed.host) return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return null;
    const projectId = segments[segments.length - 1];
    if (!/^\d+$/.test(projectId)) return null;
    const pathPrefix = segments.length > 1 ? `/${segments.slice(0, -1).join('/')}` : '';
    const endpoint = `${parsed.protocol}//${parsed.host}${pathPrefix}/api/${projectId}/envelope/`;
    const authHeader = `Sentry sentry_version=7, sentry_client=seen-observability/1.0, sentry_key=${parsed.username}`;
    return { endpoint, authHeader };
  } catch {
    return null;
  }
}

async function forwardToSentry(params: {
  action: string;
  severity: OperationalSeverity;
  message: string;
  metadata?: Record<string, any>;
}): Promise<void> {
  const parsed = parseSentryDsn(process.env.SENTRY_DSN);
  if (!parsed) return;

  try {
    const eventId = `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 14)}`.slice(0, 32).padEnd(32, '0');
    const envelopeHeader = JSON.stringify({
      event_id: eventId,
      sent_at: new Date().toISOString(),
    });
    const itemHeader = JSON.stringify({ type: 'event' });
    const eventPayload = JSON.stringify({
      event_id: eventId,
      timestamp: Date.now() / 1000,
      level: params.severity === 'warn' ? 'warning' : params.severity,
      platform: 'node',
      environment: process.env.CONTEXT || process.env.NODE_ENV || 'production',
      message: `[${params.action}] ${params.message}`,
      extra: redactSensitiveFields(params.metadata),
      tags: {
        action: params.action,
        service: 'seen-platform',
      },
    });

    await fetch(parsed.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': parsed.authHeader,
      },
      body: `${envelopeHeader}\n${itemHeader}\n${eventPayload}`,
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Telemetry forwarding must never throw back into app execution
  }
}

export async function recordOperationalEvent(params: {
  action: string;
  severity?: OperationalSeverity;
  message: string;
  metadata?: Record<string, any>;
  userId?: string;
  cooldownMs?: number;
  persistToDb?: boolean;
}): Promise<void> {
  const severity = params.severity || 'info';
  const safeMeta = redactSensitiveFields(params.metadata);
  const entry = {
    ts: new Date().toISOString(),
    severity,
    action: params.action,
    message: params.message,
    ...safeMeta,
  };

  if (severity === 'error') {
    incrementMetric('apiErrors');
    console.error('[SEEN_OBS]', JSON.stringify(entry));
  } else if (severity === 'warn') {
    console.warn('[SEEN_OBS]', JSON.stringify(entry));
  } else {
    console.info('[SEEN_OBS]', JSON.stringify(entry));
  }

  if (severity === 'error' && process.env.SENTRY_DSN) {
    forwardToSentry({
      action: params.action,
      severity,
      message: params.message,
      metadata: safeMeta,
    }).catch(() => {});
  }

  const store = getTelemetryStore();
  const shouldPersist =
    store.dbPersistenceEnabled &&
    (params.persistToDb ?? (severity === 'error' || severity === 'warn'));
  if (!shouldPersist) return;
  const cooldownKey = `${params.action}:${String(safeMeta.scope || safeMeta.provider || 'global')}`;
  const cooldownMs = params.cooldownMs ?? 60_000;
  const lastLoggedAt = store.dbLogCooldowns.get(cooldownKey) || 0;
  const now = Date.now();
  if (cooldownMs > 0 && now - lastLoggedAt < cooldownMs) {
    return;
  }
  store.dbLogCooldowns.set(cooldownKey, now);

  try {
    await prisma.systemLog.create({
      data: {
        action: params.action,
        details: JSON.stringify({
          severity,
          message: params.message,
          ...safeMeta,
        }),
        userId: params.userId,
        ipAddress: typeof safeMeta.ipAddress === 'string' ? safeMeta.ipAddress : 'system',
      },
    });
  } catch {
    // DB telemetry persistence must stay non-blocking
  }
}

export async function measureOperation<T>(
  operationName: string,
  fn: () => Promise<T>,
  options?: {
    slowThresholdMs?: number;
    metadata?: Record<string, any>;
    persistSlowToDb?: boolean;
  }
): Promise<T> {
  const start = Date.now();
  const slowThresholdMs = options?.slowThresholdMs ?? 1000;
  let ok = true;

  try {
    return await fn();
  } catch (err) {
    ok = false;
    throw err;
  } finally {
    const durationMs = Date.now() - start;
    const store = getTelemetryStore();
    store.recentLatencies.unshift({
      name: operationName,
      durationMs,
      ok,
      at: new Date().toISOString(),
    });
    if (store.recentLatencies.length > 30) {
      store.recentLatencies.length = 30;
    }

    if (isSlowDuration(durationMs, slowThresholdMs)) {
      incrementMetric('slowOperations');
      recordOperationalEvent({
        action: 'SLOW_OPERATION',
        severity: 'warn',
        message: `Slow operation detected (${operationName}: ${durationMs}ms)`,
        metadata: {
          scope: operationName,
          durationMs,
          thresholdMs: slowThresholdMs,
          ...(options?.metadata || {}),
        },
        persistToDb: options?.persistSlowToDb ?? true,
        cooldownMs: 60_000,
      }).catch(() => {});
    }
  }
}

export function getObservabilityMetricsSnapshot() {
  const store = getTelemetryStore();
  return {
    startedAt: store.startedAt,
    counters: { ...store.counters },
    recentLatencies: [...store.recentLatencies],
    integrations: {
      sentryConfigured: Boolean(parseSentryDsn(process.env.SENTRY_DSN)),
      redisConfigured: Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN),
      qstashConfigured: Boolean(process.env.QSTASH_TOKEN && process.env.NEXT_PUBLIC_BASE_URL),
    },
  };
}
