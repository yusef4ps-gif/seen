'use client';

import React, { useState } from 'react';
import {
  Flame,
  X,
  Sparkles,
  Tag,
  Clock,
  ShoppingBag,
  Briefcase,
  ArrowLeft,
  Ticket,
  Copy,
  Check,
  ChevronLeft,
} from 'lucide-react';
import { StoreOfferItem, StoreCouponItem, doesOfferApplyToProduct } from '@/lib/offers-utils';

interface OffersSidebarProps {
  visible: boolean;
  activeOffers: StoreOfferItem[];
  activeCoupons?: StoreCouponItem[];
  discountedProducts: any[];
  allProducts: any[];
  primaryColor: string;
  secondaryColor: string;
  isServiceStore: boolean;
  activeOfferFilterId: string | null;
  onSelectOfferFilter: (offer: StoreOfferItem | null) => void;
  onSelectCouponCode?: (code: string) => void;
  onSelectProduct: (product: any) => void;
  formatPrice: (priceInBase: number) => string;
}

export default function OffersSidebar({
  visible,
  activeOffers,
  activeCoupons = [],
  discountedProducts,
  allProducts,
  primaryColor,
  secondaryColor,
  isServiceStore,
  activeOfferFilterId,
  onSelectOfferFilter,
  onSelectCouponCode,
  onSelectProduct,
  formatPrice,
}: OffersSidebarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const totalDealsCount = activeOffers.length + activeCoupons.length + discountedProducts.length;

  if (!visible || totalDealsCount === 0) {
    return null;
  }

  const formatCouponBadge = (coupon: StoreCouponItem) => {
    if (coupon.type === 'shipping') return 'شحن مجاني';
    if (coupon.type === 'percentage') return `خصم ${coupon.discount}%`;
    return `خصم ${formatPrice(Number(coupon.discount) || 0)}`;
  };

  const handleCopyCoupon = async (code: string) => {
    const cleanCode = code.trim().toUpperCase();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanCode);
      }
    } catch {}
    setCopiedCode(cleanCode);
    setTimeout(() => setCopiedCode((prev) => (prev === cleanCode ? null : prev)), 2500);
    onSelectCouponCode?.(cleanCode);
  };

  const handleOfferChipClick = (offer: StoreOfferItem) => {
    const nextFilter = activeOfferFilterId === offer.id ? null : offer;
    onSelectOfferFilter(nextFilter);
    const el = document.getElementById('products-grid');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleProductChipClick = (prod: any) => {
    onSelectProduct(prod);
  };

  type TickerChip =
    | { kind: 'offer'; key: string; offer: StoreOfferItem; badge: string; title: string }
    | { kind: 'coupon'; key: string; coupon: StoreCouponItem; badge: string; title: string }
    | { kind: 'product'; key: string; product: any; badge: string; title: string };

  const baseChips: TickerChip[] = [
    ...activeOffers.map((o) => ({
      kind: 'offer' as const,
      key: `offer-${o.id}`,
      offer: o,
      badge: o.discountStr || (o.type === 'percentage' ? `خصم ${o.discountValue}%` : 'عرض خاص'),
      title: o.title,
    })),
    ...activeCoupons.map((c) => ({
      kind: 'coupon' as const,
      key: `coupon-${c.id}`,
      coupon: c,
      badge: formatCouponBadge(c),
      title: `كود خصم: ${c.code}`,
    })),
    ...discountedProducts.map((p) => {
      const pct = Math.max(
        1,
        Math.round((1 - Number(p.price) / Number(p.comparePrice)) * 100)
      );
      return {
        kind: 'product' as const,
        key: `prod-${p.id}`,
        product: p,
        badge: `وفر ${pct}%`,
        title: p.name,
      };
    }),
  ];

  // Repeat chips inside each half so even 1 coupon fills wide desktop screens seamlessly
  const repeatCount = Math.max(1, Math.ceil(6 / Math.max(1, baseChips.length)));
  const marqueeHalf: TickerChip[] = [];
  for (let i = 0; i < repeatCount; i++) {
    marqueeHalf.push(...baseChips);
  }

  const renderChip = (chip: TickerChip, idx: number, suffix: string) => {
    if (chip.kind === 'offer') {
      const isSelected = activeOfferFilterId === chip.offer.id;
      return (
        <button
          key={`${chip.key}-${suffix}-${idx}`}
          type="button"
          dir="rtl"
          onClick={() => handleOfferChipClick(chip.offer)}
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold shrink-0 transition-all border ${
            isSelected
              ? 'bg-white text-slate-900 border-white shadow-sm'
              : 'bg-black/25 hover:bg-black/40 text-white border-white/25'
          }`}
        >
          <Flame className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-rose-500' : 'text-amber-300'}`} />
          <span>{chip.title}</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
              isSelected ? 'bg-rose-500 text-white' : 'bg-white/20 text-amber-200'
            }`}
          >
            {chip.badge}
          </span>
        </button>
      );
    }

    if (chip.kind === 'coupon') {
      const isCopied = copiedCode === chip.coupon.code.toUpperCase();
      return (
        <button
          key={`${chip.key}-${suffix}-${idx}`}
          type="button"
          dir="rtl"
          onClick={() => handleCopyCoupon(chip.coupon.code)}
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold shrink-0 transition-all border ${
            isCopied
              ? 'bg-emerald-400 text-slate-950 border-white shadow-sm'
              : 'bg-white/15 hover:bg-white/25 text-white border-white/30'
          }`}
          title="اضغط لنسخ كود الخصم"
        >
          <Ticket className={`w-3.5 h-3.5 shrink-0 ${isCopied ? 'text-slate-900' : 'text-amber-300'}`} />
          <span className="font-mono font-black tracking-wide">{chip.coupon.code}</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${isCopied ? 'bg-slate-900 text-white' : 'bg-black/25 text-amber-200'}`}>
            {isCopied ? 'تم النسخ ✓' : chip.badge}
          </span>
        </button>
      );
    }

    return (
      <button
        key={`${chip.key}-${suffix}-${idx}`}
        type="button"
        dir="rtl"
        onClick={() => handleProductChipClick(chip.product)}
        className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold shrink-0 transition-all border bg-black/25 hover:bg-black/40 text-white border-white/25"
      >
        <Tag className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
        <span className="max-w-[160px] truncate">{chip.title}</span>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-400/25 text-emerald-200">
          {chip.badge}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* Edge-to-Edge Horizontal Animated Offers & Coupons Marquee (Directly between Cover & Navigation Bar) */}
      <section
        aria-label="شريط العروض والخصومات والكوبونات المتحرك"
        className="offers-marquee-box w-full relative overflow-hidden border-y border-white/20 text-white shadow-md select-none"
        style={{
          background: `linear-gradient(90deg, ${primaryColor}, ${secondaryColor})`,
        }}
      >
        <span className="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent" />

        <div className="relative z-10 flex items-center w-full py-2 sm:py-2.5">
          {/* Pinned Right Action Pill */}
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="shrink-0 mr-2 sm:mr-4 ml-2 px-2.5 sm:px-3 py-1 rounded-full bg-white text-slate-900 text-[10px] sm:text-xs font-black shadow-sm flex items-center gap-1.5 hover:scale-[1.03] active:scale-95 transition-transform z-20"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
            <span className="hidden xs:inline">العروض والكوبونات</span>
            <span className="xs:hidden">العروض</span>
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
              {totalDealsCount}
            </span>
          </button>

          {/* Edge-to-Edge Scrolling Marquee Viewport */}
          <div className="flex-1 min-w-0 overflow-hidden" dir="ltr">
            <div className="flex w-max animate-offers-marquee items-center">
              <div className="flex items-center gap-2.5 sm:gap-3 px-2 shrink-0">
                {marqueeHalf.map((chip, idx) => renderChip(chip, idx, 'a'))}
              </div>
              <div className="flex items-center gap-2.5 sm:gap-3 px-2 shrink-0" aria-hidden="true">
                {marqueeHalf.map((chip, idx) => renderChip(chip, idx, 'b'))}
              </div>
            </div>
          </div>

          {/* Quick Details Trigger on Left Edge */}
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="hidden sm:inline-flex shrink-0 ml-3 mr-1 px-2.5 py-1 rounded-full bg-black/25 hover:bg-black/40 border border-white/25 text-[10px] font-bold text-white items-center gap-1 transition-colors z-20"
          >
            <span>عرض التفاصيل</span>
            <ChevronLeft className="w-3 h-3" />
          </button>
        </div>
      </section>

      {/* Backdrop Overlay */}
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] animate-fadeIn"
        />
      )}

      {/* Slide-Out Full Deals & Coupons Summary Drawer */}
      <aside
        aria-label="تفاصيل العروض والخصومات والكوبونات"
        className={`fixed top-0 right-0 bottom-0 z-50 w-[88vw] max-w-sm bg-white dark:bg-slateDark-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        <div
          className="p-5 text-white relative overflow-hidden shrink-0"
          style={{
            background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})`,
          }}
        >
          <div className="flex items-start justify-between gap-3 relative z-10">
            <div className="space-y-1 text-right">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black backdrop-blur-sm">
                <Sparkles className="w-3 h-3 text-amber-300 animate-pulse" />
                <span>مفعّل الآن ({totalDealsCount})</span>
              </div>
              <h3 className="text-base sm:text-lg font-black">العروض والخصومات والكوبونات</h3>
              <p className="text-[11px] text-white/85">
                {isServiceStore
                  ? 'اختر العرض أو انسخ كود الخصم لتفعيله فوراً على خدماتك'
                  : 'استفد من العروض وكوبونات الخصم المتاحة قبل انتهاء المدة'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-colors shrink-0"
              aria-label="إغلاق لوحة العروض"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-right">
          {activeOfferFilterId && (
            <button
              type="button"
              onClick={() => onSelectOfferFilter(null)}
              className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-between hover:bg-slate-200 transition-colors"
            >
              <span>إلغاء فلتر العرض الحالي</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Active Coupons Section */}
          {activeCoupons.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-[11px] font-black text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5 text-brand-500" />
                <span>كوبونات الخصم النشطة ({activeCoupons.length})</span>
              </div>

              {activeCoupons.map((coupon) => {
                const isCopied = copiedCode === coupon.code.toUpperCase();
                return (
                  <div
                    key={coupon.id}
                    className="p-3.5 rounded-2xl border border-dashed border-brand-300 dark:border-brand-700 bg-brand-50/40 dark:bg-brand-950/20 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-black text-slate-900 dark:text-white tracking-wider">
                          {coupon.code}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-black text-white"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {formatCouponBadge(coupon)}
                        </span>
                      </div>
                      {coupon.expiry && (
                        <div className="text-[10px] text-slate-500 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>صالح حتى: {new Date(coupon.expiry).toLocaleDateString('ar-YE')}</span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCoupon(coupon.code)}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-all ${
                        isCopied
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white hover:border-brand-400'
                      }`}
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{isCopied ? 'تم النسخ' : 'نسخ'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Active Custom Offers */}
          {activeOffers.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-[11px] font-black text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-rose-500" />
                <span>العروض الترويجية النشطة ({activeOffers.length})</span>
              </div>

              {activeOffers.map((offer) => {
                const isSelected = activeOfferFilterId === offer.id;
                const matchingCount = allProducts.filter((p) =>
                  doesOfferApplyToProduct(offer, p.id)
                ).length;

                return (
                  <div
                    key={offer.id}
                    className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                      isSelected
                        ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/30 ring-1 ring-brand-500/40'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          {offer.title}
                        </h4>
                        <span
                          className="px-2.5 py-1 rounded-xl text-white text-[10px] font-black shadow-xs max-w-full leading-snug"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {offer.discountStr ||
                            (offer.type === 'percentage' ? `خصم ${offer.discountValue}%` : 'عرض خاص')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <Tag className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>
                          {offer.scopeType === 'all'
                            ? `يسري على كافة ${isServiceStore ? 'الخدمات' : 'المنتجات'} (${matchingCount})`
                            : `يسري على ${matchingCount} ${isServiceStore ? 'خدمة' : 'منتج'}`}
                        </span>
                      </div>
                    </div>

                    {offer.endDate && (
                      <div className="text-[10px] text-amber-700 dark:text-amber-400 flex items-center gap-1 font-semibold">
                        <Clock className="w-3 h-3" />
                        <span>ينتهي العرض: {offer.endDate}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onSelectOfferFilter(isSelected ? null : offer);
                        setIsOpen(false);
                        const el = document.getElementById('products-grid');
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="w-full py-2 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95"
                      style={{ backgroundColor: isSelected ? '#334155' : primaryColor }}
                    >
                      <span>
                        {isSelected
                          ? 'عرض كل الأقسام'
                          : `استعراض ${isServiceStore ? 'الخدمات' : 'المنتجات'} المشمولة`}
                      </span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Discounted Products / Services */}
          {discountedProducts.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="text-[11px] font-black text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  {isServiceStore ? 'خدمات بسعر مخفض' : 'منتجات عليها خصم'} ({discountedProducts.length})
                </span>
              </div>

              {discountedProducts.map((prod) => {
                const pct = Math.max(
                  1,
                  Math.round((1 - Number(prod.price) / Number(prod.comparePrice)) * 100)
                );
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onSelectProduct(prod);
                    }}
                    className="w-full p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 hover:border-brand-400 transition-all flex items-center gap-3 text-right group"
                  >
                    <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                      {prod.images?.[0] ? (
                        <img src={prod.images[0]} alt={prod.name} className="w-full h-full object-cover" />
                      ) : isServiceStore ? (
                        <Briefcase className="w-6 h-6 opacity-70" style={{ color: primaryColor }} />
                      ) : (
                        <ShoppingBag className="w-6 h-6 opacity-70" style={{ color: primaryColor }} />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <h5 className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-brand-600 transition-colors">
                          {prod.name}
                        </h5>
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black shrink-0">
                          -{pct}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-black" style={{ color: primaryColor }}>
                          {formatPrice(Number(prod.price) || 0)}
                        </span>
                        <span className="text-[10px] line-through text-slate-400">
                          {formatPrice(Number(prod.comparePrice) || 0)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
