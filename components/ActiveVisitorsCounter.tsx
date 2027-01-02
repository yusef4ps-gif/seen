'use client';

import React, { useState, useEffect } from 'react';
import { Users } from 'lucide-react';
import { getAdaptivePollingConfig, LITE_MODE_EVENT } from '@/lib/network-lite';

interface Props {
  storeId: string;
}

export default function ActiveVisitorsCounter({ storeId }: Props) {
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
        // ignore errors to avoid console spam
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
    <div className="bg-[#0f2b48] text-white px-4 py-3 rounded-2xl flex items-center justify-between shadow-lg shadow-[#0f2b48]/20 group">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-white/10 rounded-xl group-hover:scale-110 transition-transform">
          <Users className="w-5 h-5 text-teal-400" />
        </div>
        <div>
          <p className="text-[10px] text-slate-300 font-bold mb-0.5">زوار المتجر الآن</p>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-black">{activeVisitors}</span>
            <span className="text-xs text-teal-400 font-bold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
              نشط
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
