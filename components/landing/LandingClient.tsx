'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  Briefcase,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  Facebook,
  FileText,
  GraduationCap,
  Headphones,
  Instagram,
  Layers,
  Laptop,
  Linkedin,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Rocket,
  Send,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Store as StoreIcon,
  TrendingUp,
  Twitter,
  User,
  UserPlus,
  Watch,
  X,
  Youtube,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import BrandLogo from '@/components/BrandLogo';
import InteractiveLaptopShowcase from '@/components/landing/InteractiveLaptopShowcase';
import { AVAILABLE_FEATURES, SubscriptionPlan } from '@/lib/types';
import { ComparisonCategory, defaultComparisonData } from '@/lib/data/comparison';
import {
  LANDING_HERO_LAPTOP_IMAGE_KEY,
  LANDING_HERO_PHONE_IMAGE_KEY,
  LandingPreviewFocus,
  PLATFORM_OFFERING_MODE_KEY,
  PinnedShowcaseProfile,
  PlatformOfferingMode,
  isServiceCreationAllowed,
  isStoreCreationAllowed,
  normalizePlatformOfferingMode,
  resolveEffectiveLandingChoice,
} from '@/lib/platform-mode';

interface LandingClientProps {
  initialContent: Record<string, string>;
  initialPlans: SubscriptionPlan[];
  pinnedStore?: PinnedShowcaseProfile | null;
  pinnedService?: PinnedShowcaseProfile | null;
}

export default function LandingClient({
  initialContent,
  initialPlans,
  pinnedStore = null,
  pinnedService = null,
}: LandingClientProps) {
  const content = initialContent || {};
  const plans = initialPlans || [];
  const heroLaptopImage = (content[LANDING_HERO_LAPTOP_IMAGE_KEY] || '').trim();
  const heroPhoneImage = (content[LANDING_HERO_PHONE_IMAGE_KEY] || '').trim();

  const platformMode: PlatformOfferingMode = normalizePlatformOfferingMode(
    content[PLATFORM_OFFERING_MODE_KEY]
  );
  const serviceAllowed = isServiceCreationAllowed(platformMode);
  const storeAllowed = isStoreCreationAllowed(platformMode);

  // User choice on the dual cards below (automatically coerced if Super Admin sets single-mode)
  const [preferredFocus, setPreferredFocus] = useState<LandingPreviewFocus>(() =>
    resolveEffectiveLandingChoice(platformMode, 'service')
  );
  const effectiveFocus = resolveEffectiveLandingChoice(platformMode, preferredFocus);

  const laptopSectionRef = useRef<HTMLDivElement | null>(null);

  const handleSelectChoiceAndScroll = (focus: LandingPreviewFocus, shouldScroll = false) => {
    const resolved = resolveEffectiveLandingChoice(platformMode, focus);
    setPreferredFocus(resolved);
    if (shouldScroll && laptopSectionRef.current) {
      laptopSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Interactive Quiz / Comparison / FAQ / Modal states (preserved features)
  const [quizStep1, setQuizStep1] = useState<'growing' | 'scale'>('growing');
  const [quizStep2, setQuizStep2] = useState<'essentials' | 'growth'>('essentials');
  const [showCompareMatrix, setShowCompareMatrix] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(1);
  const [activeInfoModal, setActiveInfoModal] = useState<
    null | 'terms' | 'privacy' | 'returns' | 'accessibility' | 'about' | 'contact' | 'faq'
  >(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  const recommendedPlan =
    quizStep1 === 'scale' ? 'pro' : quizStep2 === 'growth' ? 'marketing' : 'starter';

  let compareData: ComparisonCategory[] = defaultComparisonData;
  if (content['comparison_table_data']) {
    try {
      compareData = JSON.parse(content['comparison_table_data']);
    } catch {
      compareData = defaultComparisonData;
    }
  }

  const t = (key: string, fallback: string) => {
    const val = content[key];
    return val && val.trim().length > 0 ? val : fallback;
  };

  const primaryCreateHref =
    platformMode === 'service_only'
      ? '/create-store?type=service'
      : platformMode === 'store_only'
        ? '/create-store?type=store'
        : '/create-store';

  const offerTypes = [
    {
      id: 'physical',
      title: 'المنتجات المادية',
      desc: 'ملابس وإلكترونيات وغيرها',
      icon: ShoppingBag,
      visible: storeAllowed,
    },
    {
      id: 'services',
      title: 'الخدمات المهنية',
      desc: 'تصميم، برمجة، تسويق وغيرها',
      icon: Award,
      visible: serviceAllowed,
    },
    {
      id: 'consulting',
      title: 'الاستشارات والجلسات',
      desc: 'استشارات مهنية، جلسات متخصصة',
      icon: GraduationCap,
      visible: serviceAllowed,
    },
    {
      id: 'digital',
      title: 'المنتجات الرقمية',
      desc: 'كتب، قوالب، ملفات رقمية وغيرها',
      icon: FileText,
      visible: serviceAllowed || storeAllowed,
    },
  ].filter(item => item.visible);

  const showcasePlans = plans.filter(p => p.id !== 'free').length > 0
    ? plans.filter(p => p.id !== 'free')
    : plans;

  return (
    <div
      className="min-h-screen flex flex-col bg-white dark:bg-[#060f1b] text-slate-900 dark:text-slate-100 overflow-x-clip"
      dir="rtl"
    >
      <Navbar
        platformMode={platformMode}
        onSelectPreview={(focus) => handleSelectChoiceAndScroll(focus, true)}
      />

      <main className="flex-1">
        {/* ================================================================= */}
        {/* 1. HERO SECTION (Matching Mockup Layout & Copy)                   */}
        {/* ================================================================= */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#edf8f7] via-[#f6fbfb] to-white dark:from-[#071923] dark:via-[#071520] dark:to-[#060f1b] pt-10 sm:pt-16 pb-16 sm:pb-24 px-4 sm:px-6">
          {/* Subtle decorative blobs */}
          <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-teal-400/15 blur-[110px]" />
          <div className="pointer-events-none absolute top-32 -right-24 w-80 h-80 rounded-full bg-emerald-300/15 blur-[100px]" />

          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-8 relative z-10">
            {/* Hero Right Column (RTL Copy & CTAs) */}
            <div className="lg:col-span-6 space-y-6 text-right">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/90 dark:bg-teal-950/60 border border-teal-500/20 shadow-sm text-teal-700 dark:text-teal-300 text-xs font-extrabold">
                <Rocket className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>{t('landing_hero_badge', 'منصة سِين')}</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-black leading-[1.2] tracking-tight text-[#0b2a34] dark:text-white">
                <span className="block">{t('landing_hero_title_1', 'كل ما تقدمه،')}</span>
                <span className="block text-[#0d9488] dark:text-teal-400 mt-1">
                  {t('landing_hero_title_2', 'يبدأ من مساحة خاصة به.')}
                </span>
              </h1>

              <p className="text-sm sm:text-base lg:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl font-medium">
                {t(
                  'landing_hero_subtitle',
                  'سواء كنت تاجراً تبيع المنتجات، أو مستقلاً تقدم الخدمات، أو مستشاراً وخبيراً تبيع خبرتك ومعرفتك، تمنحك سِين الأدوات لإنشاء مساحتك الرقمية وعرض ما تقدمه والبيع عبر الإنترنت.'
                )}
              </p>

              {/* Mode-Aware Hero Action Buttons */}
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                {storeAllowed && (
                  <Link
                    href="/create-store?type=store"
                    className="inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full bg-[#0d9488] hover:bg-[#0f766e] text-white text-sm font-black shadow-lg shadow-teal-600/25 hover:-translate-y-0.5 active:scale-95 transition-all"
                  >
                    <span>أنشئ متجرك الإلكتروني</span>
                    <ArrowLeft className="w-4 h-4" />
                  </Link>
                )}

                {serviceAllowed && (
                  <Link
                    href="/create-store?type=service"
                    className={
                      storeAllowed
                        ? 'inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full bg-white dark:bg-slateDark-900 text-[#0b2a34] dark:text-white border-2 border-slate-300 dark:border-slate-700 hover:border-teal-600 text-sm font-black shadow-sm hover:-translate-y-0.5 active:scale-95 transition-all'
                        : 'inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full bg-[#0d9488] hover:bg-[#0f766e] text-white text-sm font-black shadow-lg shadow-teal-600/25 hover:-translate-y-0.5 active:scale-95 transition-all'
                    }
                  >
                    <span>أنشئ صفحتك المهنية</span>
                    <ArrowLeft className="w-4 h-4" />
                  </Link>
                )}
              </div>

              {/* Trust Strip Matching Screenshot */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-teal-600" />
                  <span>بكل سهولة</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-teal-600" />
                  <span>بدون خبرة تقنية</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-teal-600" />
                  <span>من أي جهاز</span>
                </span>
              </div>
            </div>

            {/* Hero Left Column: Dual Laptop & Smartphone Visual Matching Mockup */}
            <div className="lg:col-span-6 relative flex items-center justify-center">
              <div className="relative w-full max-w-xl mx-auto">
                {/* Main Laptop Card in Hero */}
                <div
                  onClick={() => handleSelectChoiceAndScroll(storeAllowed ? 'store' : 'service', true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      handleSelectChoiceAndScroll(storeAllowed ? 'store' : 'service', true);
                    }
                  }}
                  className="cursor-pointer group rounded-t-3xl bg-[#1a222c] p-2.5 sm:p-3.5 shadow-2xl border border-slate-700/60 transition-transform duration-300 hover:-translate-y-1"
                >
                  <div className="rounded-2xl bg-white dark:bg-[#0b1b29] overflow-hidden border border-slate-200 dark:border-slate-800">
                    {/* Mini Top Bar */}
                    <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold">
                      <span className="flex items-center gap-1.5 text-slate-800 dark:text-white">
                        {storeAllowed ? (
                          <>
                            <StoreIcon className="w-3.5 h-3.5 text-teal-600" />
                            <span>متجرك</span>
                          </>
                        ) : (
                          <>
                            <Briefcase className="w-3.5 h-3.5 text-teal-600" />
                            <span>صفحتك المهنية</span>
                          </>
                        )}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300">
                        اضغط للمعاينة التفاعلية ↓
                      </span>
                    </div>

                    {/* Hero Display Content inside Hero Laptop */}
                    {heroLaptopImage ? (
                      <div className="bg-slate-50 dark:bg-[#081520]">
                        <img
                          src={heroLaptopImage}
                          alt="معاينة المتجر الإلكتروني والمنصة"
                          className="w-full h-56 sm:h-64 object-cover object-center"
                        />
                      </div>
                    ) : storeAllowed ? (
                      <div className="p-4 sm:p-5 space-y-4">
                        <div className="rounded-2xl bg-gradient-to-l from-[#e7f5f3] to-[#f4faf9] dark:from-[#0d2a36] dark:to-[#091c26] p-4 flex items-center justify-between gap-3">
                          <div className="space-y-1.5 text-right">
                            <div className="text-base sm:text-lg font-black text-[#0b2a34] dark:text-white leading-snug">
                              منتجات مميزة
                              <br />
                              بجودة عالية
                            </div>
                            <span className="inline-block px-3 py-1 rounded-full bg-teal-600 text-white text-[10px] font-bold">
                              تسوق الآن
                            </span>
                          </div>
                          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white dark:bg-[#0c202c] border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center shadow-sm">
                            <Headphones className="w-11 h-11 text-[#0b2a34] dark:text-teal-300" />
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-2">
                          {[
                            { icon: ShoppingBag, bg: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700' },
                            { icon: Watch, bg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200' },
                            { icon: Headphones, bg: 'bg-teal-50 dark:bg-teal-950/50 text-teal-700' },
                            { icon: ShoppingCart, bg: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700' },
                          ].map((thumb, idx) => {
                            const IconComp = thumb.icon;
                            return (
                              <div
                                key={idx}
                                className={`h-14 rounded-xl ${thumb.bg} flex items-center justify-center border border-slate-200/60 dark:border-slate-700/60`}
                              >
                                <IconComp className="w-5 h-5" />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="p-5 space-y-4">
                        <div className="rounded-2xl bg-gradient-to-l from-[#0b2a34] to-[#0d6e6e] p-4 text-white flex items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="text-base font-black">أحمد محمد</div>
                            <div className="text-xs text-teal-100">مستشار تسويق رقمي وتطوير الأعمال</div>
                            <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold">
                              حجز استشارة فورية
                            </span>
                          </div>
                          <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                            <User className="w-8 h-8 text-white" />
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-center">
                          <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300">خدماتي</div>
                          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">استشاراتي</div>
                          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">مكتبة PDF</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {/* Laptop metallic lip */}
                <div className="mx-auto w-[104%] -mr-[2%] h-3 rounded-b-xl bg-gradient-to-b from-slate-300 to-slate-400 dark:from-slate-600 dark:to-slate-800 shadow-md" />

                {/* Overlapping Phone Card on Bottom Left matching the Mockup */}
                {(serviceAllowed || storeAllowed) && (
                  <div
                    onClick={() =>
                      handleSelectChoiceAndScroll(serviceAllowed ? 'service' : 'store', true)
                    }
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        handleSelectChoiceAndScroll(serviceAllowed ? 'service' : 'store', true);
                      }
                    }}
                    className="hidden sm:flex cursor-pointer flex-col w-44 rounded-[28px] bg-[#161e27] p-2 shadow-2xl border-2 border-slate-700 absolute -bottom-5 left-0 lg:-left-4 z-20 hover:-translate-y-1 transition-transform"
                  >
                    {heroPhoneImage ? (
                      <div className="rounded-[20px] bg-white dark:bg-[#0d1f2d] overflow-hidden">
                        <img
                          src={heroPhoneImage}
                          alt="معاينة شاشة الجوال"
                          className="w-full h-56 object-cover object-center"
                        />
                      </div>
                    ) : (
                    <div className="rounded-[20px] bg-white dark:bg-[#0d1f2d] p-3.5 text-center space-y-2.5">
                      <div className="w-12 h-12 mx-auto rounded-full bg-gradient-to-br from-teal-500 to-[#0b2a34] text-white flex items-center justify-center shadow-md">
                        {serviceAllowed ? <User className="w-6 h-6" /> : <ShoppingBag className="w-6 h-6" />}
                      </div>
                      <div>
                        <div className="text-xs font-black text-slate-900 dark:text-white">
                          {serviceAllowed ? 'أحمد محمد' : 'سلة سريعة'}
                        </div>
                        <div className="text-[10px] text-slate-500 font-bold">
                          {serviceAllowed ? 'مستشار تسويق رقمي' : 'متجر متجاوب 100%'}
                        </div>
                      </div>
                      <div className="flex items-center justify-center gap-1 text-teal-600">
                        <Star className="w-3 h-3 fill-teal-500" />
                        <Star className="w-3 h-3 fill-teal-500" />
                        <Star className="w-3 h-3 fill-teal-500" />
                        <Star className="w-3 h-3 fill-teal-500" />
                        <Star className="w-3 h-3 fill-teal-500" />
                      </div>
                      <div className="py-1.5 rounded-full bg-teal-600 text-white text-[10px] font-black">
                        {serviceAllowed ? 'تواصل معي' : 'أكمل الطلب'}
                      </div>
                      <div className="text-[11px] font-black text-slate-800 dark:text-slate-200 pt-1 border-t border-slate-100 dark:border-slate-800">
                        {serviceAllowed ? 'خدماتي' : 'أقسام المتجر'}
                      </div>
                    </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 2. DUAL CHOICE CARDS + INTERACTIVE LAPTOP DIRECTLY BELOW          */}
        {/* ================================================================= */}
        <section id="choose-space" className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 max-w-7xl mx-auto">
          <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12 space-y-2.5">
            <h2 className="text-2xl sm:text-4xl font-black text-[#0b2a34] dark:text-white">
              سين تناسب نشاطك، أياً كان ما تقدمه.
            </h2>
            <p className="text-xs sm:text-base text-slate-500 dark:text-slate-400 font-medium">
              {platformMode === 'both'
                ? 'اختر المساحة الرقمية التي تناسب عملك، وابدأ بعرض منتجاتك أو خدماتك — واضغط على أي خيار لمعاينته في اللابتوب أدناه.'
                : platformMode === 'service_only'
                  ? 'صُممت سِين خصيصاً لمساعدتك على بناء صفحتك المهنية وعرض خدماتك وخبراتك لعملائك.'
                  : 'صُممت سِين خصيصاً لتمكينك من بناء متجرك الإلكتروني وعرض منتجاتك واستقبال الطلبات بسهولة.'}
            </p>
          </div>

          {/* Choice Cards Grid (Respecting Super Admin's Platform Mode) */}
          <div
            className={
              platformMode === 'both'
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch'
                : 'max-w-3xl mx-auto'
            }
          >
            {/* Card 1: Professional Page (أنشئ صفحتك المهنية) */}
            {serviceAllowed && (
              <div
                onClick={() => handleSelectChoiceAndScroll('service', false)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectChoiceAndScroll('service', false);
                  }
                }}
                className={`cursor-pointer rounded-3xl p-6 sm:p-8 border-2 transition-all flex flex-col sm:flex-row items-center justify-between gap-6 ${
                  effectiveFocus === 'service'
                    ? 'bg-gradient-to-b from-[#f2faf9] to-white dark:from-[#0c2330] dark:to-[#081520] border-teal-600 shadow-xl ring-4 ring-teal-500/15'
                    : 'bg-[#f8fcfb] dark:bg-[#091824] border-slate-200 dark:border-slate-800 hover:border-teal-400'
                }`}
              >
                <div className="space-y-4 flex-1 text-right">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-block px-3.5 py-1 rounded-full bg-sky-100/80 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[11px] font-black">
                      للفريلانسر ومقدمي الخدمات
                    </span>
                    {effectiveFocus === 'service' && (
                      <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-teal-600 text-white">
                        يُعرض الآن في اللابتوب ↓
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-[#0b2a34] dark:text-white">
                      أنشئ صفحتك المهنية
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                      اجمع خبراتك وخدماتك في صفحة احترافية واحدة، واجعل الوصول إلى عملائك أسهل.
                    </p>
                  </div>

                  <ul className="space-y-2 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>عرض خدماتك وباقاتك</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>التعريف بخبراتك</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>بيع الاستشارات والمنتجات الرقمية</span>
                    </li>
                  </ul>

                  <div className="pt-2 flex flex-wrap items-center gap-2.5">
                    <Link
                      href="/create-store?type=service"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white dark:bg-slateDark-900 border-2 border-[#0b2a34]/20 dark:border-slate-700 hover:border-teal-600 text-[#0b2a34] dark:text-white text-xs sm:text-sm font-black shadow-sm transition-all"
                    >
                      <span>ابدأ إنشاء صفحتك</span>
                      <ArrowLeft className="w-4 h-4" />
                    </Link>
                  </div>
                </div>

                {/* Mini Professional Page Visual Icon matching Mockup */}
                <div className="w-40 sm:w-44 shrink-0 flex flex-col items-center">
                  <div className="w-full rounded-2xl bg-[#18222d] p-2 shadow-lg">
                    <div className="rounded-xl bg-white dark:bg-[#0d1f2d] p-3 space-y-2">
                      <div className="h-2 w-14 rounded-full bg-teal-600/20" />
                      <div className="flex items-center gap-2">
                        <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center">
                          <User className="w-5 h-5" />
                        </div>
                        <div className="space-y-1 flex-1">
                          <div className="h-2 w-full rounded bg-slate-200 dark:bg-slate-700" />
                          <div className="h-1.5 w-2/3 rounded bg-slate-100 dark:bg-slate-800" />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        <div className="h-7 rounded-lg bg-teal-50 dark:bg-teal-950/60" />
                        <div className="h-7 rounded-lg bg-slate-100 dark:bg-slate-800" />
                      </div>
                    </div>
                  </div>
                  <div className="w-[110%] h-2.5 rounded-b-lg bg-slate-300 dark:bg-slate-700" />
                </div>
              </div>
            )}

            {/* Card 2: E-Commerce Store (أنشئ متجرك الإلكتروني) */}
            {storeAllowed && (
              <div
                onClick={() => handleSelectChoiceAndScroll('store', false)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectChoiceAndScroll('store', false);
                  }
                }}
                className={`cursor-pointer rounded-3xl p-6 sm:p-8 border-2 transition-all flex flex-col sm:flex-row items-center justify-between gap-6 ${
                  effectiveFocus === 'store'
                    ? 'bg-gradient-to-b from-[#edf8f6] to-white dark:from-[#0c2330] dark:to-[#081520] border-teal-600 shadow-xl ring-4 ring-teal-500/15'
                    : 'bg-[#f8fcfb] dark:bg-[#091824] border-slate-200 dark:border-slate-800 hover:border-teal-400'
                }`}
              >
                <div className="space-y-4 flex-1 text-right">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-block px-3.5 py-1 rounded-full bg-[#0d9488] text-white text-[11px] font-black">
                      للتجار وأصحاب المشاريع
                    </span>
                    {effectiveFocus === 'store' && (
                      <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-teal-600 text-white">
                        يُعرض الآن في اللابتوب ↓
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-[#0b2a34] dark:text-white">
                      أنشئ متجرك الإلكتروني
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                      امتلك متجرك الخاص، واعرض منتجاتك وصورها وأسعارها، ونظمها بطريقة احترافية.
                    </p>
                  </div>

                  <ul className="space-y-2 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>إضافة المنتجات وتنظيمها</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>عرض الأسعار والعروض</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>استقبال الطلبات</span>
                    </li>
                  </ul>

                  <div className="pt-2 flex flex-wrap items-center gap-2.5">
                    <Link
                      href="/create-store?type=store"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#0d9488] hover:bg-[#0f766e] text-white text-xs sm:text-sm font-black shadow-md shadow-teal-600/20 transition-all"
                    >
                      <span>ابدأ إنشاء متجرك</span>
                      <ArrowLeft className="w-4 h-4" />
                    </Link>
                  </div>
                </div>

                {/* Mini Storefront Shopping Cart Visual matching Mockup */}
                <div className="w-40 sm:w-44 shrink-0 flex flex-col items-center">
                  <div className="w-36 h-32 rounded-3xl bg-gradient-to-b from-[#d8f1ee] to-white dark:from-teal-950/80 dark:to-[#0d1f2d] border border-teal-200 dark:border-teal-800 shadow-lg flex flex-col items-center justify-center p-3 relative overflow-hidden">
                    <div className="w-full h-5 rounded-t-xl bg-teal-600 flex items-center justify-around px-1">
                      <span className="w-3 h-3 rounded-b-full bg-white/90" />
                      <span className="w-3 h-3 rounded-b-full bg-teal-400" />
                      <span className="w-3 h-3 rounded-b-full bg-white/90" />
                      <span className="w-3 h-3 rounded-b-full bg-teal-400" />
                    </div>
                    <div className="flex-1 flex items-center justify-center">
                      <ShoppingCart className="w-12 h-12 text-[#0b2a34] dark:text-teal-300" />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Client Laptop Mockup Placed Directly Below Both Cards */}
          <div ref={laptopSectionRef}>
            <InteractiveLaptopShowcase
              activeFocus={effectiveFocus}
              platformMode={platformMode}
              onSelectFocus={(focus) => handleSelectChoiceAndScroll(focus, false)}
              pinnedStore={pinnedStore}
              pinnedService={pinnedService}
            />
          </div>
        </section>

        {/* ================================================================= */}
        {/* 3. OFFERING CATEGORIES GRID                                       */}
        {/* ================================================================= */}
        <section className="py-12 sm:py-16 px-4 sm:px-6 max-w-7xl mx-auto">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <h2 className="text-2xl sm:text-3xl font-black text-[#0b2a34] dark:text-white">
              من المنتجات إلى الخدمات والخبرات... اعرض كل ما تقدمه.
            </h2>
          </div>

          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              offerTypes.length >= 4 ? 'lg:grid-cols-4' : offerTypes.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2 max-w-3xl mx-auto'
            } gap-4`}
          >
            {offerTypes.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  className="rounded-3xl bg-white dark:bg-[#0b1b29] border border-slate-200/80 dark:border-slate-800 p-6 text-center space-y-3 shadow-sm hover:border-teal-500/40 hover:-translate-y-0.5 transition-all"
                >
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-[#eaf6f4] dark:bg-teal-950/70 text-[#0d9488] dark:text-teal-400 flex items-center justify-center">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-black text-[#0b2a34] dark:text-white">{item.title}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================================================================= */}
        {/* 4. FEATURES SECTION (Workspace One-Stop Value)                    */}
        {/* ================================================================= */}
        <section id="features" className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 bg-[#f7fbfb] dark:bg-[#071521]">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-center gap-10">
            {/* Right Copy & 2x3 Feature Cards */}
            <div className="lg:col-span-7 space-y-6 text-right">
              <div className="space-y-2">
                <h2 className="text-2xl sm:text-4xl font-black text-[#0b2a34] dark:text-white">
                  كل ما تحتاجه لعرض ما تقدمه في مساحة واحدة.
                </h2>
                <p className="text-xs sm:text-base text-slate-600 dark:text-slate-300 font-medium">
                  منصة سِين تجمع لك القوة والسهولة، لتبني حضورك الرقمي وتنمو أعمالك.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {[
                  { title: 'عرض احترافي لما تقدمه', icon: Sparkles },
                  { title: 'تنوع في ما يمكنك بيعه', icon: Layers },
                  { title: 'تجربة عبر الأجهزة المختلفة', icon: Smartphone },
                  { title: 'إدارة مساحتك بسهولة', icon: Settings },
                  { title: 'عرض مرئي وجذاب لخدماتك', icon: Star },
                  { title: 'تطور ونمو مستمر لعملك', icon: Award },
                ].map((feat, idx) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={idx}
                      className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200/70 dark:border-slate-800 p-4 flex items-center gap-3 shadow-sm hover:border-teal-500/40 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#eaf6f4] dark:bg-teal-950/70 text-[#0d9488] dark:text-teal-400 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs sm:text-sm font-black text-[#0b2a34] dark:text-white leading-snug">
                        {feat.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Left Workspace Visual Card Matching Screenshot */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl bg-gradient-to-br from-[#dff2ef] via-white to-[#edf8f7] dark:from-[#0f2936] dark:to-[#081824] border border-teal-200/80 dark:border-teal-800/50 p-6 sm:p-8 shadow-lg overflow-hidden">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#0d9488] text-white flex items-center justify-center shadow-md">
                      <Laptop className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="text-sm font-black text-[#0b2a34] dark:text-white">نمو أعمالك عبر سِين</div>
                      <div className="text-[11px] text-teal-700 dark:text-teal-300 font-bold">إدارة لحظية ومرنة بالكامل</div>
                    </div>
                  </div>
                  <div className="px-3 py-1 rounded-full bg-white dark:bg-[#081520] text-emerald-600 text-xs font-black shadow-sm">
                    +140% نمو
                  </div>
                </div>

                {/* Growth Bar Chart Graphic */}
                <div className="rounded-2xl bg-white/95 dark:bg-[#081520] border border-slate-200/70 dark:border-slate-800 p-5 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                    <span>مؤشر الطلبات والحجوزات</span>
                    <TrendingUp className="w-5 h-5 text-teal-600" />
                  </div>
                  <div className="flex items-end justify-between gap-2 h-28 pt-2">
                    {[38, 52, 46, 70, 84, 100].map((height, idx) => (
                      <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                        <div
                          className={`w-full rounded-t-xl transition-all ${
                            idx === 5
                              ? 'bg-[#0d9488]'
                              : 'bg-teal-500/35 dark:bg-teal-600/40'
                          }`}
                          style={{ height: `${height}%` }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 5. SIMPLE 3-STEP ONBOARDING FLOW                                  */}
        {/* ================================================================= */}
        <section id="how-it-works" className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-4xl font-black text-[#0b2a34] dark:text-white">
              ابدأ بخطوات بسيطة، وامنح عملك مساحة رقمية.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
            {[
              {
                num: '1',
                title: t('step1_title', 'سجل حسابك'),
                desc: t('step1_desc', 'اختر نوع نشاطك وابدأ التسجيل خلال ثوانٍ'),
                icon: UserPlus,
              },
              {
                num: '2',
                title: t('step2_title', 'جهز مساحتك'),
                desc: t('step2_desc', 'أضف منتجاتك أو خدماتك ومعلوماتك بسهولة'),
                icon: Settings,
              },
              {
                num: '3',
                title: t('step3_title', 'انطلق وشارك رابطك'),
                desc: t('step3_desc', 'شارك مساحتك وابدأ الوصول لعملائك فوراً'),
                icon: Send,
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="rounded-3xl bg-white dark:bg-[#0b1b29] border border-slate-200 dark:border-slate-800 p-6 flex items-center gap-4 shadow-sm hover:border-teal-500/40 transition-colors"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#eaf6f4] dark:bg-teal-950/80 text-[#0d9488] dark:text-teal-400 flex items-center justify-center shrink-0">
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 text-right">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#0d9488] text-white text-[11px] font-black inline-flex items-center justify-center">
                        {step.num}
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-[#0b2a34] dark:text-white">
                        {step.title}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================================================================= */}
        {/* 6. FLEXIBLE PRICING + PRESERVED COMPARE / QUIZ / FAQ              */}
        {/* ================================================================= */}
        <section id="pricing" className="scroll-mt-24 py-14 sm:py-20 px-4 sm:px-6 max-w-6xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <h2 className="text-2xl sm:text-4xl font-black text-[#0b2a34] dark:text-white">
              {t('pricing_title', 'خطط مرنة تناسب جميع احتياجاتك')}
            </h2>
            <p className="text-xs sm:text-base text-slate-500 dark:text-slate-400 font-medium">
              {t('pricing_subtitle', 'اختر الخطة المناسبة لك وابدأ رحلتك مع سِين.')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {showcasePlans.map((plan, idx) => {
              const isHighlighted = plan.id === 'pro' || plan.id === 'marketing' || idx === 1;
              const usdYer = parseInt(content['rate_usd_yer'] || '1570', 10) || 1570;
              const sarYer = parseInt(content['rate_sar_yer'] || '412', 10) || 412;
              const sarPrice = Math.round((plan.priceMonthlyUSD * usdYer) / sarYer);

              return (
                <div
                  key={plan.id}
                  className={`rounded-3xl p-6 sm:p-7 border-2 flex flex-col justify-between transition-all ${
                    isHighlighted
                      ? 'bg-[#f4fbfa] dark:bg-[#0d2432] border-teal-500 shadow-xl'
                      : 'bg-white dark:bg-[#0b1b29] border-slate-200 dark:border-slate-800 shadow-sm hover:border-teal-400/60'
                  }`}
                >
                  <div className="space-y-4 text-center">
                    <div>
                      <h3 className="text-lg sm:text-xl font-black text-[#0b2a34] dark:text-white">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {plan.nameAr || 'للبدء والاستكشاف والنمو المنظم'}
                      </p>
                    </div>

                    <div className="py-4 border-y border-slate-100 dark:border-slate-800">
                      <div className="text-3xl font-black text-[#0b2a34] dark:text-white">
                        {plan.priceMonthlyUSD > 0 ? `${sarPrice.toLocaleString()} ر.س` : '0 ر.س'}
                        <span className="text-xs font-bold text-slate-400 mr-1.5">/ شهرياً</span>
                      </div>
                      {plan.priceMonthlyUSD > 0 && (
                        <div className="text-[11px] font-bold text-teal-600 mt-1">
                          أو ${plan.priceMonthlyUSD.toLocaleString()} شهرياً
                        </div>
                      )}
                    </div>

                    <ul className="space-y-2 text-xs text-right font-bold text-slate-600 dark:text-slate-300">
                      {(plan.features || []).slice(0, 6).map((feature, fIdx) => (
                        <li key={fIdx} className="flex items-start gap-2">
                          <Check className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                          <span>{AVAILABLE_FEATURES.find(f => f.id === feature)?.name || feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href={primaryCreateHref}
                    className={`mt-6 w-full py-3 rounded-full text-xs sm:text-sm font-black text-center block transition-all ${
                      isHighlighted
                        ? 'bg-[#0d9488] hover:bg-[#0f766e] text-white shadow-md shadow-teal-600/20'
                        : 'bg-[#0b2a34] hover:bg-[#0d9488] text-white'
                    }`}
                  >
                    اختر الخطة
                  </Link>
                </div>
              );
            })}
          </div>

          {/* Toggleable Preserved Plan Recommender & Detailed Comparison Matrix */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setShowCompareMatrix(prev => !prev)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/60 text-xs font-black text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <span>{showCompareMatrix ? 'إخفاء جدول المقارنة ومرشد الباقات' : 'عرض مقارنة الميزات الكاملة ومرشد الباقات'}</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${showCompareMatrix ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {showCompareMatrix && (
            <div className="mt-8 space-y-8 animate-fadeIn">
              {/* Interactive Plan Quiz (#quiz) */}
              <div id="quiz" className="rounded-3xl bg-[#f8fcfb] dark:bg-[#0b1b29] border border-teal-500/25 p-6 space-y-5">
                <div>
                  <div className="text-xs font-bold text-teal-600">{t('quiz_badge', 'مرشد الباقات السريع')}</div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                    {t('quiz_title', 'أيّ باقة تناسب نشاطك؟')}
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-bold">
                  <div className="space-y-2">
                    <div className="text-slate-700 dark:text-slate-200">1. حجم نشاطك الحالي:</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setQuizStep1('growing')}
                        className={`p-3 rounded-xl border text-right ${quizStep1 === 'growing' ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300' : 'border-slate-200 dark:border-slate-700'}`}
                      >
                        ناشئ / متوسط
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuizStep1('scale')}
                        className={`p-3 rounded-xl border text-right ${quizStep1 === 'scale' ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300' : 'border-slate-200 dark:border-slate-700'}`}
                      >
                        كبير وفريق متعدد
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-slate-700 dark:text-slate-200">2. أولويتك الأساسية:</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setQuizStep2('essentials')}
                        className={`p-3 rounded-xl border text-right ${quizStep2 === 'essentials' ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300' : 'border-slate-200 dark:border-slate-700'}`}
                      >
                        هوية ودفع محلي سريع
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuizStep2('growth')}
                        className={`p-3 rounded-xl border text-right ${quizStep2 === 'growth' ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300' : 'border-slate-200 dark:border-slate-700'}`}
                      >
                        تسويق متقدم وأتمتة
                      </button>
                    </div>
                  </div>
                </div>
                <div className="p-4 rounded-2xl bg-[#0b2a34] text-white flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="text-xs font-bold">
                    الباقة المرشحة لك:
                    <span className="mr-2 font-black text-teal-300">
                      {recommendedPlan === 'pro' ? 'الباقة الاحترافية' : recommendedPlan === 'marketing' ? 'الباقة التسويقية' : 'الباقة التجارية'}
                    </span>
                  </div>
                  <Link href={primaryCreateHref} className="px-4 py-2 rounded-full bg-teal-500 hover:bg-teal-600 text-white text-xs font-black">
                    ابدأ بها الآن ←
                  </Link>
                </div>
              </div>

              {/* Comparison Matrix (#compare) */}
              <div id="compare" className="bg-white dark:bg-[#0b1b29] rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-[#0b2a34] text-white">
                      <tr>
                        <th className="p-4 font-black">الميزة والمواصفات</th>
                        <th className="p-4 text-center font-bold">التجارية (3 أشهر)</th>
                        <th className="p-4 text-center font-bold">التسويقية (6 أشهر)</th>
                        <th className="p-4 text-center font-black text-teal-300">الاحترافية (سنة كاملة)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                      {compareData.map((cat) => (
                        <React.Fragment key={cat.id}>
                          <tr className="bg-slate-50 dark:bg-slate-800/50 font-bold">
                            <td colSpan={4} className="p-3 text-[11px] text-teal-700 dark:text-teal-400">{cat.title}</td>
                          </tr>
                          {cat.features.map(feat => (
                            <tr key={feat.id}>
                              <td className="p-3.5">{feat.name}</td>
                              <td className="p-3.5 text-center">{feat.starter}</td>
                              <td className="p-3.5 text-center">{feat.marketing}</td>
                              <td className="p-3.5 text-center font-bold text-teal-700 dark:text-teal-400">{feat.pro}</td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ================================================================= */}
        {/* 7. PRE-FOOTER BANNER ("حضورك يبدأ من هنا.") Matching Screenshot   */}
        {/* ================================================================= */}
        <section className="py-10 sm:py-14 px-4 sm:px-6 max-w-7xl mx-auto">
          <div className="rounded-[2.25rem] bg-gradient-to-l from-[#e7f6f4] via-[#f2faf9] to-[#dff2ef] dark:from-[#0c2530] dark:to-[#081a24] border border-teal-200/80 dark:border-teal-800/50 px-6 sm:px-12 py-10 sm:py-12 text-center space-y-4 shadow-sm">
            <h2 className="text-2xl sm:text-4xl font-black text-[#0b2a34] dark:text-white">
              حضورك يبدأ من هنا.
            </h2>
            <p className="text-xs sm:text-base text-slate-600 dark:text-slate-300 font-medium max-w-xl mx-auto">
              أنشئ مساحتك الرقمية الآن، واجعل ما تقدمه أقرب إلى عملائك.
            </p>
            <div className="pt-2">
              <Link
                href={primaryCreateHref}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#0d9488] hover:bg-[#0f766e] text-white text-sm font-black shadow-lg shadow-teal-600/20 hover:-translate-y-0.5 transition-all"
              >
                <span>ابدأ الآن</span>
                <ArrowLeft className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* =================================================================== */}
      {/* 8. DARK TEAL FOOTER MATCHING MOCKUP                                 */}
      {/* =================================================================== */}
      <footer className="bg-[#0b2a34] text-slate-200 pt-14 pb-8 px-4 sm:px-6 mt-4">
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 text-right">
            {/* Newsletter / Stay in Touch */}
            <div className="md:col-span-4 space-y-3">
              <div className="text-sm font-black text-white">ابق على تواصل</div>
              <p className="text-xs text-slate-300 leading-relaxed">
                اشترك في النشرة البريدية للحصول على آخر المستجدات وتحديثات المنصة.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newsletterEmail.trim()) {
                    setNewsletterSubscribed(true);
                    setNewsletterEmail('');
                  }
                }}
                className="flex items-center bg-white rounded-xl p-1 gap-1"
              >
                <input
                  type="email"
                  value={newsletterEmail}
                  onChange={e => setNewsletterEmail(e.target.value)}
                  placeholder="أدخل بريدك الإلكتروني"
                  className="flex-1 bg-transparent px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
                />
                <button
                  type="submit"
                  aria-label="إرسال"
                  className="w-9 h-9 rounded-lg bg-[#0d9488] hover:bg-[#0f766e] text-white flex items-center justify-center shrink-0 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </form>
              {newsletterSubscribed && (
                <div className="text-[11px] font-bold text-teal-300">✓ تم تسجيل بريدك بنجاح!</div>
              )}
            </div>

            {/* Quick Links */}
            <div className="md:col-span-2 space-y-3">
              <div className="text-sm font-black text-white">روابط سريعة</div>
              <ul className="space-y-2 text-xs text-slate-300">
                <li>
                  <Link href="/" className="hover:text-teal-300 transition-colors">الرئيسية</Link>
                </li>
                {storeAllowed && (
                  <li>
                    <Link href="/create-store?type=store" className="hover:text-teal-300 transition-colors">إنشاء متجر</Link>
                  </li>
                )}
                {serviceAllowed && (
                  <li>
                    <Link href="/create-store?type=service" className="hover:text-teal-300 transition-colors">إنشاء صفحة مهنية</Link>
                  </li>
                )}
                <li>
                  <Link href="/#pricing" className="hover:text-teal-300 transition-colors">الأسعار</Link>
                </li>
              </ul>
            </div>

            {/* Help & Policies */}
            <div className="md:col-span-3 space-y-3">
              <div className="text-sm font-black text-white">المساعدة</div>
              <ul className="space-y-2 text-xs text-slate-300">
                <li>
                  <button type="button" onClick={() => setActiveInfoModal('faq')} className="hover:text-teal-300 transition-colors">
                    مركز المساعدة والأسئلة الشائعة
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoModal('contact')} className="hover:text-teal-300 transition-colors">
                    تواصل معنا
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoModal('privacy')} className="hover:text-teal-300 transition-colors">
                    سياسة الخصوصية
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setActiveInfoModal('terms')} className="hover:text-teal-300 transition-colors">
                    الشروط والأحكام
                  </button>
                </li>
              </ul>
            </div>

            {/* Brand Summary + Socials */}
            <div className="md:col-span-3 space-y-4">
              <div className="bg-white/95 inline-flex px-3.5 py-2 rounded-2xl">
                <BrandLogo size="sm" href="/" />
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                مساحتك الرقمية لعرض وبيع ما تقدمه بأعلى احترافية.
              </p>
              <div className="text-[11px] text-slate-400 space-y-1">
                <div>{t('footer_branch_name', 'فرع صنعاء / عدن')}</div>
                <div dir="ltr" className="inline-block">{t('footer_phone_1', '+967 779 500 088')}</div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                {[
                  { key: 'footer_social_instagram', icon: Instagram, label: 'Instagram' },
                  { key: 'footer_social_youtube', icon: Youtube, label: 'YouTube' },
                  { key: 'footer_social_x', icon: Twitter, label: 'X' },
                  { key: 'footer_social_facebook', icon: Facebook, label: 'Facebook' },
                ].map(({ key, icon: IconComp, label }) => {
                  const href = t(key, '');
                  if (!href || href === '#') {
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setActiveInfoModal('contact')}
                        aria-label={label}
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-teal-600 text-white flex items-center justify-center transition-colors"
                      >
                        <IconComp className="w-4 h-4" />
                      </button>
                    );
                  }
                  return (
                    <a
                      key={key}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={label}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-teal-600 text-white flex items-center justify-center transition-colors"
                    >
                      <IconComp className="w-4 h-4" />
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-6 pb-8 md:pb-2 pl-0 sm:pl-16 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
            <div>© 2026 سِين SEEN. جميع الحقوق محفوظة.</div>
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => setActiveInfoModal('returns')} className="hover:text-white transition-colors">
                سياسة الاسترداد
              </button>
              <button type="button" onClick={() => setActiveInfoModal('accessibility')} className="hover:text-white transition-colors">
                إمكانية الوصول
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Information Modals (Preserved cleanly) */}
      {activeInfoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn"
          onClick={() => setActiveInfoModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {activeInfoModal === 'terms' && 'الشروط والأحكام'}
                {activeInfoModal === 'privacy' && 'سياسة الخصوصية وحماية البيانات'}
                {activeInfoModal === 'returns' && 'سياسة الاشتراكات والاسترداد'}
                {activeInfoModal === 'accessibility' && 'معايير إمكانية الوصول'}
                {activeInfoModal === 'about' && 'عن منصة سِين (SEEN)'}
                {activeInfoModal === 'contact' && 'التواصل ومركز المساعدة'}
                {activeInfoModal === 'faq' && 'الأسئلة الشائعة'}
              </h3>
              <button
                type="button"
                onClick={() => setActiveInfoModal(null)}
                aria-label="إغلاق"
                className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed space-y-3">
              {activeInfoModal === 'terms' && (
                <p>باستخدامك لمنصة سِين فإنك توافق على إدارة متجرك وصفحتك المهنية بما يتوافق مع الأنظمة المحلية المعمول بها.</p>
              )}
              {activeInfoModal === 'privacy' && (
                <p>تلتزم منصة سِين بحماية بيانات التجار ومقدمي الخدمات والعملاء باستخدام جلسات موقّعة ومشفّرة وعدم مشاركة أي بيانات مع أطراف خارجية.</p>
              )}
              {activeInfoModal === 'returns' && (
                <p>تتوفر فترة تجربة مجانية لمدة 14 يوماً قبل الترقية لأي باقة مدفوعة.</p>
              )}
              {activeInfoModal === 'accessibility' && (
                <p>تدعم واجهات سِين العرض باللغة العربية (RTL) والتنقل المتجاوب على مختلف الأجهزة.</p>
              )}
              {activeInfoModal === 'about' && (
                <p>سِين منصة متكاملة للمتاجر الإلكترونية والصفحات المهنية مع دعم كامل للمحافظ المحلية والعملات المتعددة.</p>
              )}
              {activeInfoModal === 'contact' && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 text-xs font-bold space-y-1.5">
                  <div>الهاتف: <span dir="ltr">{t('footer_phone_1', '+967 779 500 088')}</span></div>
                  <div>واتساب: <span dir="ltr">{t('footer_whatsapp', '+967 779 500 088')}</span></div>
                  <div>البريد: <span dir="ltr">{t('footer_email', 'info@seen.ye')}</span></div>
                  <div>الفرع: {t('footer_branch_name', 'فرع صنعاء')}</div>
                </div>
              )}
              {activeInfoModal === 'faq' && (
                <div className="space-y-2">
                  {[
                    { q: 'ما هي منصة سِين؟', a: 'منصة سحابية متكاملة لإنشاء المتاجر الإلكترونية والصفحات المهنية بسرعة واحترافية.' },
                    { q: 'هل توجد عمولة على المبيعات؟', a: 'لا تفرض منصة سِين أي عمولات خفية على مبيعاتك أو استشاراتك.' },
                    { q: 'هل تدعم الدفع المحلي؟', a: 'نعم، تدعم الكريمي، القطيبي، الشبكة الموحدة، والتحويل والدفع عند الاستلام.' },
                  ].map((item, idx) => (
                    <div key={idx} className="border border-slate-100 dark:border-slate-800 rounded-xl p-3">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                        className="w-full text-right text-xs font-black text-slate-900 dark:text-white flex items-center justify-between"
                      >
                        <span>{item.q}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                      </button>
                      {openFaq === idx && <p className="text-xs text-slate-500 mt-1.5">{item.a}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
              <Link
                href={primaryCreateHref}
                className="px-4 py-2 rounded-full bg-[#0d9488] text-white text-xs font-bold hover:bg-[#0f766e] transition-colors"
              >
                ابدأ الآن
              </Link>
              <button
                type="button"
                onClick={() => setActiveInfoModal(null)}
                className="px-4 py-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
