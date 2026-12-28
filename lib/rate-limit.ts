import prisma from '@/lib/prisma';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

export function normalizeRateLimitPart(raw?: string | null): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .slice(0, 100);
}

export function buildRateLimitKey(scope: string, identifier: string): string {
  const cleanScope = normalizeRateLimitPart(scope) || 'default';
  const cleanId = normalizeRateLimitPart(identifier) || 'anon';
  return `rl:${cleanScope}:${cleanId}`;
}

export function evaluateRateLimitStatus(
  count: number,
  maxRequests: number,
  expiresAt: Date,
  nowMs = Date.now()
): RateLimitResult {
  const safeMax = Math.max(1, maxRequests);
  const allowed = count <= safeMax;
  const remaining = Math.max(0, safeMax - count);
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((expiresAt.getTime() - nowMs) / 1000));

  return {
    allowed,
    count,
    remaining,
    resetAt: expiresAt,
    retryAfterSeconds,
  };
}

export function extractClientIp(
  headersLike?: { get(name: string): string | null } | null
): string {
  if (!headersLike) return 'unknown';

  const cfIp = headersLike.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;

  const forwarded = headersLike.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = headersLike.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  return 'unknown';
}

export async function getRequestClientIp(
  explicitHeaders?: { get(name: string): string | null } | null
): Promise<string> {
  if (explicitHeaders) return extractClientIp(explicitHeaders);
  try {
    const mod = await import('next/headers');
    return extractClientIp(mod.headers());
  } catch {
    return 'unknown';
  }
}

/**
 * Distributed PostgreSQL-backed fixed/sliding-window rate limiter safe across
 * serverless instances and local runs. Fails open on transient DB errors so
 * temporary infrastructure blips do not lock out legitimate shoppers.
 */
export async function consumeRateLimit(opts: {
  scope: string;
  identifier: string;
  maxRequests: number;
  windowMs: number;
}): Promise<RateLimitResult> {
  const key = buildRateLimitKey(opts.scope, opts.identifier);
  const nowMs = Date.now();
  const expiresAt = new Date(nowMs + Math.max(1000, opts.windowMs));

  try {
    const rows = await prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
      INSERT INTO "RateLimitEntry" ("key", "count", "windowStart", "expiresAt")
      VALUES (${key}, 1, NOW(), ${expiresAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "RateLimitEntry"."expiresAt" <= NOW() THEN 1
          ELSE "RateLimitEntry"."count" + 1
        END,
        "windowStart" = CASE
          WHEN "RateLimitEntry"."expiresAt" <= NOW() THEN NOW()
          ELSE "RateLimitEntry"."windowStart"
        END,
        "expiresAt" = CASE
          WHEN "RateLimitEntry"."expiresAt" <= NOW() THEN ${expiresAt}
          ELSE "RateLimitEntry"."expiresAt"
        END
      RETURNING "count", "expiresAt";
    `;

    const row = rows[0];
    const effectiveCount = Number(row?.count ?? 1);
    const effectiveExpires = row?.expiresAt ? new Date(row.expiresAt) : expiresAt;

    // Occasional probabilistic purge of expired buckets to keep the table compact
    if (Math.random() < 0.02) {
      prisma.rateLimitEntry
        .deleteMany({ where: { expiresAt: { lt: new Date() } } })
        .catch(() => {});
    }

    return evaluateRateLimitStatus(effectiveCount, opts.maxRequests, effectiveExpires, nowMs);
  } catch (err) {
    console.error('Rate limit check skipped due to error:', err);
    return {
      allowed: true,
      count: 0,
      remaining: opts.maxRequests,
      resetAt: expiresAt,
      retryAfterSeconds: 0,
    };
  }
}

export async function enforceServerRateLimit(opts: {
  scope: string;
  identifierSuffix?: string;
  maxRequests: number;
  windowMs: number;
  headersLike?: { get(name: string): string | null } | null;
  errorMessage?: string;
}): Promise<{ allowed: boolean; error?: string; retryAfterSeconds: number }> {
  const ip = await getRequestClientIp(opts.headersLike);
  const identifier = opts.identifierSuffix ? `${ip}:${opts.identifierSuffix}` : ip;
  const res = await consumeRateLimit({
    scope: opts.scope,
    identifier,
    maxRequests: opts.maxRequests,
    windowMs: opts.windowMs,
  });

  if (res.allowed) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return {
    allowed: false,
    retryAfterSeconds: res.retryAfterSeconds,
    error:
      opts.errorMessage ||
      `تم تجاوز الحد المسموح من المحاولات. يرجى الانتظار ${res.retryAfterSeconds} ثانية ثم المحاولة مجدداً.`,
  };
}
