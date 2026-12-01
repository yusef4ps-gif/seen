import React from 'react';

export default function MerchantSlugLoading() {
  return (
    <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="جاري تحميل الصفحة">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slateDark-900 p-6 rounded-3xl border border-slate-100 dark:border-slate-800">
        <div className="space-y-2.5">
          <div className="h-6 w-48 rounded-xl bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-72 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
        </div>
        <div className="h-10 w-36 rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-28 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-100 dark:border-slate-800 p-5 space-y-3"
          >
            <div className="h-3.5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-7 w-20 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
          </div>
        ))}
      </div>

      <div className="rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-100 dark:border-slate-800 p-6 space-y-4">
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        ))}
      </div>
    </div>
  );
}
