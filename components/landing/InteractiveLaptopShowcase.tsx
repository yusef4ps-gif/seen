'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Headphones,
  Heart,
  Home,
  LayoutDashboard,
  Lock,
  MessageCircle,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Store as StoreIcon,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  User,
  Users,
  Wallet,
  Watch,
} from 'lucide-react';
import {
  LandingPreviewFocus,
  PinnedShowcaseProfile,
  PlatformOfferingMode,
} from '@/lib/platform-mode';

interface InteractiveLaptopShowcaseProps {
  activeFocus: LandingPreviewFocus;
  platformMode: PlatformOfferingMode;
  onSelectFocus: (focus: LandingPreviewFocus) => void;
  pinnedStore?: PinnedShowcaseProfile | null;
  pinnedService?: PinnedShowcaseProfile | null;
}

type PreviewCurrency = 'SAR' | 'YER' | 'USD';

interface DemoProduct {
  id: string;
  name: string;
  category: 'electronics' | 'accessories' | 'shoes';
  categoryLabel: string;
  priceSAR: number;
  oldPriceSAR?: number;
  badge?: string;
  icon: 'headphones' | 'watch' | 'bag' | 'shoe';
  colorClass: string;
}

const DEMO_PRODUCTS: DemoProduct[] = [
  {
    id: 'p1',
    name: 'سماعة رأس لاسلكية احترافية',
    category: 'electronics',
    categoryLabel: 'إلكترونيات',
    priceSAR: 185,
    oldPriceSAR: 230,
    badge: 'الأكثر مبيعاً',
    icon: 'headphones',
    colorClass: 'from-slate-800 to-slate-900 text-white',
  },
  {
    id: 'p2',
    name: 'ساعة ذكية مقاومة للماء',
    category: 'electronics',
    categoryLabel: 'إلكترونيات',
    priceSAR: 240,
    oldPriceSAR: 290,
    badge: 'عرض خاص',
    icon: 'watch',
    colorClass: 'from-teal-700 to-emerald-900 text-white',
  },
  {
    id: 'p3',
    name: 'حقيبة جلد فاخرة كلاسيكية',
    category: 'accessories',
    categoryLabel: 'إكسسوارات',
    priceSAR: 145,
    icon: 'bag',
    colorClass: 'from-amber-700 to-amber-900 text-white',
  },
  {
    id: 'p4',
    name: 'حذاء رياضي خفيف ومريح',
    category: 'shoes',
    categoryLabel: 'أحذية',
    priceSAR: 165,
    oldPriceSAR: 199,
    badge: 'جديد',
    icon: 'shoe',
    colorClass: 'from-slate-700 to-slate-950 text-white',
  },
];

export default function InteractiveLaptopShowcase({
  activeFocus,
  platformMode,
  onSelectFocus,
  pinnedStore = null,
  pinnedService = null,
}: InteractiveLaptopShowcaseProps) {
  // Sub-perspective inside laptop: customer-facing view vs merchant control dashboard
  const [perspective, setPerspective] = useState<'client' | 'merchant'>('client');
  const activePinned = activeFocus === 'store' ? pinnedStore : pinnedService;
  const showLiveEmbed = perspective === 'client' && Boolean(activePinned?.slug);
  const [isIframeLoaded, setIsIframeLoaded] = useState(false);

  useEffect(() => {
    setIsIframeLoaded(false);
  }, [activeFocus, perspective, activePinned?.slug]);

  // --- Storefront interactive state ---
  const [storeCurrency, setStoreCurrency] = useState<PreviewCurrency>('SAR');
  const [storeCatFilter, setStoreCatFilter] = useState<'all' | 'electronics' | 'accessories' | 'shoes'>('all');
  const [storeSearch, setStoreSearch] = useState('');
  const [wishlistIds, setWishlistIds] = useState<string[]>(['p1']);
  const [cart, setCart] = useState<{ id: string; name: string; priceSAR: number; qty: number }[]>([
    { id: 'p1', name: 'سماعة رأس لاسلكية احترافية', priceSAR: 185, qty: 1 },
  ]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [storeCheckoutSuccess, setStoreCheckoutSuccess] = useState(false);

  // --- Merchant Store dashboard interactive state ---
  const [merchantStoreNav, setMerchantStoreNav] = useState<'overview' | 'orders' | 'products'>('overview');
  const [demoOrders, setDemoOrders] = useState([
    { id: '#SEEN-402', customer: 'سالم العامري', item: 'ساعة ذكية مقاومة للماء', totalSAR: 240, status: 'pending' as 'pending' | 'confirmed' },
    { id: '#SEEN-401', customer: 'أمل الكثيري', item: 'حقيبة جلد فاخرة كلاسيكية', totalSAR: 145, status: 'confirmed' as 'pending' | 'confirmed' },
    { id: '#SEEN-399', customer: 'نواف الشرعبي', item: 'سماعة رأس لاسلكية احترافية', totalSAR: 185, status: 'pending' as 'pending' | 'confirmed' },
  ]);

  // --- Service Profile (Client View) interactive state ---
  const [serviceTab, setServiceTab] = useState<'home' | 'services' | 'about' | 'contact'>('home');
  const [bookingTarget, setBookingTarget] = useState<string | null>(null);
  const [bookingClientName, setBookingClientName] = useState('');
  const [bookingSent, setBookingSent] = useState(false);
  const [downloadedGuide, setDownloadedGuide] = useState(false);

  // --- Merchant Service Dashboard interactive state ---
  const [merchantServiceNav, setMerchantServiceNav] = useState<'overview' | 'bookings' | 'digital'>('overview');
  const [offersStripActive, setOffersStripActive] = useState(true);
  const [demoBookings, setDemoBookings] = useState([
    { id: 'BK-91', client: 'مؤسسة الرواد', service: 'استشارة خطة تسويق 60 د', date: 'غداً • 4:30 عصراً', status: 'pending' as 'pending' | 'confirmed' },
    { id: 'BK-90', client: 'ريم الحداد', service: 'مراجعة المتجر والهوية', date: 'اليوم • 8:00 مساءً', status: 'confirmed' as 'pending' | 'confirmed' },
    { id: 'BK-89', client: 'طارق باوزير', service: 'باقة نمو شهرية', date: 'تم التسليم الرقمي', status: 'pending' as 'pending' | 'confirmed' },
  ]);

  const formatDemoPrice = (sarAmount: number) => {
    if (storeCurrency === 'USD') return `$${Math.round(sarAmount / 3.75)}`;
    if (storeCurrency === 'YER') return `${(sarAmount * 535).toLocaleString()} ر.ي`;
    return `${sarAmount} ر.س`;
  };

  const addToDemoCart = (product: DemoProduct) => {
    setStoreCheckoutSuccess(false);
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id);
      if (existing) {
        return prev.map(i => (i.id === product.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { id: product.id, name: product.name, priceSAR: product.priceSAR, qty: 1 }];
    });
  };

  const filteredProducts = DEMO_PRODUCTS.filter(p => {
    const matchesCat = storeCatFilter === 'all' || p.category === storeCatFilter;
    const matchesSearch = !storeSearch.trim() || p.name.includes(storeSearch.trim());
    return matchesCat && matchesSearch;
  });

  const cartCount = cart.reduce((acc, item) => acc + item.qty, 0);
  const cartTotalSAR = cart.reduce((acc, item) => acc + item.priceSAR * item.qty, 0);

  const toggleWishlist = (id: string) => {
    setWishlistIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const renderProductGraphic = (icon: DemoProduct['icon']) => {
    if (icon === 'headphones') return <Headphones className="w-8 h-8" />;
    if (icon === 'watch') return <Watch className="w-8 h-8" />;
    if (icon === 'bag') return <ShoppingBag className="w-8 h-8" />;
    return <Tag className="w-8 h-8" />;
  };

  return (
    <div className="mt-10 sm:mt-12 space-y-5">
      {/* Control Header Directing the Visitor */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-white/90 dark:bg-slateDark-900/90 border border-teal-500/20 rounded-3xl p-4 sm:px-6 shadow-sm">
        <div className="flex items-center gap-3 text-right">
          <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              {activeFocus === 'service'
                ? 'معاينة حية وتفاعلية: الصفحة المهنية (للعملاء ولك كتاجر ومقدم خدمة)'
                : 'معاينة حية وتفاعلية: المتجر الإلكتروني الكامل (واجهة التسوق ولوحة الإدارة)'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              جرّب الضغط داخل شاشة اللابتوب والتبديل بين واجهة عملائك ولوحة التحكم الخاصة بك
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 shrink-0">
          {platformMode === 'both' && (
            <div className="flex items-center p-1 rounded-2xl bg-slate-100 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-800">
              <button
                type="button"
                onClick={() => onSelectFocus('service')}
                className={`px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeFocus === 'service'
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>الصفحة المهنية</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectFocus('store')}
                className={`px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeFocus === 'store'
                    ? 'bg-[#0f2b48] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <StoreIcon className="w-3.5 h-3.5" />
                <span>المتجر الإلكتروني</span>
              </button>
            </div>
          )}

          {/* Perspective Toggle: Customer vs Merchant */}
          <div className="flex items-center p-1 rounded-2xl bg-teal-50/90 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/60">
            <button
              type="button"
              onClick={() => setPerspective('client')}
              className={`px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1.5 ${
                perspective === 'client'
                  ? 'bg-white dark:bg-slateDark-800 text-teal-700 dark:text-teal-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>{activeFocus === 'service' ? 'كيف تظهر لعملائك' : 'واجهة المتجر للعملاء'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPerspective('merchant')}
              className={`px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1.5 ${
                perspective === 'merchant'
                  ? 'bg-white dark:bg-slateDark-800 text-teal-700 dark:text-teal-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>{activeFocus === 'service' ? 'لوحة تحكمك كتاجر' : 'لوحة إدارة التاجر'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* LAPTOP HARDWARE MOCKUP SHELL                                          */}
      {/* ===================================================================== */}
      <div className="max-w-5xl mx-auto">
        {/* Top Lid / Bezel */}
        <div className="relative rounded-t-[26px] sm:rounded-t-[32px] bg-[#161c24] p-2.5 sm:p-4 shadow-[0_30px_80px_-20px_rgba(11,42,52,0.38)] border border-slate-700/70">
          {/* Webcam notch dot */}
          <div className="hidden sm:flex items-center justify-center pb-2.5">
            <div className="w-16 h-1.5 rounded-full bg-slate-800 flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-teal-400/70" />
            </div>
          </div>

          {/* Interactive Browser Viewport Inside Laptop Screen */}
          <div className="rounded-2xl overflow-hidden bg-slate-50 dark:bg-[#07131d] border border-slate-700/40 shadow-inner min-h-[520px] flex flex-col">
            {/* Browser URL Chrome Bar */}
            <div className="bg-slate-200/90 dark:bg-[#0c1b29] px-3 sm:px-4 py-2 flex items-center justify-between gap-2 border-b border-slate-300/80 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </div>

              <div
                dir="ltr"
                className="flex-1 max-w-md mx-auto bg-white dark:bg-[#07111a] border border-slate-300/70 dark:border-slate-700/80 rounded-full px-3 py-1 text-[10px] sm:text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 truncate"
              >
                <Lock className="w-3 h-3 text-teal-600 shrink-0" />
                <span>
                  {activePinned?.slug
                    ? perspective === 'client'
                      ? `seens.net/store/${activePinned.slug}`
                      : `seens.net/merchant/${activePinned.slug} (محاكاة)`
                    : activeFocus === 'service'
                      ? perspective === 'client'
                        ? 'seens.net/store/ahmed-consultant'
                        : 'seens.net/merchant/ahmed-consultant'
                      : perspective === 'client'
                        ? 'seens.net/store/modern-shop'
                        : 'seens.net/merchant/modern-shop'}
                </span>
              </div>

              <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                {activePinned?.slug && perspective === 'client' && (
                  <Link
                    href={`/store/${activePinned.slug}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-slateDark-900 border border-slate-300 dark:border-slate-700 hover:border-teal-500 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors"
                  >
                    <span>فتح</span>
                    <ExternalLink className="w-3 h-3 text-teal-600" />
                  </Link>
                )}
                <Link
                  href={activeFocus === 'service' ? '/create-store?type=service' : '/create-store?type=store'}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold transition-colors shrink-0"
                >
                  <span>{activeFocus === 'service' ? 'أنشئ مثلها' : 'أنشئ متجرك'}</span>
                  <ArrowLeft className="w-3 h-3" />
                </Link>
              </div>
            </div>

            {/* =============================================================== */}
            {/* LIVE PINNED STOREFRONT / SERVICE PROFILE IFRAME VIEW            */}
            {/* =============================================================== */}
            {showLiveEmbed && activePinned && (
              <div className="flex-1 flex flex-col bg-white dark:bg-[#081520] relative">
                <div className="bg-[#eaf6f4] dark:bg-teal-950/60 border-b border-teal-200/80 dark:border-teal-800/50 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-teal-800 dark:text-teal-200 flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    <span>معاينة حية ومباشرة من: {activePinned.name}</span>
                  </span>
                  <Link
                    href={`/store/${activePinned.slug}`}
                    target="_blank"
                    className="text-[10px] font-black text-teal-700 dark:text-teal-300 hover:underline shrink-0 flex items-center gap-1"
                  >
                    <span>عرض بملء الشاشة</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>

                <div className="relative flex-1 min-h-[540px] sm:min-h-[580px]">
                  {!isIframeLoaded && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50 dark:bg-[#081520] gap-2.5 z-10 pointer-events-none">
                      <Sparkles className="w-6 h-6 text-teal-600 animate-spin" />
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        جاري تحميل الصفحة الحية لـ {activePinned.name}...
                      </span>
                    </div>
                  )}
                  <iframe
                    key={activePinned.slug}
                    src={`/store/${activePinned.slug}?embed=1`}
                    title={activePinned.name}
                    onLoad={() => setIsIframeLoaded(true)}
                    className="w-full h-[540px] sm:h-[580px] border-0 bg-white dark:bg-[#081520]"
                  />
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SCREEN 1: E-COMMERCE STORE -> FALLBACK CLIENT STOREFRONT VIEW   */}
            {/* =============================================================== */}
            {!showLiveEmbed && activeFocus === 'store' && perspective === 'client' && (
              <div className="flex-1 flex flex-col bg-slate-50 dark:bg-[#081520] text-right relative">
                {/* Offers Strip */}
                <div className="bg-[#0b2a34] text-white text-[10px] sm:text-xs font-bold py-1.5 px-3 sm:px-4 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 leading-snug">
                    <Sparkles className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                    <span>خصم نهاية الأسبوع 15% بكود SEEN15 • توصيل سريع للمحافظات</span>
                  </span>
                  <span className="hidden sm:inline text-teal-300 font-mono shrink-0">24/7</span>
                </div>

                {/* Store Header */}
                <div className="bg-white dark:bg-[#0b1b29] border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center font-black shadow-sm">
                      <StoreIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">متجرك الإلكتروني</div>
                      <div className="text-[10px] text-teal-600 dark:text-teal-400 font-bold">منتجات مميزة بجودة عالية</div>
                    </div>
                  </div>

                  {/* Interactive Search inside laptop */}
                  <div className="relative flex-1 min-w-[160px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={storeSearch}
                      onChange={e => setStoreSearch(e.target.value)}
                      placeholder="ابحث عن منتج (سماعة، ساعة، حذاء)..."
                      className="w-full pr-8 pl-3 py-1.5 text-[11px] rounded-full bg-slate-100 dark:bg-slateDark-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white outline-none focus:border-teal-500"
                    />
                  </div>

                  {/* Currency + Live Interactive Cart Button */}
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="عملة المتجر"
                      value={storeCurrency}
                      onChange={e => setStoreCurrency(e.target.value as PreviewCurrency)}
                      className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-slate-100 dark:bg-slateDark-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                    >
                      <option value="SAR">ر.س</option>
                      <option value="YER">ر.ي</option>
                      <option value="USD">$</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setIsCartOpen(!isCartOpen)}
                      className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors shadow-sm"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>السلة ({cartCount})</span>
                    </button>
                  </div>
                </div>

                {/* Hero Mini Banner + Categories */}
                <div className="p-4 sm:p-5 space-y-4 flex-1">
                  <div className="rounded-2xl bg-gradient-to-l from-[#eef8f7] via-white to-[#dff3f0] dark:from-[#0f2b3a] dark:to-[#09202a] border border-teal-200/70 dark:border-teal-800/40 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="space-y-1.5 text-right">
                      <span className="inline-block text-[10px] font-black px-2.5 py-0.5 rounded-full bg-teal-600/10 text-teal-700 dark:text-teal-300">
                        تشكيلة 2026 الحصرية
                      </span>
                      <h4 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                        منتجات مميزة بجودة عالية وتوصيل فوري
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        جرّب تصفية الأقسام أو إضافة أي منتج إلى السلة وتغيير العملة مباشرة
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { id: 'all', label: 'الكل' },
                        { id: 'electronics', label: 'إلكترونيات' },
                        { id: 'accessories', label: 'إكسسوارات' },
                        { id: 'shoes', label: 'أحذية' },
                      ].map(cat => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setStoreCatFilter(cat.id as any)}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                            storeCatFilter === cat.id
                              ? 'bg-teal-600 text-white shadow-sm'
                              : 'bg-white dark:bg-slateDark-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-teal-400'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Interactive Products Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {filteredProducts.map(prod => {
                      const isWished = wishlistIds.includes(prod.id);
                      const inCartQty = cart.find(i => i.id === prod.id)?.qty || 0;
                      return (
                        <div
                          key={prod.id}
                          className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-3 flex flex-col justify-between gap-2.5 hover:border-teal-500/60 transition-all shadow-sm"
                        >
                          <div>
                            <div className={`h-24 rounded-xl bg-gradient-to-br ${prod.colorClass} relative flex items-center justify-center mb-2.5`}>
                              {renderProductGraphic(prod.icon)}
                              {prod.badge && (
                                <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-white/95 text-slate-900 text-[9px] font-black">
                                  {prod.badge}
                                </span>
                              )}
                              <button
                                type="button"
                                aria-label="إضافة للمفضلة"
                                onClick={() => toggleWishlist(prod.id)}
                                className="absolute top-2 left-2 w-6 h-6 rounded-full bg-white/90 text-rose-500 flex items-center justify-center hover:scale-110 transition-transform"
                              >
                                <Heart className={`w-3.5 h-3.5 ${isWished ? 'fill-rose-500' : ''}`} />
                              </button>
                            </div>
                            <div className="text-[10px] text-teal-600 dark:text-teal-400 font-bold">{prod.categoryLabel}</div>
                            <div className="text-xs font-black text-slate-900 dark:text-white leading-snug mt-0.5">{prod.name}</div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-sm font-black text-teal-700 dark:text-teal-400">
                                {formatDemoPrice(prod.priceSAR)}
                              </span>
                              {prod.oldPriceSAR && (
                                <span className="text-[10px] text-slate-400 line-through">
                                  {formatDemoPrice(prod.oldPriceSAR)}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => addToDemoCart(prod)}
                              className="w-full py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{inCartQty > 0 ? `أضف للسلة (${inCartQty})` : 'أضف للسلة'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Slide-over Interactive Cart Drawer Inside Laptop */}
                {isCartOpen && (
                  <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px] flex justify-end z-20 animate-fadeIn">
                    <div className="w-full max-w-xs bg-white dark:bg-[#0b1b29] h-full p-4 flex flex-col justify-between border-r border-slate-200 dark:border-slate-800 shadow-2xl">
                      <div className="space-y-3 overflow-y-auto">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                          <span className="text-sm font-black text-slate-900 dark:text-white">سلة التسوق ({cartCount})</span>
                          <button
                            type="button"
                            onClick={() => setIsCartOpen(false)}
                            className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          >
                            إغلاق ✕
                          </button>
                        </div>

                        {cart.length === 0 ? (
                          <div className="text-center py-8 text-xs text-slate-400">السلة فارغة — أضف منتجاً لتجربة الشراء</div>
                        ) : (
                          cart.map(item => (
                            <div
                              key={item.id}
                              className="p-2.5 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                            >
                              <div>
                                <div className="text-[11px] font-black text-slate-900 dark:text-white">{item.name}</div>
                                <div className="text-[10px] text-teal-600 font-bold">
                                  {item.qty} × {formatDemoPrice(item.priceSAR)}
                                </div>
                              </div>
                              <button
                                type="button"
                                aria-label="حذف"
                                onClick={() => setCart(prev => prev.filter(x => x.id !== item.id))}
                                className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 rounded-lg"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-black text-slate-900 dark:text-white">
                          <span>الإجمالي:</span>
                          <span className="text-teal-600">{formatDemoPrice(cartTotalSAR)}</span>
                        </div>
                        {storeCheckoutSuccess ? (
                          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold text-center">
                            ✓ تم إرسال طلب تجريبي بنجاح مع الدفع المحلي
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={cart.length === 0}
                            onClick={() => setStoreCheckoutSuccess(true)}
                            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black disabled:opacity-50"
                          >
                            إتمام الطلب عبر واتساب / المحافظ
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* =============================================================== */}
            {/* SCREEN 2: E-COMMERCE STORE -> MERCHANT DASHBOARD VIEW           */}
            {/* =============================================================== */}
            {activeFocus === 'store' && perspective === 'merchant' && (
              <div className="flex-1 flex bg-slate-50 dark:bg-[#081520] text-right">
                {/* Permanent Side Navigation inside Laptop */}
                <aside className="w-40 sm:w-52 bg-[#0b2a34] text-slate-200 p-3 space-y-1.5 shrink-0 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="px-2.5 py-2 mb-2 border-b border-white/10">
                      <div className="text-xs font-black text-white truncate">
                        {pinnedStore?.name || 'لوحة تحكم المتجر'}
                      </div>
                      <div className="text-[10px] text-teal-300">محاكاة تفاعلية آمنة للتاجر</div>
                    </div>
                    {[
                      { id: 'overview', label: 'نظرة عامة والتقارير', icon: LayoutDashboard },
                      { id: 'orders', label: 'الطلبات والشحن', icon: Truck },
                      { id: 'products', label: 'المنتجات والمخزون', icon: Package },
                    ].map(tab => {
                      const Icon = tab.icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setMerchantStoreNav(tab.id as any)}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[11px] font-bold transition-all ${
                            merchantStoreNav === tab.id
                              ? 'bg-teal-600 text-white shadow-sm'
                              : 'text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-[10px] text-teal-200">
                    <div className="font-black">المحافظ المحلية مفعلة</div>
                    <div className="text-slate-300 mt-0.5">الكريمي • القطيبي • الموحدة</div>
                  </div>
                </aside>

                {/* Main Merchant Content Area */}
                <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 font-bold">مبيعات الشهر</div>
                      <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5">14,850 ر.س</div>
                      <div className="text-[10px] text-emerald-600 font-bold mt-0.5">+24% مقارنة بالشهر الماضي</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 font-bold">طلبات بانتظار التأكيد</div>
                      <div className="text-base sm:text-lg font-black text-teal-600 mt-0.5">
                        {demoOrders.filter(o => o.status === 'pending').length} طلبات
                      </div>
                      <div className="text-[10px] text-slate-400 font-bold mt-0.5">اضغط تأكيد بالأسفل للتجربة</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 col-span-2 sm:col-span-1">
                      <div className="text-[10px] text-slate-500 font-bold">المنتجات المعروضة</div>
                      <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5">
                        {(pinnedStore?.sampleItems?.length || DEMO_PRODUCTS.length)} منتجات
                      </div>
                      <div className="text-[10px] text-teal-600 font-bold mt-0.5">محاكاة العرض والإدارة</div>
                    </div>
                  </div>

                  {merchantStoreNav === 'products' ? (
                    <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                      <div className="text-xs font-black text-slate-900 dark:text-white">
                        {pinnedStore?.sampleItems?.length
                          ? `منتجات متجر ${pinnedStore.name} (عرض محاكاة)`
                          : 'المخزون والمنتجات الحالية'}
                      </div>
                      {(pinnedStore?.sampleItems?.length
                        ? pinnedStore.sampleItems.map((p) => ({
                            id: p.id,
                            name: p.name,
                            priceLabel: `${p.price} ${pinnedStore.baseCurrency === 'USD' ? '$' : pinnedStore.baseCurrency === 'YER_ADEN' || pinnedStore.baseCurrency === 'YER_SANAA' ? 'ر.ي' : 'ر.س'}`,
                          }))
                        : DEMO_PRODUCTS.map((p) => ({
                            id: p.id,
                            name: p.name,
                            priceLabel: formatDemoPrice(p.priceSAR),
                          }))
                      ).map((p) => (
                        <div key={p.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slateDark-950 text-xs">
                          <span className="font-bold text-slate-800 dark:text-slate-100">{p.name}</span>
                          <span className="font-black text-teal-600">{p.priceLabel}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-900 dark:text-white">الطلبات الواردة لمتجرك (تفاعلية)</span>
                        <span className="text-[10px] font-bold text-teal-600 bg-teal-50 dark:bg-teal-950 px-2.5 py-0.5 rounded-full">
                          مزامنة فورية
                        </span>
                      </div>

                      <div className="space-y-2">
                        {demoOrders.map(order => (
                          <div
                            key={order.id}
                            className="p-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-xs font-black text-slate-900 dark:text-white">
                                {order.id} — {order.customer}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {order.item} • <span className="text-teal-600 font-bold">{order.totalSAR} ر.س</span>
                              </div>
                            </div>
                            {order.status === 'confirmed' ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>تم التأكيد والشحن</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setDemoOrders(prev =>
                                    prev.map(o => (o.id === order.id ? { ...o, status: 'confirmed' } : o))
                                  )
                                }
                                className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold transition-colors"
                              >
                                تأكيد الطلب الآن ✓
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SCREEN 3: PROFESSIONAL PAGE -> FALLBACK CLIENT / VISITOR VIEW   */}
            {/* =============================================================== */}
            {!showLiveEmbed && activeFocus === 'service' && perspective === 'client' && (
              <div className="flex-1 flex flex-col bg-slate-50 dark:bg-[#081520] text-right">
                {/* Live Notice Bar */}
                {offersStripActive && (
                  <div className="bg-teal-700 text-white text-[10px] sm:text-xs font-bold py-1.5 px-4 flex items-center justify-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>مرحباً بكم | متاح حجز الاستشارات والخدمات المهنية مباشرة عبر المنصة والواتساب</span>
                  </div>
                )}

                {/* Authentic SEEN Professional Hero Cover Banner */}
                <div className="bg-gradient-to-l from-[#0b2a34] via-[#0e4252] to-[#0d6e6e] text-white p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 border-2 border-teal-300/60 flex items-center justify-center shrink-0 shadow-lg">
                        <User className="w-9 h-9 text-teal-100" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-lg sm:text-xl font-black">أحمد محمد</h4>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>بروفايل معتمد وموثق</span>
                          </span>
                        </div>
                        <p className="text-xs text-teal-100 font-bold">مستشار تسويق رقمي وتطوير الأعمال</p>
                        <div className="flex flex-wrap gap-2 pt-1 text-[10px] text-white/90">
                          <span className="px-2 py-0.5 rounded-full bg-white/10">خبرة +8 سنوات</span>
                          <span className="px-2 py-0.5 rounded-full bg-white/10">+120 جلسة استشارية</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setServiceTab('services');
                          setBookingTarget('استشارة تسويقية استراتيجية');
                          setBookingSent(false);
                        }}
                        className="px-4 py-2 rounded-xl bg-white text-[#0b2a34] text-xs font-black shadow-md hover:bg-teal-50 transition-colors"
                      >
                        طلب خدمة / حجز موعد
                      </button>
                      <button
                        type="button"
                        onClick={() => setServiceTab('contact')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500/25 border border-emerald-300/40 text-white text-xs font-bold hover:bg-emerald-500/35 transition-colors flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>تواصل مباشر</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Horizontal Profile Tabs */}
                <div className="bg-white dark:bg-[#0b1b29] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-2 flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {[
                    { id: 'home', label: 'الرئيسية' },
                    { id: 'services', label: 'خدماتي وباقاتي' },
                    { id: 'about', label: 'نبذة والسيرة المهنية' },
                    { id: 'contact', label: 'تواصل وحجز' },
                  ].map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setServiceTab(tab.id as any)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all ${
                        serviceTab === tab.id
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Profile Interactive Body */}
                <div className="p-4 sm:p-5 space-y-4 flex-1">
                  {serviceTab === 'about' ? (
                    <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                        <Award className="w-4 h-4 text-teal-600" />
                        <span>الخبرات والاعتمادات الرسمية</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        أساعد أصحاب المشاريع والمتاجر على مضاعفة مبيعاتهم عبر استراتيجيات الإعلان الرقمي، بناء مسارات التحويل، وتقديم جلسات استشارية عملية خطوة بخطوة.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] font-bold">
                        <div className="p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300">✓ مستشار تسويق وبناء علامات تجارية</div>
                        <div className="p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300">✓ مكتبة ملفات رقمية فورية</div>
                        <div className="p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300">✓ دفع واستلام فوري عبر المنصة</div>
                      </div>
                    </div>
                  ) : serviceTab === 'contact' ? (
                    <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="text-sm font-black text-slate-900 dark:text-white">تواصل مع المستشار واحجز جلستك</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slate-800">
                          <div className="font-bold text-slate-500">ساعات الاستقبال</div>
                          <div className="font-black text-slate-900 dark:text-white mt-0.5">السبت – الخميس | 9 صباحاً – 9 مساءً</div>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slate-800">
                          <div className="font-bold text-slate-500">قنوات الرد السريع</div>
                          <div className="font-black text-teal-600 mt-0.5">رسائل المنصة + واتساب مباشر</div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {/* Card 1: Consultation */}
                      <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 text-[10px] font-bold">
                            <Calendar className="w-3 h-3" />
                            <span>جلسة استشارة • 60 دقيقة</span>
                          </span>
                          <h5 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">استشارة تسويقية استراتيجية</h5>
                          <p className="text-[11px] text-slate-500 leading-relaxed">تحليل خطتك الحالية وخارطة طريق واضحة لزيادة العملاء.</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-sm font-black text-teal-600">99 ر.س</span>
                          <button
                            type="button"
                            onClick={() => {
                              setBookingTarget('استشارة تسويقية استراتيجية');
                              setBookingSent(false);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold"
                          >
                            احجز الآن
                          </button>
                        </div>
                      </div>

                      {/* Card 2: Digital PDF Download */}
                      <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            <FileText className="w-3 h-3" />
                            <span>منتج رقمي مرفق PDF</span>
                          </span>
                          <h5 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">دليل توليد العملاء المحتملين</h5>
                          <p className="text-[11px] text-slate-500 leading-relaxed">خطوات عملية وقوالب جاهزة يفتحها العميل من حسابه مباشرة.</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-sm font-black text-emerald-600">مجاناً</span>
                          <button
                            type="button"
                            onClick={() => setDownloadedGuide(true)}
                            className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>{downloadedGuide ? 'تم الفتح ✓' : 'معاينة الدليل'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Card 3: Retainer Package */}
                      <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-50 dark:bg-brand-950 text-brand-700 dark:text-brand-300 text-[10px] font-bold">
                            <Briefcase className="w-3 h-3" />
                            <span>باقة شهرية متكاملة</span>
                          </span>
                          <h5 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">إدارة الحملات والمبيعات</h5>
                          <p className="text-[11px] text-slate-500 leading-relaxed">إدارة شاملة للإعلانات وتقارير أداء أسبوعية للعميل.</p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-sm font-black text-teal-600">350 ر.س</span>
                          <button
                            type="button"
                            onClick={() => {
                              setBookingTarget('إدارة الحملات والمبيعات');
                              setBookingSent(false);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold"
                          >
                            طلب الباقة
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Interactive Inline Booking Modal / Card inside Laptop */}
                  {bookingTarget && (
                    <div className="rounded-2xl bg-teal-50 dark:bg-teal-950/60 border border-teal-300 dark:border-teal-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {bookingSent ? (
                        <div className="flex items-center justify-between w-full gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <span>✓ تم استلام طلبك لـ «{bookingTarget}» — سيتم إشعار التاجر والعميل فوراً!</span>
                          <button type="button" onClick={() => setBookingTarget(null)} className="underline">إغلاق</button>
                        </div>
                      ) : (
                        <>
                          <div className="text-xs font-black text-slate-800 dark:text-white">
                            طلب حجز سريع: <span className="text-teal-700 dark:text-teal-300">{bookingTarget}</span>
                          </div>
                          <div className="flex items-center gap-2 flex-1 max-w-md">
                            <input
                              type="text"
                              value={bookingClientName}
                              onChange={e => setBookingClientName(e.target.value)}
                              placeholder="اسمك الكريم لتأكيد الطلب التجريبي..."
                              className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#081520] border border-teal-200 dark:border-teal-800 text-[11px] outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setBookingSent(true)}
                              className="px-3.5 py-1.5 rounded-xl bg-teal-600 text-white text-[11px] font-bold shrink-0"
                            >
                              تأكيد الحجز
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SCREEN 4: PROFESSIONAL PAGE -> MERCHANT / PROVIDER DASHBOARD    */}
            {/* =============================================================== */}
            {activeFocus === 'service' && perspective === 'merchant' && (
              <div className="flex-1 flex bg-slate-50 dark:bg-[#081520] text-right">
                {/* Permanent Dark Sidebar Mirroring Seen Service Merchant Portal */}
                <aside className="w-40 sm:w-52 bg-[#0b2a34] text-slate-200 p-3 space-y-1.5 shrink-0 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="px-2.5 py-2 mb-2 border-b border-white/10">
                      <div className="text-xs font-black text-white truncate">
                        {pinnedService?.name || 'أحمد محمد'}
                      </div>
                      <div className="text-[10px] text-teal-300">محاكاة تفاعلية آمنة لمقدم الخدمة</div>
                    </div>
                    {[
                      { id: 'overview', label: 'نظرة عامة والتحليلات', icon: LayoutDashboard },
                      { id: 'bookings', label: 'حجوزات وطلبات العملاء', icon: Calendar },
                      { id: 'digital', label: 'المكتبة الرقمية والشريط', icon: FileText },
                    ].map(tab => {
                      const Icon = tab.icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setMerchantServiceNav(tab.id as any)}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[11px] font-bold transition-all ${
                            merchantServiceNav === tab.id
                              ? 'bg-teal-600 text-white shadow-sm'
                              : 'text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <div className="text-[10px] font-bold text-slate-300">شريط العروض بأعلى الصفحة</div>
                    <button
                      type="button"
                      onClick={() => setOffersStripActive(v => !v)}
                      className={`w-full py-1 rounded-lg text-[10px] font-black transition-colors ${
                        offersStripActive ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {offersStripActive ? 'شريط العروض: ظاهر ✓' : 'شريط العروض: مخفي'}
                    </button>
                  </div>
                </aside>

                {/* Main Provider Workspace */}
                <div className="flex-1 p-4 sm:p-5 space-y-4 overflow-y-auto">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 font-bold">الحجوزات والاستشارات</div>
                      <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5">
                        {demoBookings.filter(b => b.status === 'confirmed').length} مؤكدة / {demoBookings.length} إجمالي
                      </div>
                      <div className="text-[10px] text-teal-600 font-bold mt-0.5">تصل إشعاراتها فوراً</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 font-bold">تحميلات المنتجات الرقمية</div>
                      <div className="text-base sm:text-lg font-black text-emerald-600 mt-0.5">86 عميل</div>
                      <div className="text-[10px] text-slate-400 font-bold mt-0.5">صلاحية وصول محمية بالمدة</div>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 col-span-2 sm:col-span-1">
                      <div className="text-[10px] text-slate-500 font-bold">شريط التنبيه لعملائك</div>
                      <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-0.5">
                        {offersStripActive ? 'مفعل في الواجهة ✓' : 'مغلق'}
                      </div>
                      <div className="text-[10px] text-teal-600 font-bold mt-0.5">تحكم فوري من القائمة الجانبية</div>
                    </div>
                  </div>

                  {merchantServiceNav === 'digital' ? (
                    <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="text-xs font-black text-slate-900 dark:text-white">المكتبة الرقمية وصلاحيات وصول العملاء</div>
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-black text-slate-900 dark:text-white">دليل توليد العملاء المحتملين (PDF)</div>
                          <div className="text-[10px] text-slate-500">يظهر تلقائياً في حساب العميل عند إتمام الطلب أو التفعيل</div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 font-bold text-[10px]">
                          وصول دائم
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-black text-slate-900 dark:text-white">حقيبة قوالب الحملات الإعلانية (ZIP)</div>
                          <div className="text-[10px] text-slate-500">مرتبط باشتراك العميل الشهري وتنتهي صلاحيته تلقائياً</div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                          30 يوم
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-white dark:bg-[#0d1f2d] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-slate-900 dark:text-white">حجوزات العملاء والطلبات الخاصة</span>
                        <span className="text-[10px] text-slate-400">اضغط اعتماد لتجربة إدارة الطلب</span>
                      </div>
                      <div className="space-y-2">
                        {demoBookings.map(bk => (
                          <div
                            key={bk.id}
                            className="p-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-xs font-black text-slate-900 dark:text-white">
                                {bk.client} — {bk.service}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                                <Clock className="w-3 h-3 text-teal-600" />
                                <span>{bk.date}</span>
                              </div>
                            </div>
                            {bk.status === 'confirmed' ? (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>تم تأكيد الموعد</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setDemoBookings(prev =>
                                    prev.map(x => (x.id === bk.id ? { ...x, status: 'confirmed' } : x))
                                  )
                                }
                                className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold"
                              >
                                اعتماد الموعد والملف ✓
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Laptop Hinge & Lower Metallic Base */}
        <div className="mx-auto w-[96%] h-3.5 bg-gradient-to-b from-slate-300 to-slate-400 dark:from-slate-600 dark:to-slate-800 rounded-b-xl relative shadow-md flex items-center justify-center">
          <div className="w-24 h-1.5 rounded-b-lg bg-slate-500/60 dark:bg-slate-900/70 -mt-1.5" />
        </div>
        <div className="mx-auto w-[86%] h-2 bg-slate-900/10 dark:bg-black/40 rounded-full blur-[3px]" />
      </div>
    </div>
  );
}
