'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  LayoutDashboard,
  FolderDown,
  CalendarCheck,
  ShoppingBag,
  MessageSquare,
  UserCog,
  Globe,
  LogOut,
  Menu,
  X,
  Bell,
  Lock,
  Eye,
  EyeOff,
  Download,
  FileText,
  Send,
  Sparkles,
  Package,
  Briefcase,
  ArrowRight,
  CheckCircle2,
  Upload,
  Trash2,
  User,
  ExternalLink,
  MessageCircle,
  BookOpen,
} from 'lucide-react';
import {
  getCurrentCustomerAction,
  getCustomerProfileAction,
  updateCustomerProfileAction,
  logoutCustomerAction,
  changeCustomerPasswordAction,
  recordCustomerVisitAction,
} from '@/app/actions/customer-auth';
import {
  getMyCustomerMessagesAction,
  markCustomerMessagesReadAction,
  sendCustomerReplyAction,
  CustomerThreadMessage,
} from '@/app/actions/customer-messages';
import { getStoreBySlugAction, getProductsByStoreAction } from '@/app/actions/store';
import { getCustomerOrdersAction } from '@/app/actions/order';
import { formatCurrency, convertCurrency } from '@/lib/currency-engine';
import { resolveStorePalette } from '@/lib/theme-colors';
import {
  classifyCustomerOrderItem,
  getDigitalFileBadge,
  CustomerPortalOrderItem,
} from '@/lib/customer-portal-utils';
import CustomerAuthModal from '@/components/CustomerAuthModal';
import { formatWhatsAppUrl } from '@/components/WhatsAppSupportButton';

type PortalTab = 'overview' | 'library' | 'consultations' | 'orders' | 'messages' | 'settings';

function normalizeTabParam(tab: string | null): PortalTab {
  if (tab === 'overview') return 'overview';
  if (tab === 'library' || tab === 'downloads' || tab === 'files') return 'library';
  if (tab === 'consultations' || tab === 'bookings') return 'consultations';
  if (tab === 'orders' || tab === 'purchases') return 'orders';
  if (tab === 'messages') return 'messages';
  if (tab === 'settings' || tab === 'profile') return 'settings';
  return 'overview';
}

export default function CustomerAccountPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const slug = params.slug as string;

  const tabParam = searchParams.get('tab');
  const detailParam = searchParams.get('detail');

  const [store, setStore] = useState<any>(null);
  const [customer, setCustomer] = useState<any>(null);
  const [profileMeta, setProfileMeta] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [storeProducts, setStoreProducts] = useState<any[]>([]);
  const [messages, setMessages] = useState<CustomerThreadMessage[]>([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<PortalTab>(() => normalizeTabParam(tabParam));
  const [selectedDigitalId, setSelectedDigitalId] = useState<string | null>(detailParam);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Profile Edit State
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileAvatar, setProfileAvatar] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Password Change State
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');
  const [isChangingPass, setIsChangingPass] = useState(false);

  const hydratePortalForCustomer = async (s: any, cust: any) => {
    setCustomer(cust);
    setProfileName(cust.name || '');
    setProfilePhone(cust.phone || '');
    setProfileEmail(cust.email || '');

    const [ords, prods, msgRes, profRes] = await Promise.all([
      getCustomerOrdersAction(s.id, cust.customerId, 'id', cust.phone || undefined),
      getProductsByStoreAction(s.id).catch(() => []),
      getMyCustomerMessagesAction(s.id),
      getCustomerProfileAction(s.id).catch(() => null),
      recordCustomerVisitAction(s.id).catch(() => null),
    ]);

    setOrders(ords || []);
    setStoreProducts(prods || []);

    if (msgRes?.success) {
      setMessages(msgRes.messages || []);
      setUnreadMessagesCount(msgRes.unreadCount || 0);
    }

    if (profRes?.success && profRes.profile) {
      setProfileMeta(profRes.profile);
      setProfileName(profRes.profile.name || cust.name || '');
      setProfilePhone(profRes.profile.phone || '');
      setProfileEmail(profRes.profile.email || '');
      setProfileAvatar(profRes.profile.avatarUrl || null);
    }
  };

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      const s = await getStoreBySlugAction(slug);
      if (!s) {
        router.push('/');
        return;
      }
      setStore(s);

      const cust = await getCurrentCustomerAction();
      if (!cust || cust.storeId !== s.id) {
        setCustomer(null);
        setLoading(false);
        return;
      }

      await hydratePortalForCustomer(s, cust);
      setLoading(false);
    }
    loadData();
  }, [slug, router]);

  useEffect(() => {
    if (tabParam) {
      setActiveTab(normalizeTabParam(tabParam));
    }
    if (detailParam) {
      setSelectedDigitalId(detailParam);
    }
  }, [tabParam, detailParam]);

  useEffect(() => {
    if (activeTab === 'messages' && store?.id && unreadMessagesCount > 0) {
      markCustomerMessagesReadAction(store.id).then((res) => {
        if (res.success) setUnreadMessagesCount(0);
      });
    }
  }, [activeTab, store?.id, unreadMessagesCount]);

  // Parse store theme & scrollbar variables cleanly so portal matches merchant branding
  const parsedThemeConfig = React.useMemo(() => {
    if (!store?.themeConfig) return {};
    try {
      return typeof store.themeConfig === 'string' ? JSON.parse(store.themeConfig) : store.themeConfig;
    } catch {
      return {};
    }
  }, [store?.themeConfig]);

  const primaryColor = parsedThemeConfig?.colors?.primary || store?.primaryColor || '#0d9488';
  const secondaryColor = parsedThemeConfig?.colors?.secondary || '#0f172a';
  const palette = React.useMemo(
    () =>
      resolveStorePalette(
        { ...(parsedThemeConfig?.colors || {}), primary: primaryColor, secondary: secondaryColor },
        primaryColor
      ),
    [parsedThemeConfig?.colors, primaryColor, secondaryColor]
  );

  useEffect(() => {
    if (typeof document === 'undefined' || !store) return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--seen-scrollbar-thumb', palette.scrollbarThumb);
    rootStyle.setProperty('--seen-scrollbar-thumb-hover', palette.scrollbarThumbHover);
    rootStyle.setProperty('--seen-scrollbar-track', palette.scrollbarTrack);
    return () => {
      rootStyle.removeProperty('--seen-scrollbar-thumb');
      rootStyle.removeProperty('--seen-scrollbar-thumb-hover');
      rootStyle.removeProperty('--seen-scrollbar-track');
    };
  }, [store, palette]);

  const isServiceStore = React.useMemo(() => {
    return Boolean(
      parsedThemeConfig?.storeType === 'SERVICE' ||
        parsedThemeConfig?.storeType === 'DIGITAL' ||
        parsedThemeConfig?.presetId === 'service-expert' ||
        (store?.category &&
          (store.category.includes('استشارات') ||
            store.category.includes('خدمات') ||
            store.category.includes('محاماة') ||
            store.category.includes('تدريب')))
    );
  }, [parsedThemeConfig, store?.category]);

  const productById = React.useMemo(() => {
    const map = new Map<string, any>();
    (storeProducts || []).forEach((p: any) => {
      if (p?.id) map.set(p.id, p);
    });
    return map;
  }, [storeProducts]);

  // Normalize all items once via shared portal classifier
  const portalItems = React.useMemo<CustomerPortalOrderItem[]>(() => {
    const list: CustomerPortalOrderItem[] = [];
    (orders || []).forEach((o) => {
      let orderItems: any[] = [];
      try {
        orderItems = typeof o.items === 'string' ? JSON.parse(o.items) : o.items || [];
      } catch {
        orderItems = [];
      }
      orderItems.forEach((it: any, idx: number) => {
        const classified = classifyCustomerOrderItem(it, o, isServiceStore, productById);
        list.push({
          ...classified,
          uniqueId: it?.productId ? `${o.id}-${it.productId}` : `${o.id}-${idx}`,
        });
      });
    });
    return list;
  }, [orders, isServiceStore, productById]);

  const digitalItems = React.useMemo(() => {
    const raw = portalItems.filter((it) => Boolean(it.digitalFileUrl));
    // Keep only the newest active/valid entry per productId so books/files are never duplicated in Library
    const byProduct = new Map<string, CustomerPortalOrderItem>();
    const ordered = [...raw].sort(
      (a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime()
    );
    for (const item of ordered) {
      const key = item.productId || item.name || item.uniqueId;
      if (!byProduct.has(key)) {
        byProduct.set(key, item);
      }
    }
    return Array.from(byProduct.values());
  }, [portalItems]);

  const consultationItems = React.useMemo(
    () => portalItems.filter((it) => it.kind === 'consultation'),
    [portalItems]
  );

  const selectedDigitalItem = React.useMemo(() => {
    if (!selectedDigitalId) return null;
    return (
      digitalItems.find(
        (it) =>
          it.uniqueId === selectedDigitalId ||
          it.productId === selectedDigitalId ||
          it.orderId === selectedDigitalId
      ) || null
    );
  }, [digitalItems, selectedDigitalId]);

  const showConsultationsTab = isServiceStore || consultationItems.length > 0;
  const showLibraryTab = isServiceStore || digitalItems.length > 0;

  useEffect(() => {
    if (loading || !store || !customer) return;
    if (activeTab === 'library' && !showLibraryTab) {
      setActiveTab('orders');
    } else if (activeTab === 'consultations' && !showConsultationsTab) {
      setActiveTab('orders');
    }
  }, [loading, store, customer, activeTab, showLibraryTab, showConsultationsTab]);

  const handleSelectTab = (nextTab: PortalTab) => {
    setActiveTab(nextTab);
    if (nextTab !== 'library') {
      setSelectedDigitalId(null);
    }
    setIsMobileSidebarOpen(false);
  };

  const handleLogout = async () => {
    await logoutCustomerAction();
    if (typeof window !== 'undefined' && store) {
      try {
        localStorage.removeItem(`seen_customer_${store.id}`);
        localStorage.removeItem(`seen_customer_${slug}`);
      } catch {}
    }
    window.location.href = `/store/${slug}`;
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('يرجى اختيار ملف صورة (PNG أو JPG)');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX = 256;
        let w = img.width;
        let h = img.height;
        if (w > h && w > MAX) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        } else if (h >= w && h > MAX) {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/webp', 0.8);
          setProfileAvatar(dataUrl);
          setProfileMsg(null);
        }
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store?.id || isSavingProfile) return;
    setProfileMsg(null);
    setIsSavingProfile(true);
    const res = await updateCustomerProfileAction(store.id, {
      name: profileName,
      phone: profilePhone,
      email: !profileMeta?.email ? profileEmail : undefined,
      avatarUrl: profileAvatar,
    });
    setIsSavingProfile(false);

    if (res.success && res.customer) {
      setCustomer(res.customer);
      if (res.profile) {
        setProfileMeta(res.profile);
        setProfileAvatar(res.profile.avatarUrl ?? null);
      }
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(`seen_customer_${store.id}`, JSON.stringify(res.customer));
        } catch {}
      }
      setProfileMsg({ type: 'ok', text: 'تم حفظ بيانات ملفك الشخصي بنجاح ✨' });
      toast.success('تم تحديث الملف الشخصي بنجاح ✅');
    } else {
      const errText = res.error || 'تعذر حفظ التغييرات';
      setProfileMsg({ type: 'err', text: errText });
      toast.error(errText);
    }
  };

  const handleSendCustomerReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store?.id || !replyText.trim() || isSendingReply) return;
    setIsSendingReply(true);
    const res = await sendCustomerReplyAction(store.id, replyText);
    setIsSendingReply(false);
    if (res.success && res.messages) {
      setMessages(res.messages);
      setReplyText('');
    } else {
      toast.error(res.error || 'تعذر إرسال الرسالة');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');

    if (newPassword !== confirmPassword) {
      setPassError('كلمات المرور الجديدة غير متطابقة');
      return;
    }
    if (newPassword.length < 6) {
      setPassError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
      return;
    }

    setIsChangingPass(true);
    const res = await changeCustomerPasswordAction(oldPassword, newPassword);
    setIsChangingPass(false);

    if (res.success) {
      setPassSuccess('تم تغيير كلمة المرور بنجاح');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('تم تحديث كلمة المرور بنجاح 🔒');
    } else {
      setPassError(res.error || 'حدث خطأ غير متوقع');
    }
  };

  if (loading || !store) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slateDark-950">
        <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Unauthenticated / Signed-Out Portal Gate
  if (!customer) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-4"
        style={{ backgroundColor: palette.background, color: palette.textMain }}
      >
        <div
          className="w-full max-w-md rounded-3xl p-8 border text-center space-y-6 shadow-xl"
          style={{ backgroundColor: palette.surface, borderColor: palette.border }}
        >
          <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center text-white shadow-lg" style={{ backgroundColor: primaryColor }}>
            <User className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-black">بوابة العميل — {store.name}</h1>
            <p className="text-xs leading-relaxed" style={{ color: palette.textMuted }}>
              سجّل دخولك أو أنشئ حساباً مجانياً للوصول إلى ملفاتك الرقمية، استشاراتك، وسجل طلباتك في أي وقت.
            </p>
          </div>
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(true)}
              className="w-full py-3 rounded-2xl text-white font-bold text-sm shadow-md transition-opacity hover:opacity-95"
              style={{ backgroundColor: primaryColor }}
            >
              تسجيل الدخول / إنشاء حساب
            </button>
            <Link
              href={`/store/${slug}`}
              className="w-full py-3 rounded-2xl border font-bold text-sm flex items-center justify-center gap-2 transition-opacity hover:opacity-80"
              style={{ borderColor: palette.border, color: palette.textMain }}
            >
              <Globe className="w-4 h-4" />
              <span>العودة لتصفح المنصة</span>
            </Link>
          </div>
        </div>

        <CustomerAuthModal
          storeId={store.id}
          isOpen={isAuthModalOpen}
          defaultMode="login"
          onClose={() => setIsAuthModalOpen(false)}
          onSuccess={async (authenticatedCustomer) => {
            setIsAuthModalOpen(false);
            const cust = authenticatedCustomer || (await getCurrentCustomerAction());
            if (cust && cust.storeId === store.id) {
              setLoading(true);
              await hydratePortalForCustomer(store, cust);
              setLoading(false);
            }
          }}
        />
      </div>
    );
  }

  const activeCurrency =
    typeof window !== 'undefined'
      ? localStorage.getItem('preferred_currency') || store.baseCurrency
      : store.baseCurrency;

  const fontFamily = parsedThemeConfig?.typography?.fontFamily || 'Tajawal';
  const providerTitle = parsedThemeConfig?.professionalTitle || store.category || '';
  const providerBio = parsedThemeConfig?.providerBio || store.description || '';

  const navItems: Array<{
    id: PortalTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'لوحة التحكم', icon: LayoutDashboard },
    ...(showConsultationsTab
      ? [{ id: 'consultations' as PortalTab, label: isServiceStore ? 'استشاراتي وحجوزاتي' : 'خدماتي وحجوزاتي', icon: CalendarCheck, badge: consultationItems.length || undefined }]
      : []),
    ...(showLibraryTab
      ? [{ id: 'library' as PortalTab, label: 'ملفاتي الرقمية', icon: FolderDown, badge: digitalItems.length || undefined }]
      : []),
    { id: 'orders', label: 'طلباتي', icon: ShoppingBag, badge: orders.length || undefined },
    { id: 'messages', label: 'الرسائل والتواصل', icon: MessageSquare, badge: unreadMessagesCount || undefined },
    { id: 'settings', label: 'الملف الشخصي', icon: UserCog },
  ];

  const activeTabLabel =
    activeTab === 'library' && selectedDigitalItem
      ? selectedDigitalItem.name
      : navItems.find((n) => n.id === activeTab)?.label || 'لوحة التحكم';

  const getOrderStatusBadge = (status: string) => {
    if (status === 'delivered') {
      return {
        label: isServiceStore ? 'مكتمل ✅' : 'مكتمل ✅',
        className: 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30',
      };
    }
    if (status === 'shipped') {
      return {
        label: isServiceStore ? 'قيد المتابعة ⚡' : 'مشحون 🚚',
        className: 'bg-sky-500/15 text-sky-500 border border-sky-500/30',
      };
    }
    if (status === 'cancelled') {
      return {
        label: 'ملغي',
        className: 'bg-rose-500/15 text-rose-500 border border-rose-500/30',
      };
    }
    return {
      label: status === 'processing' ? 'قيد المراجعة ⏳' : 'متاح / نشط ✨',
      className: 'bg-amber-500/15 text-amber-500 border border-amber-500/30',
    };
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between p-4 select-none">
      <div className="space-y-6">
        {/* Store Identity */}
        <div className="flex items-center justify-between gap-3 px-2 pt-1">
          <Link href={`/store/${slug}`} className="flex items-center gap-2.5 min-w-0">
            {store.logo ? (
              <img
                src={store.logo}
                alt={store.name}
                className="w-10 h-10 rounded-xl object-cover border shrink-0"
                style={{ borderColor: palette.border }}
              />
            ) : (
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-base shrink-0 shadow-sm"
                style={{ backgroundColor: primaryColor }}
              >
                {store.name?.charAt(0) || 'س'}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-black text-sm truncate" style={{ color: palette.textMain }}>
                {store.name}
              </div>
              <div className="text-[11px] truncate" style={{ color: palette.textMuted }}>
                حساب العميل الشخصي
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:opacity-80"
            style={{ color: palette.textMuted }}
            aria-label="إغلاق القائمة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-bold transition-all text-right"
                style={
                  isActive
                    ? {
                        backgroundColor: `${primaryColor}18`,
                        color: primaryColor,
                        borderRight: `3px solid ${primaryColor}`,
                      }
                    : {
                        color: palette.textMuted,
                      }
                }
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className="text-[10px] font-black px-2 py-0.5 rounded-full shrink-0"
                    style={
                      item.id === 'messages'
                        ? { backgroundColor: '#ef4444', color: '#ffffff' }
                        : { backgroundColor: palette.surfaceAlt, color: isActive ? primaryColor : palette.textMuted }
                    }
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Storefront & Logout Links */}
      <div className="pt-4 border-t space-y-1.5" style={{ borderColor: palette.border }}>
        <Link
          href={`/store/${slug}`}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-opacity hover:opacity-85"
          style={{ color: palette.textMain }}
        >
          <Globe className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
          <span>{isServiceStore ? 'موقع المنصة الرئيسي' : 'موقع المتجر الرئيسي'}</span>
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-rose-500 hover:bg-rose-500/10 transition-colors text-right"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen flex transition-colors"
      style={{
        fontFamily,
        backgroundColor: palette.background,
        color: palette.textMain,
      }}
    >
      {/* Desktop Sticky Right Sidebar */}
      <aside
        className="hidden lg:block w-72 xl:w-80 shrink-0 border-l sticky top-0 h-screen overflow-y-auto"
        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {isMobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
          <aside
            className="relative w-80 max-w-[88vw] h-full overflow-y-auto border-l shadow-2xl z-10"
            style={{ backgroundColor: palette.surface, borderColor: palette.border }}
          >
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Portal Header */}
        <header
          className="sticky top-0 z-30 h-16 border-b backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3"
          style={{ backgroundColor: palette.headerBg, borderColor: palette.border }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border"
              style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-black text-sm sm:text-base truncate">{activeTabLabel}</h1>
              <p className="text-[11px] truncate hidden sm:block" style={{ color: palette.textMuted }}>
                {store.name} • بوابة حسابك الشخصي
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('messages')}
              className="relative p-2 rounded-xl border transition-opacity hover:opacity-80"
              style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
              title="الرسائل"
            >
              <Bell className="w-4 h-4" />
              {unreadMessagesCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                  {unreadMessagesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('settings')}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-full border transition-opacity hover:opacity-90"
              style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
              title="الملف الشخصي"
            >
              {profileAvatar ? (
                <img src={profileAvatar} alt={customer.name} className="w-6 h-6 rounded-full object-cover" />
              ) : (
                <span
                  className="w-6 h-6 rounded-full text-white text-[11px] font-black flex items-center justify-center"
                  style={{ backgroundColor: primaryColor }}
                >
                  {(customer.name || 'ع').charAt(0)}
                </span>
              )}
              <span className="hidden sm:inline text-xs font-bold max-w-[110px] truncate">{customer.name}</span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* ==================== TAB: OVERVIEW ==================== */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div
                className="rounded-3xl p-6 border shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                style={{
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  backgroundImage: `linear-gradient(135deg, ${primaryColor}12, transparent)`,
                }}
              >
                <div className="flex items-center gap-4">
                  {profileAvatar ? (
                    <img
                      src={profileAvatar}
                      alt={customer.name}
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border shadow-sm"
                      style={{ borderColor: palette.border }}
                    />
                  ) : (
                    <div
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl text-white flex items-center justify-center text-2xl font-black shadow-md shrink-0"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {(customer.name || 'ع').charAt(0)}
                    </div>
                  )}
                  <div>
                    <h2 className="text-lg sm:text-xl font-black">مرحباً {customer.name} 👋</h2>
                    <p className="text-xs mt-1" style={{ color: palette.textMuted }}>
                      {showLibraryTab || isServiceStore
                        ? 'من هنا يمكنك إدارة ملفاتك الرقمية، متابعة حجوزاتك وطلباتك، وتحديث بيانات ملفك الشخصي.'
                        : 'من هنا يمكنك متابعة طلباتك ومشترياتك، التواصل مع إدارة المتجر، وتحديث بيانات ملفك الشخصي.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {showLibraryTab ? (
                    <button
                      type="button"
                      onClick={() => handleSelectTab('library')}
                      className="px-4 py-2.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-opacity hover:opacity-95"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <FolderDown className="w-4 h-4" />
                      <span>ملفاتي الرقمية ({digitalItems.length})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectTab('orders')}
                      className="px-4 py-2.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-opacity hover:opacity-95"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>طلباتي ({orders.length})</span>
                    </button>
                  )}
                  <Link
                    href={`/store/${slug}`}
                    className="px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-opacity hover:opacity-80"
                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{isServiceStore ? 'تصفح المنصة' : 'تصفح المتجر'}</span>
                  </Link>
                </div>
              </div>

              {/* Quick Summary Stat Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {(isServiceStore || showLibraryTab || showConsultationsTab
                  ? [
                      ...(showLibraryTab ? [{ tab: 'library' as PortalTab, label: 'ملفاتي الرقمية', count: digitalItems.length, icon: FolderDown, accent: '#10b981' }] : []),
                      ...(showConsultationsTab ? [{ tab: 'consultations' as PortalTab, label: 'استشاراتي وحجوزاتي', count: consultationItems.length, icon: CalendarCheck, accent: primaryColor }] : []),
                      { tab: 'orders' as PortalTab, label: 'إجمالي طلباتي', count: orders.length, icon: ShoppingBag, accent: '#3b82f6' },
                      { tab: 'messages' as PortalTab, label: 'الرسائل والتواصل', count: messages.length, icon: MessageSquare, accent: '#f59e0b' },
                    ]
                  : [
                      { tab: 'orders' as PortalTab, label: 'إجمالي طلباتي', count: orders.length, icon: ShoppingBag, accent: primaryColor },
                      { tab: 'orders' as PortalTab, label: 'قيد التجهيز والشحن', count: orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length, icon: Package, accent: '#3b82f6' },
                      { tab: 'orders' as PortalTab, label: 'الطلبات المكتملة', count: orders.filter((o) => o.status === 'delivered').length, icon: CheckCircle2, accent: '#10b981' },
                      { tab: 'messages' as PortalTab, label: 'الرسائل والتواصل', count: messages.length, icon: MessageSquare, accent: '#f59e0b' },
                    ]
                ).map((stat, idx) => {
                  const StatIcon = stat.icon;
                  return (
                    <button
                      key={`${stat.tab}-${idx}`}
                      type="button"
                      onClick={() => handleSelectTab(stat.tab)}
                      className="rounded-2xl p-4 sm:p-5 border text-right transition-all hover:-translate-y-0.5 hover:shadow-md flex items-center justify-between gap-3"
                      style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] sm:text-xs font-bold truncate" style={{ color: palette.textMuted }}>
                          {stat.label}
                        </div>
                        <div className="text-2xl font-black">{stat.count}</div>
                      </div>
                      <div
                        className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${stat.accent}18`, color: stat.accent }}
                      >
                        <StatIcon className="w-5 h-5" />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Latest Unlocked Files or Recent Store Orders Preview */}
              {showLibraryTab ? (
              <div
                className="rounded-3xl p-5 sm:p-6 border space-y-4"
                style={{ backgroundColor: palette.surface, borderColor: palette.border }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>أحدث الملفات الرقمية</span>
                  </h3>
                  {digitalItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleSelectTab('library')}
                      className="text-xs font-bold hover:underline"
                      style={{ color: primaryColor }}
                    >
                      عرض الكل ←
                    </button>
                  )}
                </div>

                {digitalItems.length === 0 ? (
                  <div
                    className="rounded-2xl p-6 border border-dashed text-center space-y-2"
                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                  >
                    <p className="text-xs font-bold">لم تكتسب ملفات رقمية بعد</p>
                    <Link href={`/store/${slug}`} className="inline-block text-xs font-bold hover:underline" style={{ color: primaryColor }}>
                      تصفح المنتجات والملفات المجانية والمدفوعة ←
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {digitalItems.slice(0, 3).map((item) => (
                      <div
                        key={item.uniqueId}
                        className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3"
                        style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                      >
                        <div className="flex items-center gap-3">
                          {item.image ? (
                            <img src={item.image} alt={item.name} className="w-12 h-12 rounded-xl object-cover shrink-0" />
                          ) : (
                            <div
                              className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                              style={{ backgroundColor: `${primaryColor}18`, color: primaryColor }}
                            >
                              <FileText className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate">{item.name}</div>
                            <div className="text-[10px] mt-0.5" style={{ color: palette.textMuted }}>
                              {getDigitalFileBadge(item.digitalFileName, item.digitalFileUrl)} • {item.isFree ? 'مجاني' : formatCurrency(convertCurrency(item.price, store.baseCurrency, activeCurrency), activeCurrency)}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('library');
                            setSelectedDigitalId(item.uniqueId);
                          }}
                          className="w-full py-2 rounded-xl border text-xs font-bold transition-opacity hover:opacity-85"
                          style={{ borderColor: palette.border, backgroundColor: palette.surface }}
                        >
                          عرض الملفات
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              ) : (
              <div
                className="rounded-3xl p-5 sm:p-6 border space-y-4"
                style={{ backgroundColor: palette.surface, borderColor: palette.border }}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4" style={{ color: primaryColor }} />
                    <span>أحدث طلباتي</span>
                  </h3>
                  {orders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleSelectTab('orders')}
                      className="text-xs font-bold hover:underline"
                      style={{ color: primaryColor }}
                    >
                      عرض جميع الطلبات ←
                    </button>
                  )}
                </div>

                {orders.length === 0 ? (
                  <div
                    className="rounded-2xl p-6 border border-dashed text-center space-y-2"
                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                  >
                    <p className="text-xs font-bold">لا توجد طلبات مسجلة في حسابك بعد</p>
                    <Link href={`/store/${slug}`} className="inline-block text-xs font-bold hover:underline" style={{ color: primaryColor }}>
                      تصفح منتجات المتجر والطلب الآن ←
                    </Link>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {orders.slice(0, 3).map((o) => {
                      const statusBadge = getOrderStatusBadge(o.status);
                      const convertedTotal = convertCurrency(o.total, store.baseCurrency, activeCurrency);
                      return (
                        <div
                          key={o.id}
                          className="rounded-2xl border p-3.5 flex flex-col justify-between gap-3"
                          style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-black text-xs font-mono truncate">
                                {o.orderNumber?.startsWith('#') ? o.orderNumber : `#${o.orderNumber}`}
                              </div>
                              <div className="text-[10px] mt-0.5" style={{ color: palette.textMuted }}>
                                {new Date(o.createdAt).toLocaleDateString('ar-EG')}
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${statusBadge.className}`}>
                              {statusBadge.label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t text-xs" style={{ borderColor: palette.border }}>
                            <span className="font-black" style={{ color: primaryColor }}>
                              {Number(o.total) === 0 ? 'مجاني' : formatCurrency(convertedTotal, activeCurrency)}
                            </span>
                            <Link
                              href={`/store/${slug}/track/${o.id}`}
                              className="px-3 py-1.5 rounded-xl border text-[11px] font-bold hover:opacity-80"
                              style={{ borderColor: palette.border, backgroundColor: palette.surface }}
                            >
                              تتبع الطلب
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              )}
            </div>
          )}

          {/* ==================== TAB: DIGITAL LIBRARY (LIST & DETAILS) ==================== */}
          {activeTab === 'library' && !selectedDigitalItem && (
            <div
              className="rounded-3xl p-5 sm:p-6 border space-y-6"
              style={{ backgroundColor: palette.surface, borderColor: palette.border }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-black text-lg flex items-center gap-2">
                    <FolderDown className="w-5 h-5" style={{ color: primaryColor }} />
                    <span>ملفاتي الرقمية</span>
                  </h2>
                  <p className="text-xs mt-1" style={{ color: palette.textMuted }}>
                    المنتجات الرقمية والكتب والمستندات التي حصلت عليها. افتح أي منتج لاستعراض وتحميل ملفاته.
                  </p>
                </div>
                <span
                  className="text-xs font-bold px-3 py-1 rounded-full border"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt, color: palette.textMuted }}
                >
                  {digitalItems.length} منتج رقمي
                </span>
              </div>

              {digitalItems.length === 0 ? (
                <div
                  className="text-center py-16 rounded-2xl border border-dashed space-y-3"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                >
                  <BookOpen className="w-12 h-12 mx-auto opacity-30" style={{ color: primaryColor }} />
                  <p className="font-bold text-base">لا توجد ملفات رقمية في مكتبتك حالياً</p>
                  <p className="text-xs max-w-sm mx-auto" style={{ color: palette.textMuted }}>
                    عند طلب أو تحميل أي كتاب أو منتج رقمي من المنصة سيظهر هنا فوراً مع روابط التحميل المباشرة.
                  </p>
                  <Link
                    href={`/store/${slug}`}
                    className="inline-flex items-center gap-2 mt-2 px-5 py-2.5 text-white font-bold text-xs rounded-xl shadow-sm"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <span>استكشاف المنتجات الرقمية ←</span>
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {digitalItems.map((item) => (
                    <div
                      key={item.uniqueId}
                      className="rounded-2xl border overflow-hidden flex flex-col justify-between transition-all hover:shadow-md"
                      style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                    >
                      <div>
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                          {item.image ? (
                            <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                          ) : (
                            <div
                              className="w-full h-full flex items-center justify-center"
                              style={{ background: `linear-gradient(135deg, ${primaryColor}30, ${secondaryColor}40)` }}
                            >
                              <FileText className="w-10 h-10 text-white/80" />
                            </div>
                          )}
                          <span
                            className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-black text-white shadow-sm backdrop-blur-md"
                            style={{ backgroundColor: item.isFree ? '#10b981' : primaryColor }}
                          >
                            {item.isFree
                              ? 'مجاني'
                              : formatCurrency(convertCurrency(item.price, store.baseCurrency, activeCurrency), activeCurrency)}
                          </span>
                        </div>

                        <div className="p-4 space-y-2">
                          <h3 className="font-black text-sm line-clamp-2">{item.name}</h3>
                          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: palette.textMuted }}>
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span>ملف واحد • {getDigitalFileBadge(item.digitalFileName, item.digitalFileUrl)}</span>
                          </div>
                          {item.isSubscription && item.expiresAt && (
                            <div
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                                item.isExpired
                                  ? 'bg-rose-500/15 text-rose-500'
                                  : 'bg-emerald-500/15 text-emerald-500'
                              }`}
                            >
                              {item.isExpired
                                ? 'انتهى الاشتراك ⏳'
                                : `نشط حتى ${new Date(item.expiresAt).toLocaleDateString('ar-EG')}`}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedDigitalId(item.uniqueId)}
                          className="flex-1 py-2.5 px-3 rounded-xl border font-bold text-xs transition-all hover:opacity-90"
                          style={{ borderColor: palette.border, backgroundColor: palette.surface, color: palette.textMain }}
                        >
                          عرض الملفات
                        </button>
                        {item.canDownload && item.digitalFileUrl ? (
                          <a
                            href={item.digitalFileUrl}
                            download={item.digitalFileName || 'ملف_رقمي'}
                            target={String(item.digitalFileUrl).startsWith('/') ? undefined : '_blank'}
                            rel="noopener noreferrer"
                            className="p-2.5 rounded-xl text-white transition-opacity hover:opacity-90"
                            style={{ backgroundColor: primaryColor }}
                            title="تحميل مباشر"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                        ) : item.isExpired ? (
                          <Link
                            href={`/store/${slug}`}
                            className="px-3 py-2 rounded-xl text-[11px] font-bold text-white shrink-0"
                            style={{ backgroundColor: primaryColor }}
                          >
                            تجديد 🔄
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB: DIGITAL ITEM DETAILS VIEW (Screenshot 5 Match) ==================== */}
          {activeTab === 'library' && selectedDigitalItem && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedDigitalId(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition-opacity hover:opacity-80"
                  style={{ borderColor: palette.border, backgroundColor: palette.surface }}
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>ملفاتي</span>
                </button>
                <span className="text-xs font-mono" style={{ color: palette.textMuted }}>
                  طلب {selectedDigitalItem.orderNumber?.startsWith('#') ? selectedDigitalItem.orderNumber : `#${selectedDigitalItem.orderNumber}`}
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-black">{selectedDigitalItem.name}</h2>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Right/Main 8 Cols: Attachments + Description */}
                <div className="lg:col-span-8 space-y-5">
                  <div
                    className="rounded-3xl p-5 sm:p-6 border space-y-4"
                    style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                  >
                    <div>
                      <h3 className="font-black text-base">ملفات المنتج</h3>
                      <p className="text-xs mt-0.5" style={{ color: palette.textMuted }}>
                        الملفات المتاحة للتحميل المباشر ضمن هذا المنتج.
                      </p>
                    </div>

                    <div
                      className="p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${primaryColor}18`, color: primaryColor }}
                        >
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm truncate">
                            {selectedDigitalItem.digitalFileName || selectedDigitalItem.name}
                          </div>
                          <div className="text-[11px] font-mono mt-0.5" style={{ color: palette.textMuted }}>
                            {getDigitalFileBadge(selectedDigitalItem.digitalFileName, selectedDigitalItem.digitalFileUrl)}
                          </div>
                        </div>
                      </div>

                      {selectedDigitalItem.canDownload && selectedDigitalItem.digitalFileUrl ? (
                        <a
                          href={selectedDigitalItem.digitalFileUrl}
                          download={selectedDigitalItem.digitalFileName || 'ملف_المنتج'}
                          target={String(selectedDigitalItem.digitalFileUrl).startsWith('/') ? undefined : '_blank'}
                          rel="noopener noreferrer"
                          className="px-5 py-2.5 rounded-xl text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 shrink-0"
                          style={{ backgroundColor: primaryColor }}
                        >
                          <Download className="w-4 h-4" />
                          <span>تحميل</span>
                        </a>
                      ) : selectedDigitalItem.isExpired ? (
                        <Link
                          href={`/store/${slug}`}
                          className="text-[11px] text-rose-500 bg-rose-500/10 px-3 py-2 rounded-xl border border-rose-500/30 flex items-center gap-1.5 font-bold hover:opacity-85 shrink-0"
                        >
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>انتهت مدة الاشتراك — جدّد من المتجر ←</span>
                        </Link>
                      ) : (
                        <div className="text-[11px] text-amber-600 dark:text-amber-300 bg-amber-500/10 px-3 py-2 rounded-xl border border-amber-500/25 flex items-center gap-1.5 font-bold">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>بانتظار تأكيد الدفع لتفعيل التحميل</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Product Description Card */}
                  <div
                    className="rounded-3xl p-5 sm:p-6 border space-y-3"
                    style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                  >
                    <h3 className="font-black text-base">وصف المنتج</h3>
                    <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-line" style={{ color: palette.textMuted }}>
                      {selectedDigitalItem.description ||
                        `منتج رقمي متاح داخل حسابك في ${store.name}. يمكنك تحميل الملف في أي وقت والرجوع إليه من مكتبة ملفاتك الرقمية.`}
                    </p>
                  </div>
                </div>

                {/* Left 4 Cols: Cover Card + Provider Info */}
                <div className="lg:col-span-4 space-y-5">
                  <div
                    className="rounded-3xl border overflow-hidden"
                    style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                  >
                    <div className="relative aspect-video w-full bg-slate-900">
                      {selectedDigitalItem.image ? (
                        <img
                          src={selectedDigitalItem.image}
                          alt={selectedDigitalItem.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          className="w-full h-full flex items-center justify-center"
                          style={{ background: `linear-gradient(135deg, ${primaryColor}30, ${secondaryColor}40)` }}
                        >
                          <FileText className="w-10 h-10 text-white/80" />
                        </div>
                      )}
                      <span
                        className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-black text-white shadow-sm"
                        style={{ backgroundColor: selectedDigitalItem.isFree ? '#10b981' : primaryColor }}
                      >
                        {selectedDigitalItem.isFree
                          ? 'مجاني'
                          : formatCurrency(convertCurrency(selectedDigitalItem.price, store.baseCurrency, activeCurrency), activeCurrency)}
                      </span>
                    </div>
                    <div className="p-4 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span style={{ color: palette.textMuted }}>عدد الملفات</span>
                        <span className="font-black">1</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span style={{ color: palette.textMuted }}>تاريخ الاقتناء</span>
                        <span className="font-bold">
                          {new Date(selectedDigitalItem.orderDate).toLocaleDateString('ar-EG')}
                        </span>
                      </div>
                      <Link
                        href={`/store/${slug}/track/${selectedDigitalItem.orderId}`}
                        className="w-full py-2.5 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 transition-opacity hover:opacity-80"
                        style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>تفاصيل الطلب والفاتورة</span>
                      </Link>
                    </div>
                  </div>

                  {/* About Provider / Store */}
                  <div
                    className="rounded-3xl p-5 border space-y-3"
                    style={{ backgroundColor: palette.surface, borderColor: palette.border }}
                  >
                    <h3 className="font-black text-sm">{isServiceStore ? 'عن مقدم الخدمة' : 'عن المتجر'}</h3>
                    <div className="flex items-center gap-3">
                      {store.logo ? (
                        <img
                          src={store.logo}
                          alt={store.name}
                          className="w-10 h-10 rounded-xl object-cover border shrink-0"
                          style={{ borderColor: palette.border }}
                        />
                      ) : (
                        <div
                          className="w-10 h-10 rounded-xl text-white flex items-center justify-center font-black shrink-0"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {store.name?.charAt(0) || 'س'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">{store.name}</div>
                        {providerTitle && (
                          <div className="text-[11px] truncate" style={{ color: palette.textMuted }}>
                            {providerTitle}
                          </div>
                        )}
                      </div>
                    </div>
                    {providerBio && (
                      <p className="w-full text-xs leading-relaxed whitespace-pre-line line-clamp-5" style={{ color: palette.textMuted }}>
                        {providerBio}
                      </p>
                    )}
                    <Link
                      href={`/store/${slug}`}
                      className="inline-block text-xs font-bold hover:underline"
                      style={{ color: primaryColor }}
                    >
                      عرض المزيد من المنصة ←
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB: CONSULTATIONS & SERVICES ==================== */}
          {activeTab === 'consultations' && (
            <div
              className="rounded-3xl p-5 sm:p-6 border space-y-6"
              style={{ backgroundColor: palette.surface, borderColor: palette.border }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-black text-lg flex items-center gap-2">
                    <CalendarCheck className="w-5 h-5" style={{ color: primaryColor }} />
                    <span>{isServiceStore ? 'استشاراتي وحجوزاتي' : 'خدماتي وحجوزاتي'}</span>
                  </h2>
                  <p className="text-xs mt-1" style={{ color: palette.textMuted }}>
                    الاستشارات والخدمات المهنية التي اشتركت بها أو حجزتها داخل المنصة ومتابعة تنفيذها.
                  </p>
                </div>
                <span
                  className="text-xs font-bold px-3 py-1 rounded-full border"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt, color: palette.textMuted }}
                >
                  {consultationItems.length} حجز
                </span>
              </div>

              {consultationItems.length === 0 ? (
                <div
                  className="text-center py-16 rounded-2xl border border-dashed space-y-3"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                >
                  <Briefcase className="w-12 h-12 mx-auto opacity-30" style={{ color: primaryColor }} />
                  <p className="font-bold text-base">لا توجد استشارات أو حجوزات بعد</p>
                  <p className="text-xs max-w-sm mx-auto" style={{ color: palette.textMuted }}>
                    تظهر هنا جميع الاستشارات والخدمات المهنية فور حجزها من المنصة.
                  </p>
                  <Link
                    href={`/store/${slug}`}
                    className="inline-flex items-center gap-2 mt-2 px-5 py-2.5 text-white font-bold text-xs rounded-xl shadow-sm"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <span>استعراض الخدمات المتاحة ←</span>
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {consultationItems.map((item) => {
                    const statusBadge = getOrderStatusBadge(item.orderStatus);
                    const waUrl = formatWhatsAppUrl(
                      store.whatsapp || store.phone,
                      `مرحباً ${store.name}، أود الاستفسار بخصوص حجزي (${item.orderNumber}) - ${item.name}`
                    );
                    return (
                      <div
                        key={item.uniqueId}
                        className="rounded-2xl border p-4 space-y-4"
                        style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            {item.image ? (
                              <img src={item.image} alt={item.name} className="w-12 h-12 rounded-xl object-cover shrink-0" />
                            ) : (
                              <div
                                className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0"
                                style={{ backgroundColor: `${primaryColor}18`, color: primaryColor }}
                              >
                                <Briefcase className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-black text-sm truncate">{item.name}</div>
                              <div className="text-[11px] mt-0.5" style={{ color: palette.textMuted }}>
                                {item.orderNumber?.startsWith('#') ? item.orderNumber : `#${item.orderNumber}`} • {new Date(item.orderDate).toLocaleDateString('ar-EG')}
                              </div>
                              {item.isSubscription && item.expiresAt && (
                                <div
                                  className={`mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                                    item.isExpired
                                      ? 'bg-rose-500/15 text-rose-500'
                                      : 'bg-emerald-500/15 text-emerald-500'
                                  }`}
                                >
                                  {item.isExpired
                                    ? 'انتهى الاشتراك ⏳'
                                    : `نشط حتى ${new Date(item.expiresAt).toLocaleDateString('ar-EG')}`}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${statusBadge.className}`}>
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t text-xs" style={{ borderColor: palette.border }}>
                          <span className="font-black" style={{ color: primaryColor }}>
                            {item.isFree
                              ? 'مجاناً 🎁'
                              : formatCurrency(convertCurrency(item.orderTotal, store.baseCurrency, activeCurrency), activeCurrency)}
                          </span>
                          <div className="flex items-center gap-2">
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>واتساب</span>
                              </a>
                            )}
                            <Link
                              href={`/store/${slug}/track/${item.orderId}`}
                              className="px-3 py-1.5 rounded-xl border font-bold text-[11px] flex items-center gap-1"
                              style={{ borderColor: palette.border, backgroundColor: palette.surface }}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>تفاصيل</span>
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB: ORDERS TABLE (Screenshot 2 Match) ==================== */}
          {activeTab === 'orders' && (
            <div
              className="rounded-3xl p-5 sm:p-6 border space-y-6"
              style={{ backgroundColor: palette.surface, borderColor: palette.border }}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="font-black text-lg flex items-center gap-2">
                    <ShoppingBag className="w-5 h-5" style={{ color: primaryColor }} />
                    <span>طلباتي</span>
                  </h2>
                  <p className="text-xs mt-1" style={{ color: palette.textMuted }}>
                    جميع المنتجات والخدمات التي طلبتها من {store.name} وتاريخ كل طلب وسعره.
                  </p>
                </div>
                <span
                  className="text-xs font-bold px-3 py-1 rounded-full border"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt, color: palette.textMuted }}
                >
                  {orders.length} طلب
                </span>
              </div>

              {orders.length === 0 ? (
                <div
                  className="text-center py-16 rounded-2xl border border-dashed space-y-3"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                >
                  <Package className="w-12 h-12 mx-auto opacity-30" style={{ color: primaryColor }} />
                  <p className="font-bold text-base">لا توجد طلبات سابقة</p>
                  <Link
                    href={`/store/${slug}`}
                    className="inline-block text-xs font-bold hover:underline"
                    style={{ color: primaryColor }}
                  >
                    {isServiceStore ? 'استعراض الخدمات المتاحة ←' : 'تصفح منتجات المتجر ←'}
                  </Link>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block rounded-2xl border overflow-hidden" style={{ borderColor: palette.border }}>
                    <table className="w-full text-right text-xs">
                      <thead style={{ backgroundColor: palette.surfaceAlt, color: palette.textMuted }}>
                        <tr className="border-b" style={{ borderColor: palette.border }}>
                          <th className="py-3.5 px-4 font-bold">{isServiceStore ? 'الخدمة / الاستشارة' : 'المنتج'}</th>
                          <th className="py-3.5 px-4 font-bold">النوع</th>
                          <th className="py-3.5 px-4 font-bold">تاريخ الشراء</th>
                          <th className="py-3.5 px-4 font-bold">السعر</th>
                          <th className="py-3.5 px-4 font-bold">الحالة والإجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((o) => {
                          let orderItems: any[] = [];
                          try {
                            orderItems = typeof o.items === 'string' ? JSON.parse(o.items) : o.items || [];
                          } catch {}
                          const firstRaw = orderItems[0] || {};
                          const firstClassified = classifyCustomerOrderItem(firstRaw, o, isServiceStore, productById);
                          const statusBadge = getOrderStatusBadge(o.status);
                          const tConverted = convertCurrency(o.total, store.baseCurrency, activeCurrency);
                          const extraCount = orderItems.length > 1 ? ` (+${orderItems.length - 1})` : '';

                          return (
                            <tr key={o.id} className="border-b last:border-b-0" style={{ borderColor: palette.border }}>
                              <td className="py-3.5 px-4 font-bold">
                                <div className="flex items-center gap-2.5">
                                  <span>{firstClassified.name}{extraCount}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4" style={{ color: palette.textMuted }}>
                                {firstClassified.kindLabel}
                              </td>
                              <td className="py-3.5 px-4" style={{ color: palette.textMuted }}>
                                {new Date(o.createdAt).toLocaleDateString('ar-EG', {
                                  year: 'numeric',
                                  month: 'long',
                                  day: 'numeric',
                                })}
                              </td>
                              <td className="py-3.5 px-4 font-black" style={{ color: Number(o.total) === 0 ? '#10b981' : primaryColor }}>
                                {Number(o.total) === 0 ? 'مجاناً (0)' : formatCurrency(tConverted, activeCurrency)}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex items-center gap-2">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge.className}`}>
                                    {statusBadge.label}
                                  </span>
                                  {firstClassified.canDownload && firstClassified.digitalFileUrl && (
                                    <a
                                      href={firstClassified.digitalFileUrl}
                                      download={firstClassified.digitalFileName || 'ملف_المنتج'}
                                      target={String(firstClassified.digitalFileUrl).startsWith('/') ? undefined : '_blank'}
                                      rel="noopener noreferrer"
                                      className="px-2.5 py-1 rounded-lg text-white text-[11px] font-bold flex items-center gap-1"
                                      style={{ backgroundColor: primaryColor }}
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>تحميل</span>
                                    </a>
                                  )}
                                  <Link
                                    href={`/store/${slug}/track/${o.id}`}
                                    className="px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 hover:opacity-80"
                                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>تفاصيل</span>
                                  </Link>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {orders.map((o) => {
                      let orderItems: any[] = [];
                      try {
                        orderItems = typeof o.items === 'string' ? JSON.parse(o.items) : o.items || [];
                      } catch {}
                      const firstClassified = classifyCustomerOrderItem(orderItems[0] || {}, o, isServiceStore, productById);
                      const statusBadge = getOrderStatusBadge(o.status);
                      const tConverted = convertCurrency(o.total, store.baseCurrency, activeCurrency);

                      return (
                        <div
                          key={o.id}
                          className="rounded-2xl border p-4 space-y-3"
                          style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-black text-sm">{firstClassified.name}</div>
                              <div className="text-[11px] mt-0.5" style={{ color: palette.textMuted }}>
                                {firstClassified.kindLabel} • {new Date(o.createdAt).toLocaleDateString('ar-EG')}
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${statusBadge.className}`}>
                              {statusBadge.label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t text-xs" style={{ borderColor: palette.border }}>
                            <span className="font-black" style={{ color: Number(o.total) === 0 ? '#10b981' : primaryColor }}>
                              {Number(o.total) === 0 ? 'مجاناً 🎁' : formatCurrency(tConverted, activeCurrency)}
                            </span>
                            <div className="flex items-center gap-2">
                              {firstClassified.canDownload && firstClassified.digitalFileUrl && (
                                <a
                                  href={firstClassified.digitalFileUrl}
                                  download={firstClassified.digitalFileName || 'ملف_المنتج'}
                                  target={String(firstClassified.digitalFileUrl).startsWith('/') ? undefined : '_blank'}
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-xl text-white text-[11px] font-bold flex items-center gap-1"
                                  style={{ backgroundColor: primaryColor }}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>تحميل</span>
                                </a>
                              )}
                              <Link
                                href={`/store/${slug}/track/${o.id}`}
                                className="px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1"
                                style={{ borderColor: palette.border, backgroundColor: palette.surface }}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>تفاصيل</span>
                              </Link>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== TAB: MESSAGES ==================== */}
          {activeTab === 'messages' && (
            <div
              className="rounded-3xl p-5 sm:p-6 border space-y-5"
              style={{ backgroundColor: palette.surface, borderColor: palette.border }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-black text-lg flex items-center gap-2">
                    <MessageSquare className="w-5 h-5" style={{ color: primaryColor }} />
                    <span>الرسائل والتواصل مع {store.name}</span>
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: palette.textMuted }}>
                    {isServiceStore ? 'رسائلك المباشرة مع إدارة المنصة ومقدم الخدمة داخل حسابك' : 'رسائلك المباشرة مع إدارة المتجر لمتابعة طلباتك واستفساراتك'}
                  </p>
                </div>
                <span
                  className="text-xs font-bold px-3 py-1 rounded-full border"
                  style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt, color: palette.textMuted }}
                >
                  {messages.length} رسالة
                </span>
              </div>

              <div
                className="rounded-2xl border p-4 space-y-3 max-h-[380px] overflow-y-auto"
                style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
              >
                {messages.length === 0 ? (
                  <div className="py-12 text-center space-y-2" style={{ color: palette.textMuted }}>
                    <MessageSquare className="w-10 h-10 mx-auto opacity-30" />
                    <p className="text-xs font-bold">لا توجد رسائل حالياً</p>
                    <p className="text-[11px]">يمكنك إرسال استفسارك مباشرة هنا وسيرد عليك فريق {store.name}.</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isCustomer = msg.sender === 'customer';
                    return (
                      <div key={msg.id} className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}>
                        <div
                          className="max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-xs border"
                          style={
                            isCustomer
                              ? { backgroundColor: primaryColor, color: '#ffffff', borderColor: primaryColor }
                              : { backgroundColor: palette.surface, color: palette.textMain, borderColor: palette.border }
                          }
                        >
                          <div className="text-[10px] font-bold mb-1 opacity-80">
                            {isCustomer ? 'أنت' : store.name}
                          </div>
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                        <span className="text-[9px] mt-1 px-1 font-mono" style={{ color: palette.textMuted }}>
                          {new Date(msg.createdAt).toLocaleString('ar-YE', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendCustomerReply} className="flex flex-col sm:flex-row gap-2">
                <textarea
                  rows={2}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`اكتب رسالتك أو استفسارك إلى ${store.name}...`}
                  className="flex-1 px-4 py-2.5 text-xs rounded-2xl border outline-none resize-none"
                  style={{
                    backgroundColor: palette.inputBg,
                    borderColor: palette.border,
                    color: palette.textMain,
                  }}
                />
                <button
                  type="submit"
                  disabled={isSendingReply || !replyText.trim()}
                  className="px-5 py-2.5 rounded-2xl text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 sm:self-end h-10 shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSendingReply ? 'جاري الإرسال...' : 'إرسال الرسالة'}</span>
                </button>
              </form>
            </div>
          )}

          {/* ==================== TAB: PROFILE & SECURITY (Screenshot 1 Match) ==================== */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              {/* Personal Info Card */}
              <form
                onSubmit={handleSaveProfile}
                className="rounded-3xl p-5 sm:p-6 border space-y-6"
                style={{ backgroundColor: palette.surface, borderColor: palette.border }}
              >
                <div>
                  <h2 className="font-black text-base sm:text-lg">المعلومات الشخصية</h2>
                  <p className="text-xs mt-0.5" style={{ color: palette.textMuted }}>
                    {isServiceStore ? 'بياناتك الأساسية في المنصة، وتظهر في فواتيرك وطلباتك.' : 'بياناتك الأساسية في المتجر، وتظهر في فواتيرك وطلباتك.'}
                  </p>
                </div>

                {profileMsg && (
                  <div
                    className={`p-3 rounded-xl text-xs font-bold border ${
                      profileMsg.type === 'ok'
                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30'
                        : 'bg-rose-500/10 text-rose-500 border-rose-500/30'
                    }`}
                  >
                    {profileMsg.text}
                  </div>
                )}

                {/* Avatar Uploader Row */}
                <div className="flex flex-wrap items-center gap-4">
                  <div
                    className="w-16 h-16 rounded-2xl border overflow-hidden flex items-center justify-center shrink-0"
                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                  >
                    {profileAvatar ? (
                      <img src={profileAvatar} alt={profileName} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-7 h-7" style={{ color: palette.textMuted }} />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold">الصورة الشخصية (اختياري)</div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-opacity hover:opacity-80"
                        style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>رفع صورة</span>
                      </button>
                      {profileAvatar && (
                        <button
                          type="button"
                          onClick={() => setProfileAvatar(null)}
                          className="px-3 py-1.5 rounded-xl border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-1 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>
                    <div className="text-[10px]" style={{ color: palette.textMuted }}>
                      صورة مربعة بصيغة PNG أو JPG
                    </div>
                  </div>
                </div>

                {/* Form Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold">الاسم الكامل</label>
                    <input
                      type="text"
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="الاسم الكامل"
                      className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none"
                      style={{
                        backgroundColor: palette.inputBg,
                        borderColor: palette.border,
                        color: palette.textMain,
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold">البريد الإلكتروني</label>
                    <input
                      type="email"
                      dir="ltr"
                      spellCheck={false}
                      value={profileEmail}
                      disabled={Boolean(profileMeta?.email)}
                      onChange={(e) => setProfileEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none text-left disabled:opacity-70"
                      style={{
                        backgroundColor: palette.surfaceAlt,
                        borderColor: palette.border,
                        color: palette.textMain,
                      }}
                    />
                    {profileMeta?.email && (
                      <p className="text-[10px]" style={{ color: palette.textMuted }}>
                        تسجّل به الدخول، ولا يمكن تغييره
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold">رقم الجوال</label>
                    <input
                      type="tel"
                      dir="ltr"
                      spellCheck={false}
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      placeholder="77xxxxxxx"
                      className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none text-left"
                      style={{
                        backgroundColor: palette.inputBg,
                        borderColor: palette.border,
                        color: palette.textMain,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="px-6 py-2.5 rounded-xl text-white font-bold text-xs sm:text-sm shadow-sm transition-all disabled:opacity-60 flex items-center gap-2"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isSavingProfile ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
                  </button>
                </div>
              </form>

              {/* Security & Password Card */}
              <div
                className="rounded-3xl p-5 sm:p-6 border space-y-5"
                style={{ backgroundColor: palette.surface, borderColor: palette.border }}
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="font-black text-base sm:text-lg flex items-center gap-2">
                      <Lock className="w-4 h-4" style={{ color: primaryColor }} />
                      <span>الحساب والأمان</span>
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: palette.textMuted }}>
                      كلمة المرور المستعملة لتسجيل الدخول إلى حسابك في {store.name}.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="text-xs font-bold px-3 py-1.5 rounded-xl border flex items-center gap-1.5"
                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                  >
                    {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showPasswords ? 'إخفاء' : 'إظهار'}</span>
                  </button>
                </div>

                {profileMeta?.authProvider === 'google' ? (
                  <div
                    className="p-4 rounded-2xl border text-xs font-bold"
                    style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt, color: palette.textMuted }}
                  >
                    هذا الحساب مسجل عبر جوجل ولا يستخدم كلمة مرور محلية.
                  </div>
                ) : (
                  <form onSubmit={handleChangePassword} className="space-y-4 max-w-lg">
                    {passError && (
                      <div className="p-3 bg-rose-500/10 text-rose-500 border border-rose-500/30 text-xs font-bold rounded-xl">
                        {passError}
                      </div>
                    )}
                    {passSuccess && (
                      <div className="p-3 bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 text-xs font-bold rounded-xl">
                        {passSuccess}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2 space-y-1.5">
                        <label className="block text-xs font-bold">كلمة المرور الحالية</label>
                        <input
                          type={showPasswords ? 'text' : 'password'}
                          required
                          dir="ltr"
                          value={oldPassword}
                          onChange={(e) => setOldPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none text-left"
                          style={{
                            backgroundColor: palette.inputBg,
                            borderColor: palette.border,
                            color: palette.textMain,
                          }}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold">كلمة المرور الجديدة</label>
                        <input
                          type={showPasswords ? 'text' : 'password'}
                          required
                          dir="ltr"
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none text-left"
                          style={{
                            backgroundColor: palette.inputBg,
                            borderColor: palette.border,
                            color: palette.textMain,
                          }}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold">تأكيد كلمة المرور</label>
                        <input
                          type={showPasswords ? 'text' : 'password'}
                          required
                          dir="ltr"
                          minLength={6}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-4 py-2.5 rounded-xl border text-sm outline-none text-left"
                          style={{
                            backgroundColor: palette.inputBg,
                            borderColor: palette.border,
                            color: palette.textMain,
                          }}
                        />
                      </div>
                    </div>

                    <button
                      disabled={isChangingPass}
                      type="submit"
                      className="px-6 py-2.5 rounded-xl border font-bold text-xs sm:text-sm transition-all flex items-center gap-2 disabled:opacity-60"
                      style={{ borderColor: palette.border, backgroundColor: palette.surfaceAlt }}
                    >
                      <Lock className="w-4 h-4" />
                      <span>{isChangingPass ? 'جاري التحديث...' : 'تغيير كلمة المرور'}</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
