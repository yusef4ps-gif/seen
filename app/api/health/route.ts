import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getBlobStorageBackendInfo } from '@/lib/blob-storage';
import { getCacheBackendInfo } from '@/lib/distributed-cache';
import { getQueueBackendInfo } from '@/lib/async-queue';
import { getAiCircuitSnapshot } from '@/lib/ai-resilience';
import { getObservabilityMetricsSnapshot } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export async function GET() {
  const dbStart = Date.now();
  let dbHealthy = false;
  let dbLatencyMs = 0;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbHealthy = true;
    dbLatencyMs = Date.now() - dbStart;
  } catch {
    dbLatencyMs = Date.now() - dbStart;
  }

  const aiCircuits = getAiCircuitSnapshot();
  const anyCircuitOpen =
    aiCircuits.gemini.effectiveState === 'OPEN' || aiCircuits.openai.effectiveState === 'OPEN';
  const status = !dbHealthy ? 'unhealthy' : anyCircuitOpen ? 'degraded' : 'healthy';

  const metrics = getObservabilityMetricsSnapshot();

  return NextResponse.json(
    {
      status,
      timestamp: new Date().toISOString(),
      database: {
        connected: dbHealthy,
        latencyMs: dbLatencyMs,
      },
      storage: getBlobStorageBackendInfo(),
      cache: getCacheBackendInfo(),
      queue: getQueueBackendInfo(),
      aiCircuits: {
        gemini: aiCircuits.gemini.effectiveState,
        openai: aiCircuits.openai.effectiveState,
      },
      integrations: metrics.integrations,
      counters: metrics.counters,
    },
    {
      status: dbHealthy ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
