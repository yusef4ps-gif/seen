'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useParams } from 'next/navigation';
import { 
  ShoppingCart, MessageSquare, Clock, Ticket, Trash2, Lock, ChevronRight, ChevronLeft
} from 'lucide-react';
import { Store, AbandonedCart, SubscriptionPlan } from '@/lib/types';
import { formatCurrency } from '@/lib/currency-engine';
import { getStoreBySlugAction, getPlansAction } from '@/app/actions/store';
import { getAbandonedCartsAction, markAbandonedCartRecoveredAction, deleteAbandonedCartAction } from '@/app/actions/order';
import { checkAuthStatusAction } from '@/app/actions/auth';
import { isStoreFeatureAllowed, canUserDeleteAbandonedCarts } from '@/lib/store-permissions';
import toast from 'react-hot-toast';

const CARTS_PER_PAGE = 15;

export default function MerchantAbandonedCartsPage() {
  const params = useParams();
  const slug = params.slug as string;

  const [store, setStore] = useState<Store | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [authUser, setAuthUser] = useState<any>(null);
  const [carts, setCarts] = useState<AbandonedCart[]>([]);
  const [discountPercent, setDiscountPercent] = useState(10);
  const [statusFilter, setStatusFilter] = useState<'all' | 'abandoned' | 'recovered'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [deletingCartId, setDeletingCartId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function init() {
      if (!slug) return;
      setIsLoading(true);
      const [s, dbPlans, authRes] = await Promise.all([
        getStoreBySlugAction(slug),
        getPlansAction(),
        checkAuthStatusAction().catch(() => null),
      ]);
      if (dbPlans) setPlans(dbPlans);
      if (authRes?.isAuthenticated && authRes.user) {
        setAuthUser(authRes.user);
      }
      if (s) {
        setStore(s as any);
        const allowed =
          authRes?.user?.role === 'SUPER_ADMIN' ||
          isStoreFeatureAllowed(s as any, dbPlans, 'abandoned_carts');
        if (allowed) {
          const abandoned = await getAbandonedCartsAction(s.id);
          setCarts(abandoned as any);
        }
      }
      setIsLoading(false);
    }
    init();
  }, [slug]);

  const isFeatureEnabled = useMemo(() => {
    if (!store) return false;
    if (authUser?.role === 'SUPER_ADMIN') return true;
    return isStoreFeatureAllowed(store, plans, 'abandoned_carts');
  }, [store, plans, authUser?.role]);

  const canDeleteCart = useMemo(() => {
    if (!store || !authUser) return false;
    return canUserDeleteAbandonedCarts(authUser, store, plans);
  }, [authUser, store, plans]);

  const filteredCarts = useMemo(() => {
    if (statusFilter === 'abandoned') return carts.filter((c) => !c.recovered);
    if (statusFilter === 'recovered') return carts.filter((c) => c.recovered);
    return carts;
  }, [carts, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCarts.length / CARTS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage !== safePage) {
      setCurrentPage(safePage);
    }
  }, [currentPage, safePage]);

  const paginatedCarts = useMemo(() => {
    const start = (safePage - 1) * CARTS_PER_PAGE;
    return filteredCarts.slice(start, start + CARTS_PER_PAGE);
  }, [filteredCarts, safePage]);

  if (!store || isLoading) {
    return (
      <div className="py-20 text-center text-xs font-bold text-slate-500">
        جاري تحميل السلات المتروكة...
      </div>
    );
  }

  if (!isFeatureEnabled) {
    return (
      <div className="py-16 px-6 text-center space-y-3 bg-white dark:bg-slateDark-900 rounded-3xl border border-slate-200 dark:border-slate-800">
        <Lock className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          ميزة استعادة وحذف السلات المتروكة غير مفعلة لهذا المتجر
        </h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          يرجى التواصل مع إدارة منصة سِين لإتاحة هذه الصلاحية لمتجرك أو ترقية الباقة.
        </p>
      </div>
    );
  }

  const generateRecoveryMessage = (cart: AbandonedCart) => {
    const itemsList = (cart.items || []).map(i => i.productName).join(' و ');
    
    let text = `مرحباً ${cart.customerName || 'عزيزنا العميل'} ✨\n`;
    text += `لاحظنا أنك تركت سلة مشترياتك في متجر *${store.name}* وتحتوي على (${itemsList}).\n\n`;

    if (discountPercent > 0) {
      const discountedTotal = Math.round(cart.total * (1 - discountPercent / 100));
      text += `🎁 تقديراً لاهتمامك، يسرنا إهداؤك كوبون خصم خاص بقيمة *${discountPercent}%*!\n`;
      text += `استخدم الكود التالي عند الدفع: *RECOVER${discountPercent}*\n`;
      text += `💰 الإجمالي بعد الخصم سيكون تقريباً: *${discountedTotal} ${cart.currency}*\n\n`;
      text += `لإتمام طلبك، اضغط الرابط التالي (يمكنك استخدام الكود أو المتابعة بدونه):\n`;
    } else {
      text += `هل واجهتك أي مشكلة أثناء الدفع؟ أو تحتاج مساعدة بخصوص المنتجات؟ نحن هنا للإجابة على استفساراتك! 💬\n\n`;
      text += `بإمكانك العودة لإتمام طلبك متى ما أحببت عبر الرابط التالي:\n`;
    }

    const storeOrigin = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_BASE_URL || 'https://seens.net');
    text += `${storeOrigin}/store/${store.slug}`;

    return encodeURIComponent(text);
  };

  const handleMarkRecovered = async (cartId: string) => {
    setCarts((prev) => prev.map(c => c.id === cartId ? { ...c, recovered: true } : c));
    await markAbandonedCartRecoveredAction(cartId);
  };

  const handleDeleteCart = async (cart: AbandonedCart) => {
    if (!canDeleteCart || deletingCartId) return;
    if (!confirm(`هل أنت متأكد من حذف سلة "${cart.customerName || 'زائر المتجر'}" نهائياً؟`)) return;

    setDeletingCartId(cart.id);
    const res = await deleteAbandonedCartAction(cart.id);
    setDeletingCartId(null);

    if (res.success) {
      setCarts((prev) => prev.filter((c) => c.id !== cart.id));
      toast.success('تم حذف السلة بنجاح ✓');
    } else {
      toast.error(res.error || 'تعذر حذف السلة');
    }
  };

  const abandonedCount = carts.filter((c) => !c.recovered).length;
  const recoveredCount = carts.filter((c) => c.recovered).length;
  const rangeStart = filteredCarts.length === 0 ? 0 : (safePage - 1) * CARTS_PER_PAGE + 1;
  const rangeEnd = Math.min(filteredCarts.length, safePage * CARTS_PER_PAGE);

  return (
    <div className="space-y-6 animate-fadeIn">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-brand-600" />
            <span>استعادة السلات المتروكة (Abandoned Carts)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            إعادة استهداف الزبائن الذين أضافوا منتجات للسلة ولم يكملوا الطلب عبر رسائل WhatsApp مخصصة
          </p>
        </div>
      </div>

      {/* Recovery Offer Settings Strip */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-brand-50 to-teal-50 dark:from-brand-950/40 dark:to-teal-950/40 border border-brand-200 dark:border-brand-800/60 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
            <Ticket className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              حافز الاستعادة التلقائي بالخصم التشجيعي
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              نسبة الخصم المقترحة لإقناع العميل بالعودة وإتمام الشراء فوراً:
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {[0, 5, 10, 15, 20].map((pct) => (
            <button
              key={pct}
              onClick={() => setDiscountPercent(pct)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                discountPercent === pct
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {pct === 0 ? 'بدون خصم (نقاش)' : `خصم ${pct}%`}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Tabs & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {[
            { id: 'all' as const, label: 'الكل', count: carts.length },
            { id: 'abandoned' as const, label: 'متروكة', count: abandonedCount },
            { id: 'recovered' as const, label: 'تمت الاستعادة', count: recoveredCount },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id);
                setCurrentPage(1);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition-all ${
                statusFilter === tab.id
                  ? 'bg-slate-900 dark:bg-brand-600 text-white border-transparent shadow-xs'
                  : 'bg-white dark:bg-slateDark-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                statusFilter === tab.id
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="text-xs font-bold text-slate-500">
          عرض {rangeStart}–{rangeEnd} من أصل {filteredCarts.length} سلة ({CARTS_PER_PAGE} في كل صفحة)
        </div>
      </div>

      {/* Abandoned Carts Table */}
      <div className="bg-white dark:bg-slateDark-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        {paginatedCarts.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <ShoppingCart className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-sm font-bold text-slate-500">لا توجد سلات متروكة مطابقة حالياً</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-3 px-4">العميل والهاتف</th>
                  <th className="py-3 px-4">المنتجات في السلة</th>
                  <th className="py-3 px-4">قيمة السلة</th>
                  <th className="py-3 px-4">وقت المغادرة</th>
                  <th className="py-3 px-4">الحالة</th>
                  <th className="py-3 px-4 text-center">إجراء الاستعادة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedCarts.map((cart) => (
                  <tr key={cart.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">
                      <div>{cart.customerName || 'زائر المتجر'}</div>
                      <div className="text-[10px] text-slate-500 font-mono font-normal" dir="ltr">
                        {cart.customerPhone}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {(cart.items || []).map((it, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-500 shrink-0" />
                          <span>{it.productName} ({it.quantity})</span>
                        </div>
                      ))}
                    </td>

                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatCurrency(cart.total, cart.currency)}
                    </td>

                    <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {new Date(cart.abandonedAt).toLocaleString('ar-YE', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        cart.recovered
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}>
                        {cart.recovered ? 'تمت الاستعادة بنجاح ✓' : 'متروكة'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2">
                        <a
                          href={`https://wa.me/${(cart.customerPhone || '').replace(/[^0-9]/g, '')}?text=${generateRecoveryMessage(cart)}`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => handleMarkRecovered(cart.id)}
                          className="px-3 py-1.5 rounded-xl font-bold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 shadow-sm transition-all text-[11px]"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>إرسال عرض {discountPercent}% عبر WhatsApp</span>
                        </a>

                        {canDeleteCart && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCart(cart)}
                            disabled={deletingCartId === cart.id}
                            title="حذف السلة"
                            aria-label="حذف السلة"
                            className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className={`w-3.5 h-3.5 ${deletingCartId === cart.id ? 'animate-pulse' : ''}`} />
                          </button>
                        )}
                      </div>
                    </td>

                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="px-4 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slateDark-950/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-slate-500">
              صفحة {safePage} من {totalPages}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
                <span>السابق</span>
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                .reduce<(number | 'ellipsis')[]>((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) acc.push('ellipsis');
                  acc.push(p);
                  return acc;
                }, [])
                .map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`el-${idx}`} className="px-2 text-slate-400 font-bold">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`min-w-[32px] h-8 px-2 rounded-xl font-black transition-all border ${
                        safePage === item
                          ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors"
              >
                <span>التالي</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
