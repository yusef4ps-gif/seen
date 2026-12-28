'use server';

import prisma from '@/lib/prisma';
import { headers } from 'next/headers';
import { getIpLocation } from '@/lib/geo';
import { requireSuperAdmin } from '@/app/actions/auth';
import { invalidateBlockedIpCache } from '@/lib/server-cache';
import { getBlobStorageBackendInfo } from '@/lib/blob-storage';
import { getCacheBackendInfo } from '@/lib/distributed-cache';
import { getQueueBackendInfo } from '@/lib/async-queue';
import { getAiCircuitSnapshot } from '@/lib/ai-resilience';
import { getObservabilityMetricsSnapshot } from '@/lib/observability';

/**
 * Log a system action
 */
export async function logSystemAction(action: string, details: any, userId?: string) {
  try {
    const headersList = headers();
    let ipAddress = headersList.get('x-forwarded-for') || headersList.get('x-real-ip') || 'Unknown';
    if (ipAddress.includes(',')) {
        ipAddress = ipAddress.split(',')[0].trim();
    }
    
    const location = await getIpLocation(ipAddress);
    const enrichedDetails = typeof details === 'object' ? { ...details, location } : { text: details, location };

    await prisma.systemLog.create({
      data: {
        action,
        details: JSON.stringify(enrichedDetails),
        ipAddress,
        userId
      }
    });
    return { success: true };
  } catch (error) {
    console.error('Failed to log system action:', error);
    return { success: false, error: 'Failed to log action' };
  }
}

/**
 * Get system logs
 */
import { unstable_noStore as noStore } from 'next/cache';

export async function getSystemLogsAction() {
  noStore();
  try {
    await requireSuperAdmin();
    const logs = await prisma.systemLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100 // Limit to recent 100 for performance
    });
    return { success: true, data: logs };
  } catch (error) {
    console.error('Failed to fetch system logs:', error);
    return { success: false, error: 'Failed to fetch logs' };
  }
}

/**
 * Get blocked IPs
 */
export async function getBlockedIPsAction() {
  noStore();
  try {
    await requireSuperAdmin();
    const blocked = await prisma.blockedIP.findMany({
      orderBy: { createdAt: 'desc' }
    });
    return { success: true, data: blocked };
  } catch (error) {
    console.error('Failed to fetch blocked IPs:', error);
    return { success: false, error: 'Failed to fetch blocked IPs' };
  }
}

/**
 * Block an IP address
 */
export async function blockIPAction(ipAddress: string, reason: string) {
  try {
    await requireSuperAdmin();
    // Log the action first
    await logSystemAction('BLOCK_IP', { ipAddress, reason });

    const existing = await prisma.blockedIP.findUnique({
      where: { ipAddress }
    });

    if (existing) {
      return { success: false, error: 'هذا العنوان محظور مسبقاً' };
    }

    await prisma.blockedIP.create({
      data: {
        ipAddress,
        reason
      }
    });
    invalidateBlockedIpCache(ipAddress);

    return { success: true };
  } catch (error) {
    console.error('Failed to block IP:', error);
    return { success: false, error: 'حدث خطأ أثناء الحظر' };
  }
}

/**
 * Unblock an IP address
 */
export async function unblockIPAction(id: string) {
  try {
    await requireSuperAdmin();
    const blockedIP = await prisma.blockedIP.findUnique({ where: { id } });
    if (blockedIP) {
        await logSystemAction('UNBLOCK_IP', { ipAddress: blockedIP.ipAddress });
    }

    await prisma.blockedIP.delete({
      where: { id }
    });
    if (blockedIP?.ipAddress) {
      invalidateBlockedIpCache(blockedIP.ipAddress);
    }
    return { success: true };
  } catch (error) {
    console.error('Failed to unblock IP:', error);
    return { success: false, error: 'حدث خطأ أثناء إلغاء الحظر' };
  }
}

export async function getObservabilitySnapshotAction() {
  noStore();
  try {
    await requireSuperAdmin();

    const dbStart = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - dbStart;

    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      activeRateLimitCount,
      digitalAssetRowsCount,
      recentOpsLogs,
      failedLogins24h,
      slowOps24h,
      aiAlerts24h,
      jobFailures24h,
    ] = await Promise.all([
      prisma.rateLimitEntry.count({ where: { expiresAt: { gt: now } } }),
      prisma.siteContent.count({ where: { group: 'digital_assets' } }),
      prisma.systemLog.findMany({
        where: {
          action: {
            in: [
              'SLOW_OPERATION',
              'AI_CIRCUIT_TRIP',
              'AI_PROVIDER_FAILOVER',
              'BACKGROUND_JOB_FAILED',
              'API_ERROR',
              'STORAGE_FALLBACK',
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.systemLog.count({
        where: { action: 'ADMIN_LOGIN_FAILED', createdAt: { gte: last24h } },
      }),
      prisma.systemLog.count({
        where: { action: 'SLOW_OPERATION', createdAt: { gte: last24h } },
      }),
      prisma.systemLog.count({
        where: {
          action: { in: ['AI_CIRCUIT_TRIP', 'AI_PROVIDER_FAILOVER'] },
          createdAt: { gte: last24h },
        },
      }),
      prisma.systemLog.count({
        where: { action: 'BACKGROUND_JOB_FAILED', createdAt: { gte: last24h } },
      }),
    ]);

    return {
      success: true,
      data: {
        dbConnected: true,
        dbLatencyMs,
        storage: getBlobStorageBackendInfo(),
        cache: getCacheBackendInfo(),
        queue: getQueueBackendInfo(),
        aiCircuits: getAiCircuitSnapshot(),
        metrics: getObservabilityMetricsSnapshot(),
        stats: {
          activeRateLimitCount,
          digitalAssetRowsCount,
          failedLogins24h,
          slowOps24h,
          aiAlerts24h,
          jobFailures24h,
        },
        recentOpsLogs,
      },
    };
  } catch (error) {
    console.error('Failed to build observability snapshot:', error);
    return { success: false, error: 'تعذر جلب مؤشرات المراقبة والأداء' };
  }
}
