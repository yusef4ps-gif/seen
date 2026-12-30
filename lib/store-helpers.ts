import { Store } from './types';

export const getSubscriptionExpiryInfo = (store: Store | any) => {
  if (store.planStatus === 'suspended') {
    return {
      type: 'suspended',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
      rowClass: 'bg-slate-100/50 dark:bg-slateDark-900/60 border-r-4 border-r-slate-500',
      dotClass: 'bg-slate-500',
      label: '🔒 مُجمد (موقوف)',
      remainingText: 'المتجر موقوف بقرار إداري',
      textColor: 'text-slate-600 dark:text-slate-400 font-bold',
      daysLeft: 0,
      isExpiringSoon: false,
      isExpired: true,
    };
  }

  const startDateStr = store.planStartDate || store.createdAt;
  let endDateStr = store.planEndDate;
  if (!endDateStr) {
    const fallbackEnd = new Date(startDateStr || new Date());
    fallbackEnd.setDate(fallbackEnd.getDate() + 14);
    endDateStr = fallbackEnd;
  }

  const endDate = new Date(endDateStr);
  const now = new Date();
  const diffMs = endDate.getTime() - now.getTime();
  const daysLeft = Math.ceil(diffMs / (1000 * 3600 * 24));

  if (daysLeft <= 0 || store.planStatus === 'expired') {
    return {
      type: 'expired',
      badgeClass: 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800 shadow-sm font-black',
      rowClass: 'bg-red-50/40 dark:bg-red-950/20 border-r-4 border-r-red-500',
      dotClass: 'bg-red-500 animate-pulse',
      label: '⛔ الاشتراك منتهي',
      remainingText: 'انتهت الصلاحية (مطلوب التجديد)',
      textColor: 'text-red-600 dark:text-red-400 font-bold',
      daysLeft,
      isExpiringSoon: false,
      isExpired: true,
    };
  }

  if (daysLeft <= 7) {
    return {
      type: 'expiring_soon',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 shadow-sm font-black',
      rowClass: 'bg-amber-50/40 dark:bg-amber-950/20 border-r-4 border-r-amber-500',
      dotClass: 'bg-amber-500 animate-ping',
      label: '⏳ قارب على الانتهاء',
      remainingText: `متبقي ${daysLeft} ${daysLeft === 1 ? 'يوم' : daysLeft === 2 ? 'يومان' : 'أيام'} (أصفر)`,
      textColor: 'text-amber-700 dark:text-amber-400 font-bold',
      daysLeft,
      isExpiringSoon: true,
      isExpired: false,
    };
  }

  if (store.planStatus === 'trial') {
    return {
      type: 'trial',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800 font-bold',
      rowClass: '',
      dotClass: 'bg-sky-500',
      label: '✨ تجربة مجانية',
      remainingText: `متبقي ${daysLeft} يوم`,
      textColor: 'text-slate-500 dark:text-slate-400',
      daysLeft,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  return {
    type: 'active',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 font-bold',
    rowClass: '',
    dotClass: 'bg-emerald-500',
    label: '✓ نشط',
    remainingText: `متبقي ${daysLeft} يوم`,
    textColor: 'text-slate-500 dark:text-slate-400',
    daysLeft,
    isExpiringSoon: false,
    isExpired: false,
  };
};

/**
 * Computes the horizontal scroll delta for a carousel track, accounting for RTL vs LTR layout.
 */
export function computeCarouselScrollDelta(
  clientWidth: number,
  direction: 'prev' | 'next',
  isRtl = true,
  ratio = 0.8
): number {
  const safeWidth = Number.isFinite(clientWidth) && clientWidth > 0 ? clientWidth : 320;
  const safeRatio = Number.isFinite(ratio) && ratio > 0 && ratio <= 1 ? ratio : 0.8;
  const step = Math.max(260, Math.round(safeWidth * safeRatio));
  const dirSign = direction === 'next' ? 1 : -1;
  const rtlFactor = isRtl ? -1 : 1;
  return dirSign * rtlFactor * step;
}

/**
 * Returns a single-character initial fallback for reviewer avatar badges.
 */
export function getReviewerInitial(name?: string | null): string {
  const trimmed = String(name || '').trim();
  return trimmed ? trimmed.charAt(0) : 'ع';
}

/**
 * Adds whole calendar months to a date, clamping day-of-month to the last day of the target month
 * (e.g., Jan 31 + 1 month -> Feb 28/29 instead of overflowing into March).
 */
export function addCalendarMonths(baseDate: Date, months = 1): Date {
  const safeMonths = Number.isFinite(months) ? Math.max(1, Math.round(months)) : 1;
  const result = new Date(baseDate.getTime());
  const originalDay = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + safeMonths);
  const lastDayOfTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return result;
}

/**
 * Computes an automatic subscription renewal range starting from today's date (`referenceDate`)
 * and extending by `months` calendar months (default: 1 month).
 */
export function buildAutoMonthlyRenewalRange(referenceDate: Date = new Date(), months = 1) {
  const startDate = new Date(referenceDate.getTime());
  const endDate = addCalendarMonths(startDate, months);
  const daysCount = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 3600 * 24)));
  return { startDate, endDate, daysCount };
}

/**
 * Parses a date input ("YYYY-MM-DD" or ISO timestamp) into a start-of-day or end-of-day Date.
 */
export function parseSubscriptionBoundaryDate(value?: string | null, role: 'start' | 'end' = 'start'): Date | null {
  const raw = String(value || '').trim();
  if (!raw) return null;

  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const monthIndex = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const parsed =
      role === 'end'
        ? new Date(year, monthIndex, day, 23, 59, 59, 999)
        : new Date(year, monthIndex, day, 0, 0, 0, 0);
    if (parsed.getFullYear() !== year || parsed.getMonth() !== monthIndex || parsed.getDate() !== day) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Validates and builds a manual subscription date range ("من تاريخ ... إلى تاريخ ...").
 */
export function validateManualSubscriptionRange(
  startInput?: string | null,
  endInput?: string | null
):
  | { valid: true; startDate: Date; endDate: Date; daysCount: number }
  | { valid: false; error: string } {
  const startDate = parseSubscriptionBoundaryDate(startInput, 'start');
  const endDate = parseSubscriptionBoundaryDate(endInput, 'end');

  if (!startDate || !endDate) {
    return { valid: false, error: 'يرجى تحديد تاريخ البداية وتاريخ الانتهاء بشكل صحيح.' };
  }

  if (endDate.getTime() < startDate.getTime()) {
    return { valid: false, error: 'تاريخ الانتهاء يجب أن يكون بعد تاريخ البداية أو مساوياً له.' };
  }

  const daysCount = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 3600 * 24)));
  return { valid: true, startDate, endDate, daysCount };
}

/**
 * Formats a Date/string to YYYY-MM-DD in local time for HTML <input type="date">.
 */
export function toDateInputValue(dateInput?: Date | string | number | null): string {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a subscription boundary date concisely for admin tables (`YYYY/MM/DD`).
 */
export function formatSubscriptionDateShort(dateInput?: Date | string | number | null): string {
  const ymd = toDateInputValue(dateInput);
  return ymd ? ymd.replace(/-/g, '/') : '';
}
