'use client';

import React, { useState, useEffect } from 'react';
import { getAdaptivePollingConfig, LITE_MODE_EVENT } from '@/lib/network-lite';

interface Props {
  storeId: string;
}

export default function LiveVisitorPill({ storeId }: Props) {
  const [activeVisitors, setActiveVisitors] = useState(0);

  useEffect(() => {
    if (!storeId) return;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const fetchVisitors = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const res = await fetch(`/api/ping?storeId=${storeId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && typeof data.activeVisitorsNow === 'number') {
            setActiveVisitors(data.activeVisitorsNow);
          }
        }
      } catch {
        // ignore errors
      }
    };

    const startTimer = () => {
      if (intervalId) clearInterval(intervalId);
      const { visitorsRefreshMs } = getAdaptivePollingConfig();
      intervalId = setInterval(fetchVisitors, visitorsRefreshMs);
    };

    fetchVisitors();
    startTimer();
    window.addEventListener(LITE_MODE_EVENT, startTimer);

    return () => {
      if (intervalId) clearInterval(intervalId);
      window.removeEventListener(LITE_MODE_EVENT, startTimer);
    };
  }, [storeId]);

  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 text-[10px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300">
      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
      <span className="hidden sm:inline">{activeVisitors} متسوق متصل</span>
      <span className="sm:hidden">{activeVisitors} متصل</span>
    </div>
  );
}
