'use client';

import React from 'react';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6 text-center font-sans">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-3xl p-8 shadow-sm space-y-5">
          <h1 className="text-xl font-black text-slate-900">
            حدثت مشكلة غير متوقعة
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            تعذر إتمام عرض الصفحة حالياً. يرجى تحديث الصفحة والمحاولة من جديد.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="w-full py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-sm transition-colors"
          >
            تحديث الصفحة
          </button>
        </div>
      </body>
    </html>
  );
}
