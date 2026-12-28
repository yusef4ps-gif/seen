import { incrementMetric } from '@/lib/observability';

export interface CdnCacheHeaderOptions {
  sMaxAgeSec: number;
  staleWhileRevalidateSec?: number;
  durable?: boolean;
  tags?: string[];
  varyQuery?: string[];
}

export function isUpstashRedisConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.UPSTASH_REDIS_REST_URL &&
      env.UPSTASH_REDIS_REST_URL.trim() &&
      env.UPSTASH_REDIS_REST_TOKEN &&
      env.UPSTASH_REDIS_REST_TOKEN.trim()
  );
}

export function buildCacheKey(namespace: string, key: string): string {
  const safeNs = String(namespace || 'default').trim().toLowerCase().replace(/[^a-z0-9:_-]/g, '_');
  const safeKey = String(key || '').trim().toLowerCase();
  return `seen:cache:${safeNs}:${safeKey}`;
}

export function buildNetlifyCacheHeaders(options: CdnCacheHeaderOptions): Record<string, string> {
  const parts = ['public'];
  if (options.durable !== false) {
    parts.push('durable');
  }
  parts.push(`s-maxage=${Math.max(1, Math.round(options.sMaxAgeSec))}`);
  if (options.staleWhileRevalidateSec && options.staleWhileRevalidateSec > 0) {
    parts.push(`stale-while-revalidate=${Math.round(options.staleWhileRevalidateSec)}`);
  }

  const headers: Record<string, string> = {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': parts.join(', '),
  };

  if (options.tags && options.tags.length > 0) {
    const cleanTags = Array.from(
      new Set(
        options.tags
          .map((t) => String(t || '').trim().toLowerCase())
          .filter(Boolean)
      )
    );
    if (cleanTags.length > 0) {
      headers['Netlify-Cache-Tag'] = cleanTags.join(',');
    }
  }

  if (options.varyQuery && options.varyQuery.length > 0) {
    headers['Netlify-Vary'] = `query=${options.varyQuery.join('|')}`;
  }

  return headers;
}

async function upstashCommand<T = any>(commandParts: Array<string | number>): Promise<T | null> {
  if (!isUpstashRedisConfigured()) return null;
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL!.replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN!;

  try {
    const res = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commandParts),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: T; error?: string };
    if (json.error) return null;
    return (json.result ?? null) as T | null;
  } catch {
    return null;
  }
}

export async function distributedCacheGet<T>(namespace: string, key: string): Promise<T | null> {
  if (!key || !isUpstashRedisConfigured()) return null;
  const fullKey = buildCacheKey(namespace, key);
  const raw = await upstashCommand<string | null>(['GET', fullKey]);
  if (!raw || typeof raw !== 'string') {
    incrementMetric('cacheDistributedMisses');
    return null;
  }
  try {
    incrementMetric('cacheDistributedHits');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function distributedCacheSet<T>(
  namespace: string,
  key: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  if (!key || !isUpstashRedisConfigured()) return;
  const fullKey = buildCacheKey(namespace, key);
  const safeTtl = Math.max(1, Math.round(ttlSeconds));
  try {
    const serialized = JSON.stringify(value);
    await upstashCommand(['SET', fullKey, serialized, 'EX', safeTtl]);
  } catch {
    // Non-blocking distributed cache write
  }
}

export async function distributedCacheDelete(
  namespace: string,
  keys: Array<string | undefined | null>
): Promise<void> {
  if (!isUpstashRedisConfigured()) return;
  const fullKeys = Array.from(
    new Set(
      keys
        .filter((k): k is string => Boolean(k && typeof k === 'string'))
        .map((k) => buildCacheKey(namespace, k))
    )
  );
  if (fullKeys.length === 0) return;
  await upstashCommand(['DEL', ...fullKeys]);
}

export async function purgeNetlifyCacheTags(tags: string[]): Promise<void> {
  const cleanTags = Array.from(
    new Set(
      tags
        .map((t) => String(t || '').trim().toLowerCase())
        .filter(Boolean)
    )
  );
  if (cleanTags.length === 0) return;

  const token = process.env.NETLIFY_PURGE_TOKEN || process.env.NETLIFY_AUTH_TOKEN;
  const siteId = process.env.NETLIFY_SITE_ID || process.env.SITE_ID;
  if (!token || !siteId) return;

  try {
    await fetch('https://api.netlify.com/api/v1/purge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        site_id: siteId,
        cache_tags: cleanTags,
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Best-effort CDN purge; stale-while-revalidate handles eventual refresh cleanly
  }
}

export function getCacheBackendInfo() {
  return {
    l1: 'memory' as const,
    l2: isUpstashRedisConfigured() ? ('upstash-redis' as const) : ('disabled' as const),
    cdnPurgeConfigured: Boolean(
      (process.env.NETLIFY_PURGE_TOKEN || process.env.NETLIFY_AUTH_TOKEN) &&
        (process.env.NETLIFY_SITE_ID || process.env.SITE_ID)
    ),
  };
}
