'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Renders a high-contrast, non-blocking mobile/touch scroll indicator thumb along the edge
 * so mobile browsers (which hide native CSS root scrollbars) still display a clear colored thumb while scrolling.
 */
export default function VisibleScrollIndicator() {
  const pathname = usePathname();
  const [metrics, setMetrics] = useState<{ visible: boolean; topPx: number; heightPx: number }>({
    visible: false,
    topPx: 0,
    heightPx: 40,
  });
  const [isScrolling, setIsScrolling] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;
    let scrollTimeout: ReturnType<typeof setTimeout> | null = null;

    const update = () => {
      const doc = document.documentElement;
      const scrollHeight = doc.scrollHeight;
      const clientHeight = window.innerHeight;
      const maxScroll = scrollHeight - clientHeight;

      if (maxScroll <= 24) {
        setMetrics((prev) => (prev.visible ? { visible: false, topPx: 0, heightPx: 40 } : prev));
        return;
      }

      const trackHeight = Math.max(80, clientHeight - 16);
      const thumbHeight = Math.max(40, Math.min(trackHeight * 0.45, (clientHeight / scrollHeight) * trackHeight));
      const ratio = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      const topPx = ratio * (trackHeight - thumbHeight);

      setMetrics({
        visible: true,
        topPx: Math.round(topPx),
        heightPx: Math.round(thumbHeight),
      });
    };

    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(update);
    };

    const handleScroll = () => {
      setIsScrolling(true);
      scheduleUpdate();
      if (scrollTimeout) clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => setIsScrolling(false), 900);
    };

    update();
    const initTimer = setTimeout(update, 350);

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(document.body);
    }

    return () => {
      clearTimeout(initTimer);
      if (scrollTimeout) clearTimeout(scrollTimeout);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', scheduleUpdate);
      resizeObserver?.disconnect();
    };
  }, [pathname]);

  if (!metrics.visible) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed left-0.5 top-2 bottom-2 w-1.5 z-[45] lg:hidden rounded-full transition-opacity duration-300 ${
        isScrolling ? 'opacity-100' : 'opacity-65'
      }`}
      style={{
        backgroundColor: 'var(--seen-scrollbar-track, rgba(15, 43, 72, 0.12))',
      }}
    >
      <div
        className="w-full rounded-full transition-transform duration-75"
        style={{
          height: `${metrics.heightPx}px`,
          transform: `translateY(${metrics.topPx}px)`,
          backgroundColor: 'var(--seen-scrollbar-thumb, #0d9488)',
          boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.7), 0 2px 6px rgba(13, 148, 136, 0.45)',
        }}
      />
    </div>
  );
}
