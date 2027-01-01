'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ShieldCheck, Store as StoreIcon, DollarSign, ShoppingBag, 
  TrendingUp, Users, Radio, Search, ExternalLink, KeyRound, 
  ArrowRight, Sparkles, Edit, Check, Crown, Lock, LogOut, X, 
  AlertCircle, CheckCircle2, Menu, Trash2, Settings, Activity, 
  Shield, Plus, Zap, Type, CreditCard, PlusCircle, User as UserIcon, RefreshCw, Cpu, Target, Briefcase, LayoutGrid, Monitor, CalendarDays
} from 'lucide-react';
import { storeEngine } from '@/lib/store-engine';
import StoreRequestsTab from '@/components/admin/StoreRequestsTab';
import SuperAdminsTab from '@/components/admin/SuperAdminsTab';
import toast from 'react-hot-toast';
import { getStoresAction, getPlatformStatsAction, deleteStoreAction, updateStoreAction, updateStorePermissionsAction, toggleStoreStatusAction, getPlansAction, updatePlansAction, updateStoreSubscriptionDatesAction } from '@/app/actions/store';
import { authEngine } from '@/lib/auth-engine';
import { Store, SubscriptionPlan, PlatformStats, SystemBroadcast, SubscriptionPlanTier, User as AuthUser, User, AVAILABLE_FEATURES } from '@/lib/types';
import { getStoreExplicitFeatureOverride, parseJsonObject, resolveStorePermissionsSummary } from '@/lib/store-permissions';
import { isAiAllowedForStore } from '@/lib/ai-access';
import { defaultComparisonData, ComparisonCategory } from '@/lib/data/comparison';
import { formatCurrency } from '@/lib/currency-engine';
import BrandLogo from '@/components/BrandLogo';
import ImageUploader from '@/components/ImageUploader';
import { getUserAction, updateUserAction } from '@/app/actions/user';
import { getAdminSiteContentAction, updateSiteContentAction } from '@/app/actions/content';
import { checkAuthStatusAction } from '@/app/actions/auth';
import {
  getSubscriptionExpiryInfo,
  addCalendarMonths,
  buildAutoMonthlyRenewalRange,
  formatSubscriptionDateShort,
  parseSubscriptionBoundaryDate,
  toDateInputValue,
  validateManualSubscriptionRange,
} from '@/lib/store-helpers';
import {
  LANDING_HERO_LAPTOP_IMAGE_KEY,
  LANDING_HERO_PHONE_IMAGE_KEY,
  PINNED_SHOWCASE_SERVICE_SLUG_KEY,
  PINNED_SHOWCASE_STORE_SLUG_KEY,
  PLATFORM_OFFERING_MODE_KEY,
  PLATFORM_OFFERING_OPTIONS,
  PlatformOfferingMode,
  REQUIRE_STORE_APPROVAL_KEY,
  isStoreApprovalRequired,
  normalizePlatformOfferingMode,
  normalizeShowcaseSlug,
} from '@/lib/platform-mode';

const CSSDonutChart = ({ data }: { data: { label: string, value: number, color: string }[] }) => {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) return <div className="text-slate-500 text-xs text-center py-10">لا توجد بيانات</div>;

  let currentPercent = 0;
  const gradientStops = data.map(item => {
    const percent = (item.value / total) * 100;
    const start = currentPercent;
    currentPercent += percent;
    return `${item.color} ${start}%, ${item.color} ${currentPercent}%`;
  }).join(', ');

  return (
    <div className="flex flex-col items-center gap-6">
      <div 
        className="w-40 h-40 sm:w-48 sm:h-48 rounded-full flex items-center justify-center relative shadow-sm"
        style={{ background: `conic-gradient(${gradientStops})` }}
      >
        <div className="w-24 h-24 sm:w-32 sm:h-32 bg-white dark:bg-slateDark-900 rounded-full shadow-[inset_0_2px_10px_rgba(0,0,0,0.05)] dark:shadow-none flex flex-col items-center justify-center">
          <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">{total}</span>
          <span className="text-[10px] text-slate-500 font-bold">الإجمالي</span>
        </div>
      </div>
      
      <div className="flex flex-wrap justify-center gap-4 w-full">
        {data.map((item, idx) => (
          <div key={idx} className="flex items-center gap-1.5 text-[11px] sm:text-xs">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color.split(' ')[0] }}></span>
            <span className="text-slate-600 dark:text-slate-300 font-bold">{item.label}</span>
            <span className="text-slate-900 dark:text-white font-black">({item.value})</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function SuperAdminPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [broadcasts, setBroadcasts] = useState<SystemBroadcast[]>([]);
  
  // Layout State
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'owner' | 'reports' | 'packages' | 'stores' | 'requests' | 'broadcasts' | 'platform_mode' | 'texts' | 'ai' | 'admins'>('owner');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSavingPlatformMode, setIsSavingPlatformMode] = useState(false);
  const [savedPlatformMode, setSavedPlatformMode] = useState<PlatformOfferingMode>('both');

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expiring' | 'expired' | 'trial' | 'suspended'>('all');

  // Broadcast modal/input state
  const [newBroadcastTitle, setNewBroadcastTitle] = useState('');
  const [newBroadcastMsg, setNewBroadcastMsg] = useState('');
  const [broadcastType, setBroadcastType] = useState<'info' | 'warning' | 'success' | 'alert'>('info');

  // Plan editing modal / inline state
  const [editingPlanId, setEditingPlanId] = useState<SubscriptionPlanTier | null>(null);
  const [editPriceUSD, setEditPriceUSD] = useState<number>(0);
  const [editCommission, setEditCommission] = useState<number>(0);
  const [editMaxProducts, setEditMaxProducts] = useState<number>(0);
  const [editTrialDays, setEditTrialDays] = useState<number>(14);
  const [editName, setEditName] = useState<string>('');
  const [editNameAr, setEditNameAr] = useState<string>('');
  const [editFeatures, setEditFeatures] = useState<string[]>([]);
  const [planSaveSuccess, setPlanSaveSuccess] = useState<string | null>(null);

  // Dynamic CMS Texts State
  const [siteTexts, setSiteTexts] = useState<Record<string, string>>({});
  const [isSavingTexts, setIsSavingTexts] = useState(false);
  const [textsSaveSuccess, setTextsSaveSuccess] = useState<string | null>(null);

  // Comparison Table State
  const [compareData, setCompareData] = useState<ComparisonCategory[]>(defaultComparisonData);
  const [hasInitCompareData, setHasInitCompareData] = useState(false);

  // Profile Edit State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editProfileName, setEditProfileName] = useState('');
  const [editProfileEmail, setEditProfileEmail] = useState('');
  const [editProfilePhone, setEditProfilePhone] = useState('');
  const [editProfileAvatar, setEditProfileAvatar] = useState('');

  // Change Password Modal State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // Store Permissions Modal State
  const [permissionsStore, setPermissionsStore] = useState<Store | null>(null);
  const [permMarketingMode, setPermMarketingMode] = useState<'allow' | 'hide' | 'inherit'>('inherit');
  const [permLegalMode, setPermLegalMode] = useState<'allow' | 'hide' | 'inherit'>('inherit');
  const [permAiMode, setPermAiMode] = useState<'allow' | 'hide' | 'inherit'>('inherit');
  const [permAbandonedCartsMode, setPermAbandonedCartsMode] = useState<'allow' | 'hide' | 'inherit'>('inherit');
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);

  // Store Subscription Renewal & Custom Dates Modal State
  const [renewingStoreId, setRenewingStoreId] = useState<string | null>(null);
  const [subscriptionModalStore, setSubscriptionModalStore] = useState<Store | null>(null);
  const [subMode, setSubMode] = useState<'auto_month' | 'manual'>('auto_month');
  const [subStartDate, setSubStartDate] = useState<string>('');
  const [subEndDate, setSubEndDate] = useState<string>('');
  const [subPlanTier, setSubPlanTier] = useState<SubscriptionPlanTier>('starter');
  const [subPlanStatus, setSubPlanStatus] = useState<'active' | 'trial' | 'suspended'>('active');
  const [isSavingSubscription, setIsSavingSubscription] = useState(false);

  useEffect(() => {
    let active = true;
    async function initAdmin() {
      const authStatus = await checkAuthStatusAction();
      if (!active) return;
      if (!authStatus.isAuthenticated || authStatus.user?.role !== 'SUPER_ADMIN') {
        router.push('/seenaylogin7x');
        return;
      }
      const userObj = {
        ...authStatus.user,
        createdAt: '',
      } as unknown as User;
      setCurrentUser(userObj);

      if (authStatus.user.id) {
        getUserAction(authStatus.user.id).then(cloudUser => {
          if (cloudUser && active) {
            const parsedUser = {
              ...cloudUser,
              createdAt: cloudUser.createdAt.toISOString(),
              updatedAt: cloudUser.updatedAt.toISOString(),
              lastLoginAt: cloudUser.lastLoginAt.toISOString(),
            } as unknown as User;
            setCurrentUser(parsedUser);
          }
        }).catch(console.error);
      }

      refreshData();
    }
    initAdmin();
    return () => { active = false; };
  }, [router]);

  // Initialize Comparison Data from siteTexts
  useEffect(() => {
    if (siteTexts['comparison_table_data'] && !hasInitCompareData) {
      try {
        setCompareData(JSON.parse(siteTexts['comparison_table_data']));
        setHasInitCompareData(true);
      } catch (e) {
        console.error('Failed to parse comparison data', e);
      }
    }
  }, [siteTexts, hasInitCompareData]);

  // Sync Comparison Data to siteTexts
  const handleCompareDataChange = (newData: ComparisonCategory[]) => {
    setCompareData(newData);
    setSiteTexts((prev) => ({
      ...prev,
      comparison_table_data: JSON.stringify(newData)
    }));
  };


  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refreshData();
    await new Promise(r => setTimeout(r, 400));
    setIsRefreshing(false);
  };

  const refreshData = async () => {
    const fetchedStores = await getStoresAction();
    const fetchedStats = await getPlatformStatsAction();
    const fetchedPlans = await getPlansAction();
    if (fetchedPlans && fetchedPlans.length > 0) {
      storeEngine.setPlans(fetchedPlans);
      setPlans(fetchedPlans);
    } else {
      setPlans(storeEngine.getPlans());
    }
    setStores(fetchedStores as any);
    setStats(fetchedStats);
    
    // Fetch active broadcasts from database & storeEngine
    try {
      fetch('/api/admin/broadcasts')
        .then(res => res.json())
        .then(dbBroadcasts => {
          if (Array.isArray(dbBroadcasts) && dbBroadcasts.length > 0) {
            setBroadcasts(dbBroadcasts);
          } else {
            setBroadcasts(storeEngine.getBroadcasts());
          }
        })
        .catch(() => setBroadcasts(storeEngine.getBroadcasts()));
    } catch {
      setBroadcasts(storeEngine.getBroadcasts());
    }

    // Fetch dynamic texts & AI keys (Super Admin only)
    getAdminSiteContentAction().then(res => {
      if (res.success && res.dictionary) {
        setSiteTexts(res.dictionary);
        setSavedPlatformMode(normalizePlatformOfferingMode(res.dictionary[PLATFORM_OFFERING_MODE_KEY]));
      }
    });
  };

  const handleLogout = async () => {
    authEngine.logout();
    try { await fetch('/api/logout', { method: 'POST' }); } catch(e) {}
    router.push('/seenaylogin7x');
  };

  const handleChangePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    if (!currentUser) return;
    
    if (newPassword !== confirmPassword) {
      setPasswordError('كلمة المرور الجديدة غير متطابقة.');
      return;
    }

    const res = authEngine.changePassword(currentUser.id, oldPassword, newPassword);
    if (!res.success) {
      setPasswordError(res.error || 'حدث خطأ أثناء تغيير كلمة المرور.');
    } else {
      setPasswordSuccess('تم تحديث كلمة المرور بنجاح! ✓');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setIsPasswordModalOpen(false);
        setPasswordSuccess('');
      }, 1500);
    }
  };

  const handleToggleStoreStatus = async (storeId: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' || currentStatus === 'trial' ? 'suspended' : 'active';
    
    // Auto-WhatsApp when activated (must be synchronous before await to bypass popup blockers)
    if (newStatus === 'active') {
      const store = storeEngine.getStoreBySlug(storeId) || stores.find(s => s.id === storeId || s.slug === storeId);
      if (store && (store.whatsapp || store.phone)) {
        const users = authEngine.getUsers(store.id);
        const owner = users.find(u => u.role === 'STORE_OWNER' || (u.role as string) === 'owner');
        
        const merchantEmail = store.email || (owner ? owner.email : '') || 'البريد الإلكتروني الخاص بك';
        const storeLink = 'https://seens.net/seenlogin5xa';
        
        const welcomeMsg = `مرحباً بك في منصة سين! 🎉\n\nيسعدنا إخبارك بأنه تم تفعيل متجرك: (${store.name}) بنجاح.\n\nرابط تسجيل الدخول للمتجر:\n${storeLink}\n\nبيانات الدخول:\nالبريد الإلكتروني: ${merchantEmail}\nكلمة المرور: كلمة المرور التي قمت بإنشائها وقت إنشاء المتجر\n\nنتمنى لك مبيعات موفقة ونجاحاً باهراً! 🚀`;
        
        let cleanPhone = (store.whatsapp || store.phone || '').replace(/[^0-9]/g, '');
        if (cleanPhone.startsWith('00')) cleanPhone = cleanPhone.slice(2);
        const waLink = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(welcomeMsg)}`;
        window.open(waLink, '_blank');
      }
    }

    storeEngine.updateStore(storeId, { planStatus: newStatus as any });
    try {
      const res = await toggleStoreStatusAction(storeId, newStatus);
      if (res.success) {
        if (newStatus === 'suspended') {
          toast.success('تم تجميد المتجر بنجاح 🔒 تم إيقاف المتجر ولوحة التحكم.', { id: 'status-toggle' });
        } else {
          toast.success('تم تفعيل وتنشيط المتجر بنجاح! ✓', { id: 'status-toggle' });
        }
      } else {
        toast.error(res.error || 'حدث خطأ أثناء تعديل حالة المتجر', { id: 'status-toggle' });
      }
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || 'حدث خطأ غير متوقع', { id: 'status-toggle' });
    }
    refreshData();
  };

  const handleDeleteStore = async (storeId: string) => {
    if (confirm('هل أنت متأكد من حذف هذا المتجر نهائياً؟ سيتم مسح كافة بياناته ومنتجاته، وهذا الإجراء لا يمكن التراجع عنه.')) {
      storeEngine.deleteStore(storeId);
      try {
        await deleteStoreAction(storeId);
      } catch (e) {
        console.error(e);
      }
      refreshData();
    }
  };

  const handleUpgradePlan = async (storeId: string, planTier: SubscriptionPlanTier) => {
    storeEngine.updateStore(storeId, { planTier });
    try {
      await updateStoreAction(storeId, { planTier });
    } catch (e) {
      console.error(e);
    }
    refreshData();
  };

  const handleUpdateStoreCommission = async (storeId: string, commission: number) => {
    storeEngine.updateStore(storeId, { customCommissionRate: commission });
    try {
      await updateStoreAction(storeId, { customCommissionRate: commission });
    } catch (e) {
      console.error(e);
    }
    refreshData();
  };

  const handleOpenPermissionsModal = (store: Store) => {
    const mktOverride = getStoreExplicitFeatureOverride(store, 'marketing_pixels');
    const legalOverride = getStoreExplicitFeatureOverride(store, 'legal_pages');
    const cartsOverride = getStoreExplicitFeatureOverride(store, 'abandoned_carts');
    const cfg = parseJsonObject(store.themeConfig);
    const aiExplicit =
      typeof cfg?.permissions?.aiAdvisor === 'boolean'
        ? cfg.permissions.aiAdvisor
        : cfg?.hideAi === true
        ? false
        : undefined;

    setPermMarketingMode(mktOverride === true ? 'allow' : mktOverride === false ? 'hide' : 'inherit');
    setPermLegalMode(legalOverride === true ? 'allow' : legalOverride === false ? 'hide' : 'inherit');
    setPermAbandonedCartsMode(cartsOverride === true ? 'allow' : cartsOverride === false ? 'hide' : 'inherit');
    setPermAiMode(aiExplicit === true ? 'allow' : aiExplicit === false ? 'hide' : 'inherit');
    setPermissionsStore(store);
  };

  const handleSaveStorePermissions = async () => {
    if (!permissionsStore || isSavingPermissions) return;
    setIsSavingPermissions(true);
    const toPayload = (mode: 'allow' | 'hide' | 'inherit'): boolean | null =>
      mode === 'allow' ? true : mode === 'hide' ? false : null;

    try {
      const res = await updateStorePermissionsAction(permissionsStore.id, {
        marketingPixels: toPayload(permMarketingMode),
        legalPages: toPayload(permLegalMode),
        aiAdvisor: toPayload(permAiMode),
        abandonedCarts: toPayload(permAbandonedCartsMode),
      });
      if (res.success && res.store) {
        setStores((prev) => prev.map((s) => (s.id === permissionsStore.id ? (res.store as any) : s)));
        storeEngine.updateStore(permissionsStore.id, res.store as any);
        toast.success('تم تحديث صلاحيات المتجر بنجاح ✓');
        setPermissionsStore(null);
      } else {
        toast.error(res.error || 'تعذر حفظ الصلاحيات');
      }
    } catch (e: any) {
      toast.error(e?.message || 'حدث خطأ أثناء حفظ الصلاحيات');
    } finally {
      setIsSavingPermissions(false);
    }
  };

  const handleQuickAutoRenewStore = async (store: Store) => {
    if (renewingStoreId) return;
    setRenewingStoreId(store.id);
    try {
      const res = await updateStoreSubscriptionDatesAction({
        storeId: store.id,
        mode: 'auto_month',
        monthsDuration: 1,
        planStatus: 'active',
      });
      if (res.success && res.store) {
        setStores((prev) => prev.map((s) => (s.id === store.id ? (res.store as any) : s)));
        storeEngine.updateStore(store.id, res.store as any);
        const endFormatted = formatSubscriptionDateShort(res.store.planEndDate);
        toast.success(`تم تجديد اشتراك "${store.name}" تلقائياً لمدة شهر من تاريخ اليوم (حتى ${endFormatted}) ✓`, {
          id: `renew-${store.id}`,
        });
        await refreshData();
      } else {
        toast.error(res.error || 'تعذر تجديد الاشتراك', { id: `renew-${store.id}` });
      }
    } catch (e: any) {
      toast.error(e?.message || 'حدث خطأ أثناء تجديد الاشتراك', { id: `renew-${store.id}` });
    } finally {
      setRenewingStoreId(null);
    }
  };

  const handleOpenSubscriptionModal = (store: Store, initialMode: 'auto_month' | 'manual' = 'auto_month') => {
    const autoRange = buildAutoMonthlyRenewalRange(new Date(), 1);
    setSubMode(initialMode);
    if (initialMode === 'auto_month') {
      setSubStartDate(toDateInputValue(autoRange.startDate));
      setSubEndDate(toDateInputValue(autoRange.endDate));
    } else {
      setSubStartDate(toDateInputValue((store as any).planStartDate || store.createdAt || autoRange.startDate));
      setSubEndDate(toDateInputValue((store as any).planEndDate || autoRange.endDate));
    }
    setSubPlanTier((store.planTier as SubscriptionPlanTier) || 'starter');
    setSubPlanStatus('active');
    setSubscriptionModalStore(store);
  };

  const handleSwitchSubMode = (nextMode: 'auto_month' | 'manual') => {
    setSubMode(nextMode);
    if (nextMode === 'auto_month') {
      const autoRange = buildAutoMonthlyRenewalRange(new Date(), 1);
      setSubStartDate(toDateInputValue(autoRange.startDate));
      setSubEndDate(toDateInputValue(autoRange.endDate));
      setSubPlanStatus('active');
    }
  };

  const handleApplyManualPresetMonths = (months: number) => {
    const base = parseSubscriptionBoundaryDate(subStartDate, 'start') || new Date();
    if (!subStartDate) {
      setSubStartDate(toDateInputValue(base));
    }
    setSubEndDate(toDateInputValue(addCalendarMonths(base, months)));
  };

  const handleSaveSubscriptionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subscriptionModalStore || isSavingSubscription) return;

    if (subMode === 'manual') {
      const check = validateManualSubscriptionRange(subStartDate, subEndDate);
      if (!check.valid) {
        toast.error(check.error);
        return;
      }
    }

    setIsSavingSubscription(true);
    try {
      const manualStart = subMode === 'manual' ? parseSubscriptionBoundaryDate(subStartDate, 'start') : null;
      const manualEnd = subMode === 'manual' ? parseSubscriptionBoundaryDate(subEndDate, 'end') : null;

      const res = await updateStoreSubscriptionDatesAction({
        storeId: subscriptionModalStore.id,
        mode: subMode,
        monthsDuration: subMode === 'auto_month' ? 1 : undefined,
        startDate: manualStart ? manualStart.toISOString() : undefined,
        endDate: manualEnd ? manualEnd.toISOString() : undefined,
        planTier: subPlanTier,
        planStatus: subPlanStatus,
      });

      if (res.success && res.store) {
        setStores((prev) =>
          prev.map((s) => (s.id === subscriptionModalStore.id ? (res.store as any) : s))
        );
        storeEngine.updateStore(subscriptionModalStore.id, res.store as any);
        const startLabel = formatSubscriptionDateShort(res.store.planStartDate);
        const endLabel = formatSubscriptionDateShort(res.store.planEndDate);
        toast.success(
          subMode === 'auto_month'
            ? `تم تجديد اشتراك "${subscriptionModalStore.name}" تلقائياً لمدة شهر من تاريخ اليوم (حتى ${endLabel}) ✓`
            : `تم تحديث مدة اشتراك "${subscriptionModalStore.name}" (من ${startLabel} إلى ${endLabel}) ✓`
        );
        setSubscriptionModalStore(null);
        await refreshData();
      } else {
        toast.error(res.error || 'تعذر حفظ بيانات الاشتراك');
      }
    } catch (err: any) {
      toast.error(err?.message || 'حدث خطأ أثناء تحديث الاشتراك');
    } finally {
      setIsSavingSubscription(false);
    }
  };

  // Start editing plan
  const handleStartEditPlan = (plan: SubscriptionPlan) => {
    setEditingPlanId(plan.id);
    setEditPriceUSD(plan.priceMonthlyUSD);
    setEditCommission(plan.commissionRate);
    setEditMaxProducts(plan.maxProducts);
    setEditTrialDays(plan.trialDays || 14);
    setEditName(plan.name);
    setEditNameAr(plan.nameAr);
    setEditFeatures(plan.features || []);
  };

  // Save edited plan
  const handleSavePlan = async (planId: string) => {
    storeEngine.updatePlan(planId, {
      name: editName,
      nameAr: editNameAr,
      priceMonthlyUSD: Number(editPriceUSD),
      priceYearlyUSD: Number(editPriceUSD) * 10,
      commissionRate: Number(editCommission),
      maxProducts: Number(editMaxProducts),
      trialDays: Number(editTrialDays),
      features: editFeatures,
      aiFeatures: editFeatures.includes('ai_advisor'),
    });
    try {
      await updatePlansAction(storeEngine.getPlans());
    } catch (e) {
      console.error('Failed to sync plans to DB:', e);
    }
    setEditingPlanId(null);
    setPlanSaveSuccess(`تم تحديث باقة ${planId.toUpperCase()} وحفظ الصلاحيات بنجاح!`);
    setTimeout(() => setPlanSaveSuccess(null), 3000);
    refreshData();
  };

  const handleAddPlan = async () => {
    const newId = 'plan_' + Date.now();
    const newPlan: SubscriptionPlan = {
      id: newId,
      name: 'باقة جديدة',
      nameAr: 'باقة مخصصة جديدة',
      priceMonthlyUSD: 0,
      priceYearlyUSD: 0,
      commissionRate: 0,
      maxProducts: 100,
      maxOrdersPerMonth: 100,
      customDomainSupport: false,
      aiFeatures: false,
      posSupport: false,
      whatsappAutomation: false,
      prioritySupport: false,
      features: ['dashboard', 'products', 'orders', 'settings', 'subscription'],
    };
    storeEngine.addPlan(newPlan);
    try {
      await updatePlansAction(storeEngine.getPlans());
    } catch (e) {}
    handleStartEditPlan(newPlan);
    refreshData();
  };

  const handleDeletePlan = async (planId: string) => {
    if (confirm('هل أنت متأكد من حذف هذه الباقة كلياً؟ تأكد أنه لا توجد متاجر مرتبطة بها.')) {
      try {
        storeEngine.deletePlan(planId);
        await updatePlansAction(storeEngine.getPlans());
        refreshData();
      } catch (err: any) {
        alert(err.message);
      }
    }
  };

  // Submit Broadcast (Database + Local StoreEngine)
  const handlePublishBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBroadcastTitle || !newBroadcastMsg) return;

    try {
      await fetch('/api/admin/broadcasts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newBroadcastTitle.trim(),
          message: newBroadcastMsg.trim(),
          type: broadcastType
        })
      });
    } catch (apiErr) {
      console.warn('API broadcast error:', apiErr);
    }

    storeEngine.addBroadcast({
      title: newBroadcastTitle,
      message: newBroadcastMsg,
      type: broadcastType as any,
    });
    setNewBroadcastTitle('');
    setNewBroadcastMsg('');
    refreshData();
  };

  const handleDeleteBroadcast = async (id: string) => {
    try {
      await fetch(`/api/admin/broadcasts?id=${id}`, { method: 'DELETE' });
    } catch {}
    storeEngine.deleteBroadcast(id);
    refreshData();
  };

  // Profile Management
  const handleStartEditProfile = () => {
    if (!currentUser) return;
    setEditProfileName(currentUser.name);
    setEditProfileEmail(currentUser.email);
    setEditProfilePhone(currentUser.phone || '');
    setEditProfileAvatar(currentUser.avatarUrl || '');
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    
    const updates = {
      name: editProfileName,
      email: editProfileEmail,
      phone: editProfilePhone,
      avatarUrl: editProfileAvatar,
    };
    
    // Update local immediately for fast UI
    authEngine.updateUser(currentUser.id, updates);
    setCurrentUser({ ...currentUser, ...updates } as User);
    setIsEditingProfile(false);
    
    // Cloud Sync: Push to DB so it appears on other devices (e.g. Phone -> PC)
    try {
      await updateUserAction(currentUser.id, {
        ...updates,
        role: currentUser.role,
        password: currentUser.password
      });
    } catch (error) {
      console.error('Error syncing profile to cloud:', error);
    }
    
    refreshData();
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Create canvas to compress/resize the image before saving to base64
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 300;
        const MAX_HEIGHT = 300;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        
        // Convert to high-quality compressed JPEG base64
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);
        setEditProfileAvatar(compressedBase64);
      };
      if (event.target?.result) {
        img.src = event.target.result as string;
      }
    };
    reader.readAsDataURL(file);
  };

  // Filtered Stores (excluding requests and rejected)
  const filteredStores = stores.filter((s) => {
    // Only show active, suspended, or trial stores in the Stores Monitoring tab
    if (s.planStatus === 'pending_approval' || s.planStatus === 'rejected') return false;

    const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          s.slug.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.city.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchesSearch) return false;

    if (statusFilter === 'all') return true;
    if (statusFilter === 'expiring') {
      const info = getSubscriptionExpiryInfo(s);
      return info.isExpiringSoon;
    }
    if (statusFilter === 'expired') {
      const info = getSubscriptionExpiryInfo(s);
      return info.isExpired && s.planStatus !== 'suspended';
    }
    return s.planStatus === statusFilter;
  });


  const RefreshTabButton = () => (
    <button 
      onClick={handleRefresh}
      disabled={isRefreshing}
      className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slateDark-800 dark:hover:bg-slateDark-700 rounded-xl text-sm font-bold transition-colors shadow-sm disabled:opacity-50"
      title="تحديث البيانات"
    >
      <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline">تحديث</span>
    </button>
  );


  const TabButton = ({ id, label, icon: Icon, badge }: { id: string, label: string, icon: any, badge?: number }) => (
    <button
      onClick={() => { setActiveTab(id as any); setIsMobileMenuOpen(false); }}
      className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl transition-all text-sm font-bold ${
        activeTab === id 
          ? 'bg-brand-600 dark:bg-brand-900 text-slate-900 dark:text-white shadow-lg shadow-brand-500/20' 
          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slateDark-800'
      }`}
    >
      <span className="flex items-center gap-3 min-w-0">
        <Icon className={`w-5 h-5 shrink-0 ${activeTab === id ? 'text-slate-900 dark:text-white' : ''}`} />
        <span className="truncate">{label}</span>
      </span>
      {typeof badge === 'number' && badge > 0 && (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-amber-500 text-white shadow-xs shrink-0">
          {badge}
        </span>
      )}
    </button>
  );

  if (!currentUser) return null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slateDark-950 text-slate-800 dark:text-slate-100 font-sans flex flex-col md:flex-row selection:bg-brand-500 selection:text-slate-900" dir="rtl">
      
      {/* Mobile Header / Menu Toggle */}
      <div className="md:hidden bg-white dark:bg-slateDark-900 border-b border-slate-200 dark:border-slateDark-800 p-4 flex justify-between items-center sticky top-0 z-50">
        <BrandLogo size="sm" href="/seenayhq7x" />
        <button 
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} 
          className="p-2 bg-slate-100 dark:bg-slateDark-800 rounded-lg text-slate-900 dark:text-white"
        >
          {isMobileMenuOpen ? <X /> : <Menu />}
        </button>
      </div>

      {/* Sidebar */}
      <aside className={`${isMobileMenuOpen ? 'block' : 'hidden'} md:block w-full md:w-80 bg-white dark:bg-slateDark-900 border-l border-slate-200 dark:border-slateDark-800 shrink-0 sticky top-0 h-screen overflow-y-auto z-40 transition-all shadow-2xl md:shadow-none`}>
        <div className="p-6 space-y-8 flex flex-col h-full">
           <div className="hidden md:block">
             <BrandLogo size="md" href="/seenayhq7x" />
           </div>
           
           <nav className="space-y-2 flex-1 pt-4 md:border-t border-slate-200 dark:border-slateDark-800">
             <TabButton id="owner" label="بيانات المالك" icon={Crown} />
             <TabButton id="reports" label="التقارير والإحصائيات" icon={TrendingUp} />
             <TabButton id="packages" label="الباقات والاشتراكات" icon={ShoppingBag} />
             <TabButton
               id="requests"
               label="طلبات المتاجر"
               icon={CheckCircle2}
               badge={stores.filter(s => s.planStatus === 'pending_approval').length}
             />
             <TabButton id="stores" label="مراقبة المتاجر" icon={StoreIcon} />
             <TabButton id="broadcasts" label="التنبيهات العامة" icon={Radio} />
             <TabButton id="platform_mode" label="عرض المنصة للعملاء" icon={LayoutGrid} />
             <TabButton id="texts" label="نصوص الموقع" icon={Type} />
             <TabButton id="ai" label="إعدادات الذكاء الاصطناعي" icon={Cpu} />
             <TabButton id="admins" label="إدارة المدراء" icon={Users} />
           </nav>

           <div className="pt-8 space-y-3 border-t border-slate-200 dark:border-slateDark-800">
             <button
                onClick={() => setIsPasswordModalOpen(true)}
                className="w-full px-4 py-3 rounded-2xl text-xs font-bold bg-slate-100 dark:bg-slateDark-800 hover:bg-slate-200 dark:hover:bg-slateDark-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slateDark-700 transition-colors flex items-center gap-2"
              >
                <Lock className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                <span>تغيير كلمة المرور</span>
             </button>
             <button
                onClick={handleLogout}
                className="w-full px-4 py-3 rounded-2xl text-xs font-bold bg-red-950/60 hover:bg-red-900 border border-red-800 text-red-300 transition-colors flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج</span>
             </button>
           </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-4 sm:p-8 lg:p-12 overflow-y-auto w-full max-w-[100vw] relative">
        <div className="max-w-6xl mx-auto space-y-8 animate-fadeIn">
          
          
           
           {/* Tab: Super Admins */}
           {activeTab === 'admins' && (
             <div className="space-y-6 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      إدارة المدراء (الإدارة العليا)
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      إدارة حسابات المدراء الذين يملكون صلاحيات الوصول لهذه اللوحة
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <RefreshTabButton />
                  </div>
                </div>
                <SuperAdminsTab />
             </div>
           )}

           {/* Tab: Website Texts (CMS) */}
           
        {/* Tab: AI Settings */}
        {activeTab === 'ai' && (
          <div className="space-y-6 animate-fadeIn">
            <div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Cpu className="w-6 h-6 text-brand-600" />
                <span>إعدادات مستشار الذكاء الاصطناعي</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">اختر مزود الذكاء الاصطناعي الذي ترغب في استخدامه في المنصة وأدخل مفاتيح الربط (API Keys).</p>
            </div>

            {textsSaveSuccess && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center gap-2">
                <Check className="w-4 h-4" />
                {textsSaveSuccess}
              </div>
            )}

            <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800">
              <div className="space-y-6 max-w-2xl">
                
                {/* Master Global AI Toggle */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slateDark-800/60 border border-slate-200 dark:border-slateDark-700 flex items-center justify-between">
                  <div className="space-y-0.5 pr-1">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-brand-600" />
                      <span>إتاحة خدمات وأزرار الذكاء الاصطناعي في المنصة والمتاجر</span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      عند التعطيل (إخفاء الذكاء الاصطناعي)، تختفي أزرار التوليد التلقائي في كافة المتاجر وتسمح للتاجر بكتابة البيانات يدوياً أو تركها فارغة.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 mr-4">
                    <input
                      type="checkbox"
                      checked={siteTexts['ai_enabled'] !== 'false'}
                      onChange={(e) => setSiteTexts({ ...siteTexts, ai_enabled: e.target.checked ? 'true' : 'false' })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-600"></div>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    المزود (AI Provider)
                  </label>
                  <select
                    value={siteTexts['ai_provider'] || 'gemini'}
                    onChange={(e) => setSiteTexts({...siteTexts, ai_provider: e.target.value})}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slateDark-700 bg-slate-50 dark:bg-slateDark-800 text-slate-900 dark:text-white text-xs outline-none"
                  >
                    <option value="gemini">Google Gemini (مجاني وسريع)</option>
                    <option value="openai">OpenAI ChatGPT (متقدم)</option>
                  </select>
                </div>

                <div className={siteTexts['ai_provider'] === 'openai' ? 'opacity-50 grayscale' : ''}>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    مفتاح Google Gemini (API Key)
                  </label>
                  <input
                    type="password"
                    value={siteTexts['ai_gemini_api_key'] || ''}
                    onChange={(e) => setSiteTexts({...siteTexts, ai_gemini_api_key: e.target.value})}
                    placeholder="AIzaSy..."
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slateDark-700 bg-slate-50 dark:bg-slateDark-800 text-slate-900 dark:text-white text-xs outline-none dir-ltr font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-2">احصل عليه مجاناً من <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-brand-500 underline">Google AI Studio</a></p>
                </div>

                <div className={siteTexts['ai_provider'] !== 'openai' ? 'opacity-50 grayscale' : ''}>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    مفتاح OpenAI (API Key)
                  </label>
                  <input
                    type="password"
                    value={siteTexts['ai_openai_api_key'] || ''}
                    onChange={(e) => setSiteTexts({...siteTexts, ai_openai_api_key: e.target.value})}
                    placeholder="sk-..."
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slateDark-700 bg-slate-50 dark:bg-slateDark-800 text-slate-900 dark:text-white text-xs outline-none dir-ltr font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-2">احصل عليه من <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="text-brand-500 underline">OpenAI Dashboard</a></p>
                </div>

                <button
                  onClick={async () => {
                    setIsSavingTexts(true);
                    const updates = Object.entries(siteTexts).map(([key, value]) => ({ key, value }));
                    const res = await updateSiteContentAction(updates);
                    setIsSavingTexts(false);
                    if (res.success) {
                      setTextsSaveSuccess('تم حفظ إعدادات الذكاء الاصطناعي بنجاح!');
                      setTimeout(() => setTextsSaveSuccess(null), 3000);
                    }
                  }}
                  disabled={isSavingTexts}
                  className="w-full sm:w-auto px-8 py-3 rounded-xl font-bold text-xs bg-brand-600 hover:bg-brand-500 text-white transition-all shadow-md shadow-brand-600/25 flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSavingTexts ? 'جاري الحفظ...' : 'حفظ الإعدادات'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'platform_mode' && (() => {
          const selectedMode = normalizePlatformOfferingMode(siteTexts[PLATFORM_OFFERING_MODE_KEY]);
          const pinnedStoreSlug = normalizeShowcaseSlug(siteTexts[PINNED_SHOWCASE_STORE_SLUG_KEY]);
          const pinnedServiceSlug = normalizeShowcaseSlug(siteTexts[PINNED_SHOWCASE_SERVICE_SLUG_KEY]);
          const heroLaptopImage = siteTexts[LANDING_HERO_LAPTOP_IMAGE_KEY] || '';
          const heroPhoneImage = siteTexts[LANDING_HERO_PHONE_IMAGE_KEY] || '';
          const requireStoreApproval = isStoreApprovalRequired(siteTexts[REQUIRE_STORE_APPROVAL_KEY]);

          const activePhysicalStores = stores.filter((s) => {
            const parsedType = parseJsonObject(s.themeConfig)?.storeType;
            return s.planStatus !== 'suspended' && parsedType !== 'SERVICE';
          });
          const activeServiceStores = stores.filter((s) => {
            const parsedType = parseJsonObject(s.themeConfig)?.storeType;
            return s.planStatus !== 'suspended' && parsedType === 'SERVICE';
          });

          const hasPendingChange = selectedMode !== savedPlatformMode;

          const handleSavePlatformDisplaySettings = async (modeToSave: PlatformOfferingMode) => {
            setIsSavingPlatformMode(true);
            try {
              const res = await updateSiteContentAction([
                {
                  key: PLATFORM_OFFERING_MODE_KEY,
                  value: modeToSave,
                  group: 'platform_display',
                  label: 'وضع العرض الرئيسي للعملاء (صفحة مهنية / متجر / الاثنين معاً)',
                },
                {
                  key: PINNED_SHOWCASE_STORE_SLUG_KEY,
                  value: pinnedStoreSlug,
                  group: 'platform_display',
                  label: 'رابط المتجر الإلكتروني الرسمي المثبت للمعاينة',
                },
                {
                  key: PINNED_SHOWCASE_SERVICE_SLUG_KEY,
                  value: pinnedServiceSlug,
                  group: 'platform_display',
                  label: 'رابط الصفحة المهنية الرسمية المثبتة للمعاينة',
                },
                {
                  key: LANDING_HERO_LAPTOP_IMAGE_KEY,
                  value: heroLaptopImage,
                  group: 'platform_display',
                  label: 'صورة شاشة اللابتوب بأول الصفحة الرئيسية',
                },
                {
                  key: LANDING_HERO_PHONE_IMAGE_KEY,
                  value: heroPhoneImage,
                  group: 'platform_display',
                  label: 'صورة شاشة الجوال بأول الصفحة الرئيسية',
                },
                {
                  key: REQUIRE_STORE_APPROVAL_KEY,
                  value: requireStoreApproval ? 'true' : 'false',
                  group: 'platform_display',
                  label: 'تفعيل المراجعة الأمنية والموافقة المسبقة عند إنشاء المتاجر والصفحات المهنية',
                },
              ]);
              if (res.success) {
                setSavedPlatformMode(modeToSave);
                setSiteTexts(prev => ({ ...prev, [PLATFORM_OFFERING_MODE_KEY]: modeToSave }));
                toast.success('تم حفظ إعدادات العرض والنماذج المثبتة وصور الواجهة بنجاح');
              } else {
                toast.error(res.error || 'تعذر حفظ إعداد العرض');
              }
            } finally {
              setIsSavingPlatformMode(false);
            }
          };

          return (
            <div className="space-y-6 animate-fadeIn">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slateDark-800 pb-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                    <LayoutGrid className="w-6 h-6 text-teal-600" />
                    <span>توجيه المنصة وخيارات العرض والنماذج المثبتة</span>
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    اختر وضع المنصة، ثبّت متجرك وصفحتك المهنية الحقيقية للمعاينة داخل اللابتوب، وارفع صور اللابتوب والجوال في الواجهة الرئيسية
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <RefreshTabButton />
                </div>
              </div>

              {/* Active Status Banner */}
              <div className="rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                    <Monitor className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">الوضع المفعل حالياً للزوار على الموقع:</div>
                    <div className="text-base font-black text-slate-900 dark:text-white mt-0.5">
                      {PLATFORM_OFFERING_OPTIONS.find(o => o.id === savedPlatformMode)?.title}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSavePlatformDisplaySettings(selectedMode)}
                  disabled={isSavingPlatformMode}
                  className="px-6 py-3 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs sm:text-sm shadow-lg shadow-teal-600/20 active:scale-95 transition-all disabled:opacity-50 shrink-0"
                >
                  {isSavingPlatformMode
                    ? 'جاري الحفظ والتطبيق...'
                    : hasPendingChange
                      ? 'حفظ وتطبيق جميع الإعدادات ✓'
                      : 'حفظ جميع إعدادات العرض ✓'}
                </button>
              </div>

              {/* 3 Selectable Display Mode Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {PLATFORM_OFFERING_OPTIONS.map((option) => {
                  const isSelected = selectedMode === option.id;
                  const isLiveSaved = savedPlatformMode === option.id;
                  const IconComp =
                    option.id === 'service_only'
                      ? Briefcase
                      : option.id === 'store_only'
                        ? StoreIcon
                        : LayoutGrid;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() =>
                        setSiteTexts(prev => ({
                          ...prev,
                          [PLATFORM_OFFERING_MODE_KEY]: option.id,
                        }))
                      }
                      className={`text-right rounded-3xl p-6 border-2 transition-all flex flex-col justify-between gap-5 ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/40 dark:bg-teal-950/30 shadow-xl ring-2 ring-teal-500/20'
                          : 'border-slate-200 dark:border-slateDark-800 bg-white dark:bg-slateDark-900 hover:border-teal-400/60'
                      }`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                            isSelected
                              ? 'bg-teal-600 text-white shadow-md shadow-teal-600/25'
                              : 'bg-slate-100 dark:bg-slateDark-800 text-slate-600 dark:text-slate-300'
                          }`}>
                            <IconComp className="w-6 h-6" />
                          </div>
                          <div className="flex flex-col items-end gap-1.5">
                            <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slateDark-800 text-slate-600 dark:text-slate-300">
                              {option.badge}
                            </span>
                            {isLiveSaved && (
                              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                مفعل الآن ✓
                              </span>
                            )}
                          </div>
                        </div>

                        <div>
                          <h3 className="text-base font-black text-slate-900 dark:text-white leading-snug">
                            {option.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                            {option.desc}
                          </p>
                        </div>

                        <ul className="space-y-2 pt-1">
                          {option.bullets.map((b, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 font-medium">
                              <Check className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className={`w-full py-2.5 rounded-xl text-center text-xs font-black transition-colors ${
                        isSelected
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-100 dark:bg-slateDark-800 text-slate-600 dark:text-slate-300'
                      }`}>
                        {isSelected ? '✓ محدد للاعتماد' : 'اختر هذا الوضع'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Section B: Pinned Live Showcase Store & Service Profile */}
              <div className="rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 p-6 space-y-5 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slateDark-800 pb-4">
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <StoreIcon className="w-5 h-5 text-teal-600" />
                      <span>تثبيت النماذج الحية في اللابتوب التفاعلي</span>
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      اختر متجرك وصفحتك المهنية الحقيقية ليتم عرضهما مباشرة للزوار داخل اللابتوب (بينما يظل تبويب «لوحة تحكم التاجر» محاكاة آمنة باسم ومنتجات متجرك دون كشف أو تعديل بياناتك)
                    </p>
                  </div>
                  <Link
                    href="/create-store"
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-bold hover:bg-teal-100 transition-colors shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إنشاء نموذج جديد</span>
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Pinned Store Select */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                        <ShoppingBag className="w-4 h-4 text-teal-600" />
                        <span>المتجر الإلكتروني الرسمي المثبّت</span>
                      </label>
                      {pinnedStoreSlug && (
                        <Link
                          href={`/store/${pinnedStoreSlug}`}
                          target="_blank"
                          className="text-[11px] font-bold text-teal-600 hover:underline flex items-center gap-1"
                        >
                          <span>فتح الصفحة</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                    <select
                      aria-label="المتجر الإلكتروني الرسمي المثبّت"
                      value={pinnedStoreSlug}
                      onChange={(e) =>
                        setSiteTexts(prev => ({
                          ...prev,
                          [PINNED_SHOWCASE_STORE_SLUG_KEY]: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-700 text-slate-900 dark:text-white outline-none focus:border-teal-500"
                    >
                      <option value="">العرض التجريبي الافتراضي (بدون ربط متجر محدد)</option>
                      {activePhysicalStores.map((s) => (
                        <option key={s.id} value={s.slug}>
                          {s.name} — (/store/{s.slug})
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {activePhysicalStores.length === 0
                        ? 'لا توجد متاجر إلكترونية نشطة حالياً — أنشئ متجراً رسمياً من «إنشاء نموذج جديد» ثم اختره هنا.'
                        : 'عند اختيار متجر هنا، يرى الزائر داخل اللابتوب صفحة متجرك الحقيقية بكامل منتجاتها وأسعارها.'}
                    </p>
                  </div>

                  {/* Pinned Service Profile Select */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Briefcase className="w-4 h-4 text-teal-600" />
                        <span>الصفحة المهنية الرسمية المثبّتة</span>
                      </label>
                      {pinnedServiceSlug && (
                        <Link
                          href={`/store/${pinnedServiceSlug}`}
                          target="_blank"
                          className="text-[11px] font-bold text-teal-600 hover:underline flex items-center gap-1"
                        >
                          <span>فتح الصفحة</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                    <select
                      aria-label="الصفحة المهنية الرسمية المثبّتة"
                      value={pinnedServiceSlug}
                      onChange={(e) =>
                        setSiteTexts(prev => ({
                          ...prev,
                          [PINNED_SHOWCASE_SERVICE_SLUG_KEY]: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-700 text-slate-900 dark:text-white outline-none focus:border-teal-500"
                    >
                      <option value="">العرض التجريبي الافتراضي (بدون ربط صفحة مهنية محددة)</option>
                      {activeServiceStores.map((s) => (
                        <option key={s.id} value={s.slug}>
                          {s.name} — (/store/{s.slug})
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {activeServiceStores.length === 0
                        ? 'لا توجد صفحات مهنية نشطة حالياً — أنشئ بروفايل خدمات مهنية أولاً ثم ثبّته هنا.'
                        : 'عند اختيار صفحة مهنية هنا، يرى الزائر داخل اللابتوب بروفايلك المهني الحقيقي أمام عملائك.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Section C: Custom Hero Device Images (Laptop + Overlapping Phone) */}
              <div className="rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 p-6 space-y-5 shadow-sm">
                <div className="border-b border-slate-100 dark:border-slateDark-800 pb-4">
                  <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-teal-600" />
                    <span>صور العرض بأول الصفحة الرئيسية (اللابتوب والجوال)</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    ارفع صوراً خاصة بك لتظهر داخل اللابتوب الصغير والجوال المتداخل في مقدمة الصفحة الرئيسية (بدل شعار السماعة والبطاقة الافتراضية)
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <ImageUploader
                      value={heroLaptopImage}
                      onChange={(url) =>
                        setSiteTexts(prev => ({
                          ...prev,
                          [LANDING_HERO_LAPTOP_IMAGE_KEY]: url,
                        }))
                      }
                      label="صورة شاشة اللابتوب بأول الصفحة (بدل السماعة)"
                      successSubtitle="ستظهر هذه الصورة مباشرة داخل اللابتوب الصغير بأول الصفحة"
                    />
                    {heroLaptopImage && (
                      <button
                        type="button"
                        onClick={() =>
                          setSiteTexts(prev => ({
                            ...prev,
                            [LANDING_HERO_LAPTOP_IMAGE_KEY]: '',
                          }))
                        }
                        className="text-xs font-bold text-rose-500 hover:underline"
                      >
                        ✕ إزالة صورة اللابتوب والعودة للشكل الافتراضي
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <ImageUploader
                      value={heroPhoneImage}
                      onChange={(url) =>
                        setSiteTexts(prev => ({
                          ...prev,
                          [LANDING_HERO_PHONE_IMAGE_KEY]: url,
                        }))
                      }
                      label="صورة شاشة الجوال المتداخلة بأول الصفحة"
                      successSubtitle="ستظهر هذه الصورة مباشرة داخل الجوال بأول الصفحة"
                    />
                    {heroPhoneImage && (
                      <button
                        type="button"
                        onClick={() =>
                          setSiteTexts(prev => ({
                            ...prev,
                            [LANDING_HERO_PHONE_IMAGE_KEY]: '',
                          }))
                        }
                        className="text-xs font-bold text-rose-500 hover:underline"
                      >
                        ✕ إزالة صورة الجوال والعودة للشكل الافتراضي
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Security Gate: Require Super Admin Approval on New Stores */}
              <div className="rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div className="flex items-start gap-3.5">
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    requireStoreApproval
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                      : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  }`}>
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                      المراجعة الأمنية والموافقة المسبقة قبل نشر المتاجر الجديدة
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      عند التفعيل: تبقى أي متاجر أو صفحات مهنية جديدة بحالة «تحت المراجعة» وتصل تلقائياً إلى تبويب «طلبات المتاجر» ولا تُنشر للعامة إلا بعد موافقتك.
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-3 cursor-pointer shrink-0 select-none bg-slate-50 dark:bg-slateDark-950 px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slateDark-800">
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                    {requireStoreApproval ? 'مفعّلة (آمن ✓)' : 'معطّلة (نشر فوري)'}
                  </span>
                  <input
                    type="checkbox"
                    checked={requireStoreApproval}
                    onChange={(e) =>
                      setSiteTexts((prev) => ({
                        ...prev,
                        [REQUIRE_STORE_APPROVAL_KEY]: e.target.checked ? 'true' : 'false',
                      }))
                    }
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                </label>
              </div>

              {/* Impact Note + Bottom Save */}
              <div className="rounded-2xl bg-slate-100/80 dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                  <strong>تذكير:</strong> اضغط على <strong>حفظ جميع إعدادات العرض</strong> بعد تعديل الوضع أو تثبيت الصفحات أو رفع الصور ليتم تطبيقها فوراً على الصفحة الرئيسية.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSavePlatformDisplaySettings(selectedMode)}
                    disabled={isSavingPlatformMode}
                    className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs shadow-md transition-all disabled:opacity-50"
                  >
                    {isSavingPlatformMode ? 'جاري الحفظ...' : 'حفظ التغييرات الآن ✓'}
                  </button>
                  <Link
                    href="/"
                    target="_blank"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-slateDark-800 border border-slate-200 dark:border-slateDark-700 font-bold text-slate-700 dark:text-slate-200 hover:border-teal-500 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-teal-600" />
                    <span>معاينة الموقع</span>
                  </Link>
                </div>
              </div>
            </div>
          );
        })()}

        {activeTab === 'texts' && (
             <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      نصوص الموقع (CMS)
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      إدارة جميع النصوص المعروضة في الصفحات العامة
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <RefreshTabButton />
                    {textsSaveSuccess && (
                      <span className="text-xs font-bold text-emerald-400 bg-emerald-950/60 px-4 py-2 rounded-xl border border-emerald-800 animate-pulse">
                        {textsSaveSuccess}
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slateDark-900 p-6 rounded-3xl border border-slate-200 dark:border-slateDark-800 shadow-sm space-y-6">
                  
                  <div className="space-y-4 border-b border-slate-100 dark:border-slateDark-800 pb-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: الترويسة الرئيسية (Hero Section)</h3>
                    
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">الجملة الترحيبية العلوية (الشارة)</label>
                      <input
                        type="text"
                        value={siteTexts['landing_hero_badge'] ?? 'منصة سِين'}
                        onChange={(e) => setSiteTexts({ ...siteTexts, landing_hero_badge: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors"
                      />
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">العنوان الرئيسي (الجزء الأول باللون الداكن)</label>
                        <input
                          type="text"
                          value={siteTexts['landing_hero_title_1'] ?? 'كل ما تقدمه،'}
                          onChange={(e) => setSiteTexts({ ...siteTexts, landing_hero_title_1: e.target.value })}
                          className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">العنوان الرئيسي (الجزء الثاني باللون الفيروزي)</label>
                        <input
                          type="text"
                          value={siteTexts['landing_hero_title_2'] ?? 'يبدأ من مساحة خاصة به.'}
                          onChange={(e) => setSiteTexts({ ...siteTexts, landing_hero_title_2: e.target.value })}
                          className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">النص الفرعي (الوصف)</label>
                      <textarea
                        rows={3}
                        value={siteTexts['landing_hero_subtitle'] ?? 'سواء كنت تاجراً تبيع المنتجات، أو مستقلاً تقدم الخدمات، أو مستشاراً وخبيراً تبيع خبرتك ومعرفتك، تمنحك سِين الأدوات لإنشاء مساحتك الرقمية وعرض ما تقدمه والبيع عبر الإنترنت.'}
                        onChange={(e) => setSiteTexts({ ...siteTexts, landing_hero_subtitle: e.target.value })}
                        className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-b border-slate-100 dark:border-slateDark-800 pb-6">
                    <button
                      onClick={async () => {
                        setIsSavingTexts(true);
                        const updates = Object.entries(siteTexts).map(([key, value]) => ({ key, value }));
                        const res = await updateSiteContentAction(updates);
                        setIsSavingTexts(false);
                        if (res.success) {
                          setTextsSaveSuccess('تم حفظ نصوص الموقع بنجاح!');
                          setTimeout(() => setTextsSaveSuccess(null), 3000);
                        }
                      }}
                      disabled={isSavingTexts}
                      className="px-8 py-3 rounded-xl bg-brand-600 dark:bg-brand-900 hover:bg-brand-700 text-white font-bold text-sm shadow-xl shadow-brand-500/20 active:scale-95 transition-all disabled:opacity-50"
                    >
                      {isSavingTexts ? 'جاري الحفظ...' : 'حفظ جميع التعديلات'}
                    </button>
                  </div>

                  <div className="space-y-4 border-b border-slate-100 dark:border-slateDark-800 pb-6 mt-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: مراحل إنشاء المتجر</h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                      {/* Step 1 */}
                      <div className="space-y-3 p-4 border border-brand-200 dark:border-brand-900/50 rounded-2xl bg-slate-50/50 dark:bg-slate-800/30">
                        <div className="text-[11px] font-black text-brand-600">الخطوة 1</div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">العنوان</label>
                          <input type="text" value={siteTexts['step1_title'] || 'وثّق حسابك'} onChange={(e) => setSiteTexts({ ...siteTexts, step1_title: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">الوصف</label>
                          <textarea rows={2} value={siteTexts['step1_desc'] || 'قم بتسجيل الدخول بأمان عبر حساب Google الخاص بك بثوانٍ معدودة أو أنشئ حساباً جديداً.'} onChange={(e) => setSiteTexts({ ...siteTexts, step1_desc: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                      </div>

                      {/* Step 2 */}
                      <div className="space-y-3 p-4 border border-brand-200 dark:border-brand-900/50 rounded-2xl bg-slate-50/50 dark:bg-slate-800/30">
                        <div className="text-[11px] font-black text-brand-600">الخطوة 2</div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">العنوان</label>
                          <input type="text" value={siteTexts['step2_title'] || 'تفاصيل المتجر'} onChange={(e) => setSiteTexts({ ...siteTexts, step2_title: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">الوصف</label>
                          <textarea rows={2} value={siteTexts['step2_desc'] || 'اختر اسم متجرك ورابطه الفريد، وحدد نشاطك التجاري ورقم الواتساب للطلبات.'} onChange={(e) => setSiteTexts({ ...siteTexts, step2_desc: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                      </div>

                      {/* Step 3 */}
                      <div className="space-y-3 p-4 border border-brand-200 dark:border-brand-900/50 rounded-2xl bg-slate-50/50 dark:bg-slate-800/30">
                        <div className="text-[11px] font-black text-brand-600">الخطوة 3</div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">العنوان</label>
                          <input type="text" value={siteTexts['step3_title'] || 'اختر القالب والهوية'} onChange={(e) => setSiteTexts({ ...siteTexts, step3_title: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">الوصف</label>
                          <textarea rows={2} value={siteTexts['step3_desc'] || 'استعرض القوالب الجاهزة، وارفع شعارك الخاص ليتناسب تصميم المتجر مع هويتك فوراً.'} onChange={(e) => setSiteTexts({ ...siteTexts, step3_desc: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                      </div>

                      {/* Step 4 */}
                      <div className="space-y-3 p-4 border border-brand-200 dark:border-brand-900/50 rounded-2xl bg-slate-50/50 dark:bg-slate-800/30">
                        <div className="text-[11px] font-black text-brand-600">الخطوة 4</div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">العنوان</label>
                          <input type="text" value={siteTexts['step4_title'] || 'جاهز للانطلاق!'} onChange={(e) => setSiteTexts({ ...siteTexts, step4_title: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[10px] font-bold text-slate-500">الوصف</label>
                          <textarea rows={2} value={siteTexts['step4_desc'] || 'اكتمل الإعداد! سيتم توجيهك للوحة تحكم متجرك لإضافة منتجاتك واستقبال الطلبات.'} onChange={(e) => setSiteTexts({ ...siteTexts, step4_desc: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border outline-none" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 border-b border-slate-100 dark:border-slateDark-800 pb-6 mt-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: خطط الأسعار والعملات (Pricing & Currencies)</h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/50 dark:bg-slate-800/30 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">سعر الصرف: الدولار مقابل اليمني</label>
                        <input type="text" value={siteTexts['rate_usd_yer'] || '1910'} onChange={(e) => setSiteTexts({ ...siteTexts, rate_usd_yer: e.target.value })} placeholder="مثال: 1910" className="w-full px-4 py-2.5 text-sm rounded-xl bg-white dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">سعر الصرف: السعودي مقابل اليمني</label>
                        <input type="text" value={siteTexts['rate_sar_yer'] || '535'} onChange={(e) => setSiteTexts({ ...siteTexts, rate_sar_yer: e.target.value })} placeholder="مثال: 535" className="w-full px-4 py-2.5 text-sm rounded-xl bg-white dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                    </div>

                    
                  </div>

                  <div className="space-y-4 border-b border-slate-100 dark:border-slateDark-800 pb-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: الأسئلة الشائعة (FAQ)</h3>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">العنوان الرئيسي</label>
                      <input type="text" value={siteTexts['faq_title'] || 'أسئلة شائعة'} onChange={(e) => setSiteTexts({ ...siteTexts, faq_title: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">النص الفرعي</label>
                      <textarea rows={2} value={siteTexts['faq_subtitle'] || 'ستجد معظم أسئلتك وتساؤلاتك هنا. إن لم تجد سؤالك في هذه القائمة رجاء لا تتردد في الاتصال بنا'} onChange={(e) => setSiteTexts({ ...siteTexts, faq_subtitle: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    
                    <div className="space-y-3 mt-4">
                      {[
                        { q: 'ما هي منصة سِين؟', a: 'سِين هي منصة تجارة إلكترونية سحابية متكاملة تتيح لك إنشاء متجرك الإلكتروني الخاص في اليمن بسهولة، وإدارته بشكل كامل دون الحاجة لأي خبرة برمجية.' },
                        { q: 'ما هي ميزات منصة سِين؟', a: 'توفر المنصة تصميمات جاهزة، إدارة للمخزون والطلبات، نظام تسعير متعدد العملات (صنعاء، عدن، سعودي)، وربط مع بوابات الدفع المحلية مثل الكريمي وجوالي وون كاش.' },
                        { q: 'كيف يمكنني إنشاء حساب ومتجر؟', a: 'يمكنك البدء فوراً بالنقر على "أنشئ متجرك مجاناً" وتعبئة بياناتك الأساسية، وسيتم تجهيز متجرك وإطلاقه خلال دقائق معدودة.' },
                        { q: 'هل يمكنني ربط طرق دفع محلية يمنية؟', a: 'نعم، المنصة مجهزة للربط المباشر مع أشهر طرق الدفع والمحافظ الإلكترونية في اليمن لتسهيل استلام أموالك من عملائك.' },
                        { q: 'هل أستطيع استخدام اسم نطاق (Domain) خاص بي؟', a: 'بالتأكيد، يمكنك في الباقات المتقدمة ربط متجرك باسم نطاق خاص بك (مثل www.yourstore.com) لتعزيز علامتك التجارية.' },
                        { q: 'هل تأخذ المنصة عمولة على المبيعات؟', a: 'لا، منصة سِين لا تفرض أي عمولات خفية على مبيعاتك. أنت تدفع فقط قيمة الاشتراك الشهري أو السنوي للباقة التي تختارها.' },
                        { q: 'ما هي وسائل الدفع المتاحة للاشتراك في المنصة؟', a: 'نوفر خيارات دفع متعددة تناسب الجميع في اليمن، بما في ذلك الحوالات البنكية المباشرة عبر الكريمي، القطيبي، أو عبر المحافظ الإلكترونية.' }
                      ].map((defaultItem, index) => {
                        const num = index + 1;
                        return (
                          <div key={num} className="p-3 border rounded-xl bg-slate-50/50 dark:bg-slate-800/20">
                            <div className="text-[10px] font-bold mb-2 flex justify-between">
                              <span>السؤال والجواب رقم {num}</span>
                            </div>
                            <input type="text" placeholder={`السؤال ${num}`} value={siteTexts[`faq_q${num}`] !== undefined ? siteTexts[`faq_q${num}`] : defaultItem.q} onChange={(e) => setSiteTexts({ ...siteTexts, [`faq_q${num}`]: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border mb-2 outline-none font-bold text-slate-800 dark:text-white" />
                            <textarea rows={2} placeholder={`الإجابة ${num}`} value={siteTexts[`faq_a${num}`] !== undefined ? siteTexts[`faq_a${num}`] : defaultItem.a} onChange={(e) => setSiteTexts({ ...siteTexts, [`faq_a${num}`]: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border outline-none text-slate-600 dark:text-slate-300" />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-4 border-b border-slate-100 dark:border-slateDark-800 pb-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: مرشد الباقات (Quiz)</h3>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">الشارة (Badge)</label>
                      <input type="text" value={siteTexts['quiz_badge'] || 'مرشد الباقات السريع'} onChange={(e) => setSiteTexts({ ...siteTexts, quiz_badge: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">العنوان (Title)</label>
                      <input type="text" value={siteTexts['quiz_title'] || 'أيّ باقة تناسب حجم تجارتك؟ 🤔'} onChange={(e) => setSiteTexts({ ...siteTexts, quiz_title: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">النص الفرعي (Subtitle)</label>
                      <input type="text" value={siteTexts['quiz_subtitle'] || 'أجب على سؤالين وسنرشّح لك الباقة الأنسب فورياً'} onChange={(e) => setSiteTexts({ ...siteTexts, quiz_subtitle: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                  </div>

                  <div className="space-y-4 border-b border-slate-100 dark:border-slateDark-800 pb-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: الخدمات الإضافية (Services)</h3>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">الشارة (Badge)</label>
                      <input type="text" value={siteTexts['services_badge'] || 'خدمات إضافية عند الطلب'} onChange={(e) => setSiteTexts({ ...siteTexts, services_badge: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">العنوان (Title)</label>
                      <input type="text" value={siteTexts['services_title'] || 'تحتاج خدمات خاصة تتجاوز باقة الاشتراك؟'} onChange={(e) => setSiteTexts({ ...siteTexts, services_title: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">النص الفرعي (Subtitle)</label>
                      <textarea rows={2} value={siteTexts['services_subtitle'] || 'تصميم هوية مخصصة، نقل بياناتك، أو تطوير برمجيات خاصة بأسعار واضحة وشفافة'} onChange={(e) => setSiteTexts({ ...siteTexts, services_subtitle: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>

                    <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[
                        { title: 'تصميم قالب مخصص', desc: 'قالب فريد بهويتك الكاملة يصممه خبراؤنا بناءً على طلبك ويسلّم جاهزاً خلال أسبوعين.' },
                        { title: 'ساعات تطوير مخصصة', desc: 'ربط أنظمة محاسبية، تكاملات مع بوابات دفع بنكية خاصة، وتطوير خصائص حصرية بالساعة.' },
                        { title: 'تأهيل وإرشاد فريقك', desc: 'جلسات إرشاد وتأهيل عملي مباشر لفريق عملك على إدارة المخازن والشحن وتقارير الأداء.' },
                        { title: '', desc: '' },
                        { title: '', desc: '' },
                        { title: '', desc: '' }
                      ].map((defaultItem, index) => {
                        const num = index + 1;
                        return (
                          <div key={num} className="p-3 border rounded-xl bg-slate-50/50 dark:bg-slate-800/20">
                            <div className="text-[10px] font-bold mb-2">الخدمة الإضافية رقم {num}</div>
                            <input type="text" placeholder={`عنوان الخدمة ${num}`} value={siteTexts[`service_title${num}`] !== undefined ? siteTexts[`service_title${num}`] : defaultItem.title} onChange={(e) => setSiteTexts({ ...siteTexts, [`service_title${num}`]: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border mb-2 outline-none font-bold text-slate-800 dark:text-white" />
                            <textarea rows={2} placeholder={`وصف الخدمة ${num}`} value={siteTexts[`service_desc${num}`] !== undefined ? siteTexts[`service_desc${num}`] : defaultItem.desc} onChange={(e) => setSiteTexts({ ...siteTexts, [`service_desc${num}`]: e.target.value })} className="w-full px-3 py-2 text-xs rounded-lg border outline-none text-slate-600 dark:text-slate-300" />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-4 pb-4">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: المقارنة (Compare)</h3>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">العنوان (Title)</label>
                      <input type="text" value={siteTexts['compare_title'] || 'مقارنة تفصيلية شاملة لكافة الميزات'} onChange={(e) => setSiteTexts({ ...siteTexts, compare_title: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-500">النص الفرعي (Subtitle)</label>
                      <input type="text" value={siteTexts['compare_subtitle'] || 'تعرف على تفاصيل كل ميزة بدقة في باقات سِين لاختيار ما يلائم طموحك التجاري'} onChange={(e) => setSiteTexts({ ...siteTexts, compare_subtitle: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                    </div>
                  </div>

                  <div className="space-y-4 pb-4 border-t border-slate-100 dark:border-slateDark-800 pt-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">إدارة جدول المقارنة التفصيلي</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      يمكنك هنا تعديل مزايا الباقات وتوفرها. استخدم "✓" لتأكيد توفر الميزة، أو "✗" لعدم توفرها، أو اكتب نصاً مخصصاً (مثل: حتى 10 موظفين).
                    </p>
                    
                    <div className="space-y-6 mt-4">
                      {compareData.map((cat, catIdx) => (
                        <div key={cat.id} className="p-4 border border-slate-200 dark:border-slate800 rounded-2xl bg-white dark:bg-slateDark-900 shadow-sm">
                          <div className="flex items-center gap-2 mb-4">
                            <input
                              type="text"
                              value={cat.title}
                              onChange={(e) => {
                                const newData = [...compareData];
                                newData[catIdx].title = e.target.value;
                                handleCompareDataChange(newData);
                              }}
                              className="px-3 py-1.5 text-sm font-black bg-slate-100 dark:bg-slate-800 rounded-lg outline-none text-brand-600 dark:text-brand-400 flex-1"
                            />
                          </div>
                          
                          <div className="space-y-3">
                            {cat.features.map((feat, featIdx) => (
                              <div key={feat.id} className="grid grid-cols-1 lg:grid-cols-4 gap-2 lg:gap-4 items-center p-3 rounded-xl bg-slate-50 dark:bg-slate-800/30 border border-slate-100 dark:border-slate-800/50">
                                <div className="lg:col-span-1">
                                  <input
                                    type="text"
                                    value={feat.name}
                                    placeholder="اسم الميزة"
                                    onChange={(e) => {
                                      const newData = [...compareData];
                                      newData[catIdx].features[featIdx].name = e.target.value;
                                      handleCompareDataChange(newData);
                                    }}
                                    className="w-full px-2 py-1.5 text-xs font-bold bg-transparent outline-none border-b border-transparent focus:border-brand-500 transition-colors"
                                  />
                                </div>
                                <div className="lg:col-span-3 grid grid-cols-3 gap-2">
                                  {['starter', 'marketing', 'pro'].map((planKey, pIdx) => {
                                    const val = feat[planKey as keyof typeof feat];
                                    return (
                                      <div key={planKey} className="relative group">
                                        <div className="absolute -top-5 right-0 text-[9px] text-slate-400 font-bold">
                                          {pIdx === 0 ? 'التجارية' : pIdx === 1 ? 'التسويقية' : 'الاحترافية'}
                                        </div>
                                        <div className="flex bg-white dark:bg-slateDark-950 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                                          <input
                                            type="text"
                                            value={val}
                                            onChange={(e) => {
                                              const newData = [...compareData];
                                              (newData[catIdx].features[featIdx] as any)[planKey] = e.target.value;
                                              handleCompareDataChange(newData);
                                            }}
                                            className="w-full px-2 py-1.5 text-xs font-bold text-center outline-none bg-transparent"
                                          />
                                          <div className="flex flex-col border-r border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                                            <button 
                                              onClick={() => {
                                                const newData = [...compareData];
                                                (newData[catIdx].features[featIdx] as any)[planKey] = '✓';
                                                handleCompareDataChange(newData);
                                              }}
                                              title="صح"
                                              className="px-1.5 py-0.5 text-[10px] text-emerald-500 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-bold border-b border-slate-100 dark:border-slate-800"
                                            >✓</button>
                                            <button 
                                              onClick={() => {
                                                const newData = [...compareData];
                                                (newData[catIdx].features[featIdx] as any)[planKey] = '✗';
                                                handleCompareDataChange(newData);
                                              }}
                                              title="خطأ"
                                              className="px-1.5 py-0.5 text-[10px] text-slate-400 hover:text-red-500 hover:bg-red-100 dark:hover:bg-red-900/50 font-bold"
                                            >✗</button>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 pb-4 border-t border-slate-100 dark:border-slateDark-800 pt-6">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white border-r-2 border-brand-500 pr-3">القسم: تذييل الموقع وخدمة العملاء (Footer & Contact)</h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">اسم الفرع / الموقع</label>
                        <input type="text" value={siteTexts['footer_branch_name'] || 'الفرع الرئيسي: صنعاء - شارع الأصبحي'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_branch_name: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رقم الهاتف 1</label>
                        <input type="text" value={siteTexts['footer_phone_1'] || '967-770-000-000'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_phone_1: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رقم الهاتف 2</label>
                        <input type="text" value={siteTexts['footer_phone_2'] || '967-01-000-000'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_phone_2: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رقم الواتساب</label>
                        <input type="text" value={siteTexts['footer_whatsapp'] || '967-730-000-000'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_whatsapp: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">البريد الإلكتروني</label>
                        <input type="email" value={siteTexts['footer_email'] || 'hello@seen.com'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_email: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">أوقات العمل</label>
                        <input type="text" value={siteTexts['footer_hours'] || 'السبت - الخميس: 9 ص - 10 م'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_hours: e.target.value })} className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                    </div>
                    
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-6 border-t dark:border-slateDark-800 pt-4">روابط وسائل التواصل الاجتماعي</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رابط LinkedIn</label>
                        <input type="url" value={siteTexts['footer_social_linkedin'] || '#'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_social_linkedin: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رابط Facebook</label>
                        <input type="url" value={siteTexts['footer_social_facebook'] || '#'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_social_facebook: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رابط YouTube</label>
                        <input type="url" value={siteTexts['footer_social_youtube'] || '#'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_social_youtube: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رابط TikTok</label>
                        <input type="url" value={siteTexts['footer_social_tiktok'] || '#'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_social_tiktok: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رابط X (Twitter)</label>
                        <input type="url" value={siteTexts['footer_social_x'] || '#'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_social_x: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-500">رابط Instagram</label>
                        <input type="url" value={siteTexts['footer_social_instagram'] || '#'} onChange={(e) => setSiteTexts({ ...siteTexts, footer_social_instagram: e.target.value })} dir="ltr" className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500" />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-4 border-t border-slate-100 dark:border-slateDark-800">
                    <button
                      onClick={async () => {
                        setIsSavingTexts(true);
                        const updates = Object.entries(siteTexts).map(([key, value]) => ({ key, value }));
                        const res = await updateSiteContentAction(updates);
                        setIsSavingTexts(false);
                        if (res.success) {
                          setTextsSaveSuccess('تم حفظ نصوص الموقع بنجاح!');
                          setTimeout(() => setTextsSaveSuccess(null), 3000);
                        }
                      }}
                      disabled={isSavingTexts}
                      className="px-8 py-3 rounded-xl bg-brand-600 dark:bg-brand-900 hover:bg-brand-700 text-white font-bold text-sm shadow-xl shadow-brand-500/20 active:scale-95 transition-all disabled:opacity-50"
                    >
                      {isSavingTexts ? 'جاري الحفظ...' : 'حفظ جميع التعديلات ونشرها'}
                    </button>
                  </div>

                </div>
             </div>
           )}
           
           {/* Tab 1: Owner Data */}
           {activeTab === 'owner' && (
             <div className="space-y-6">
                <div className="border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div className="flex items-center justify-between w-full">
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      بيانات المالك
                    </h1>
                    <RefreshTabButton />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    الصفحة الشخصية للمدير المتصل بالمنصة
                  </p>
                </div>
                
                <div className="p-8 rounded-3xl bg-white dark:bg-slateDark-900 border border-brand-200 dark:border-brand-800 shadow-xl max-w-2xl relative">
                  {!isEditingProfile && (
                    <button
                      onClick={handleStartEditProfile}
                      className="absolute top-6 left-6 p-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 text-slate-500 hover:text-brand-600 border border-slate-200 dark:border-slateDark-700 transition-colors"
                      title="تعديل الملف الشخصي"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                  )}
                  
                  {isEditingProfile ? (
                    <form onSubmit={handleSaveProfile} className="space-y-4">
                      <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
                        <div className="space-y-2">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">الصورة الشخصية</label>
                          <input 
                            type="file" 
                            accept="image/*"
                            onChange={handleAvatarUpload}
                            className="w-full md:w-64 px-4 py-3 text-xs rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700 hover:file:bg-brand-100 cursor-pointer" 
                          />
                        </div>
                        {editProfileAvatar && (
                          <img src={editProfileAvatar} alt="preview" className="w-20 h-20 rounded-2xl object-cover border-2 border-brand-200" />
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                        <div className="space-y-1">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">الاسم الكامل</label>
                          <input 
                            type="text" 
                            required 
                            value={editProfileName} 
                            onChange={(e) => setEditProfileName(e.target.value)}
                            className="w-full px-4 py-3 text-xs rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500" 
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">البريد الإلكتروني</label>
                          <input 
                            type="email" 
                            required 
                            value={editProfileEmail} 
                            onChange={(e) => setEditProfileEmail(e.target.value)}
                            className="w-full px-4 py-3 text-xs rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500" 
                            dir="ltr"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">رقم الهاتف</label>
                          <input 
                            type="tel" 
                            required 
                            value={editProfilePhone} 
                            onChange={(e) => setEditProfilePhone(e.target.value)}
                            className="w-full px-4 py-3 text-xs rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500" 
                            dir="ltr"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-3 pt-4">
                        <button type="submit" className="px-6 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-md">
                          حفظ التعديلات
                        </button>
                        <button type="button" onClick={() => setIsEditingProfile(false)} className="px-6 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slateDark-800 dark:hover:bg-slateDark-700 text-slate-700 dark:text-slate-300 font-bold text-xs transition-colors">
                          إلغاء
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col md:flex-row items-center gap-6">
                      <img 
                        src={currentUser.avatarUrl || "https://api.dicebear.com/7.x/initials/svg?seed=Admin"}
                        alt="" 
                        className="w-24 h-24 sm:w-32 sm:h-32 rounded-3xl object-cover border-4 border-amber-400 shadow-lg"
                      />
                      <div className="text-center md:text-right space-y-2">
                        <div className="flex items-center justify-center md:justify-start gap-2">
                          <h2 className="text-2xl font-black text-slate-900 dark:text-white">{currentUser.name}</h2>
                          <Crown className="w-6 h-6 text-amber-400" />
                        </div>
                        <div className="text-sm text-brand-600 dark:text-brand-400 font-bold bg-brand-50 dark:bg-brand-950/40 px-3 py-1 rounded-full inline-block">
                          {currentUser.staffTitle || 'المالك والمدير العام (Founder & CEO)'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono pt-2 space-y-1">
                          <div dir="ltr">Email: {currentUser.email}</div>
                          {currentUser.phone && <div dir="ltr">Phone: {currentUser.phone}</div>}
                        </div>
                        <div className="text-xs text-emerald-500 font-bold pt-2 flex items-center justify-center md:justify-start gap-1">
                          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span>متصل الآن ولديه الصلاحيات الكاملة</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
             </div>
           )}

           {/* Tab 2: Reports */}
           {activeTab === 'reports' && (
             <div className="space-y-6">
               <div className="border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div className="flex items-center justify-between w-full">
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      التقارير والإحصائيات
                    </h1>
                    <RefreshTabButton />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    نظرة شاملة على أداء منصة سِين
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-4">
                      <span>إجمالي مبيعات المنصة (GMV)</span>
                      <DollarSign className="w-5 h-5 text-emerald-400" />
                    </div>
                    <div className="text-3xl font-black text-slate-900 dark:text-white">
                      ${stats?.totalGMV_USD.toLocaleString() || '0'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-3">
                      المبيعات الحقيقية من المتاجر
                    </div>
                  </div>

                  <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-4">
                      <span>المتاجر النشطة / الكلية</span>
                      <StoreIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                    </div>
                    <div className="text-3xl font-black text-slate-900 dark:text-white">
                      {stats?.activeStoresCount} <span className="text-lg font-normal text-slate-500 dark:text-slate-400">/ {stats?.totalStoresCount}</span>
                    </div>
                    <div className="text-xs text-teal-500 mt-3">
                      تتضمن فترات تجريبية
                    </div>
                  </div>

                  <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-4">
                      <span>الطلبات المنفذة</span>
                      <ShoppingBag className="w-5 h-5 text-teal-400" />
                    </div>
                    <div className="text-3xl font-black text-slate-900 dark:text-white">
                      {stats?.totalOrdersCount.toLocaleString() || '0'}
                    </div>
                    <div className="text-xs text-teal-500 mt-3">
                      عبر بنك القطيبي والكريمي وCOD
                    </div>
                  </div>

                  <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm relative overflow-hidden">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-4">
                      <span>المتسوقون المتصلون</span>
                      <Users className="w-5 h-5 text-orange-400" />
                    </div>
                    <div className="text-3xl font-black text-slate-900 dark:text-white flex items-center gap-3">
                      <span>{stats?.activeVisitorsOnline}</span>
                      <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
                    </div>
                    <div className="text-xs text-orange-400 mt-3">
                      حركة الزوار الحية
                    </div>
                  </div>
                </div>

                {/* Charts Section */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
                  {/* Store Status Chart */}
                  <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white mb-6 text-center">حالة المتاجر</h3>
                    <CSSDonutChart 
                      data={[
                        { label: 'نشطة', value: stores.filter(s => s.planStatus === 'active').length, color: '#10b981' }, // emerald-500
                        { label: 'تجريبية', value: stores.filter(s => s.planStatus === 'trial').length, color: '#f59e0b' }, // amber-500
                        { label: 'مجمدة/موقوفة', value: stores.filter(s => s.planStatus === 'suspended').length, color: '#ef4444' }, // red-500
                      ]}
                    />
                  </div>

                  {/* Plan Distribution Chart */}
                  <div className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white mb-6 text-center">الباقات الأكثر طلباً</h3>
                    <CSSDonutChart 
                      data={[
                        { label: 'المجانية', value: stores.filter(s => s.planTier === 'free').length, color: '#94a3b8' }, // slate-400
                        { label: 'الانطلاق', value: stores.filter(s => s.planTier === 'starter').length, color: '#3b82f6' }, // blue-500
                        { label: 'المحترف', value: stores.filter(s => s.planTier === 'pro').length, color: '#8b5cf6' }, // violet-500
                        { label: 'المؤسسات', value: stores.filter(s => s.planTier === 'vip').length, color: '#eab308' }, // yellow-500
                      ].filter(d => d.value > 0)}
                    />
                  </div>
                </div>
             </div>
           )}

           {/* Tab 3: Packages */}
           {activeTab === 'packages' && (
             <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      الباقات والاشتراكات
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      إدارة باقات الاشتراك والمميزات الخاصة بكل باقة
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <RefreshTabButton />
                    {planSaveSuccess && (
                      <span className="text-xs font-bold text-emerald-400 bg-emerald-950/60 px-4 py-2 rounded-xl border border-emerald-800 animate-pulse">
                        {planSaveSuccess}
                      </span>
                    )}
                    <button
                      onClick={handleAddPlan}
                      className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-md transition-colors flex items-center gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      إضافة باقة جديدة
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {plans.map((plan) => {
                    const isEditing = editingPlanId === plan.id;
                    const isFreeTrial = plan.id === 'free';

                    return (
                      <div 
                        key={plan.id}
                        className={`p-5 rounded-3xl border transition-all ${
                          isFreeTrial
                            ? 'bg-teal-950/20 border-brand-200 dark:border-brand-800'
                            : 'bg-white dark:bg-slateDark-900 border-slate-200 dark:border-slateDark-800'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-4">
                          <span className="text-sm font-black text-slate-900 dark:text-white">{plan.name}</span>
                          {plan.badge && (
                            <span className="text-[10px] px-2 py-1 rounded-md bg-brand-50 dark:bg-brand-950/40 text-brand-600 dark:text-brand-300 font-bold max-w-[100px] text-center leading-tight">
                              {plan.badge}
                            </span>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="space-y-3 pt-2 text-xs">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">اسم الباقة (مختصر):</label>
                              <input
                                type="text"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">اسم الباقة (كامل/عربي):</label>
                              <input
                                type="text"
                                value={editNameAr}
                                onChange={(e) => setEditNameAr(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">السعر الشهري ($):</label>
                              <input
                                type="number"
                                value={editPriceUSD}
                                onChange={(e) => setEditPriceUSD(Number(e.target.value))}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">نسبة العمولة الافتراضية (%):</label>
                              <input
                                type="number"
                                step="0.1"
                                value={editCommission}
                                onChange={(e) => setEditCommission(Number(e.target.value))}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">سعة المنتجات القصوى:</label>
                              <input
                                type="number"
                                value={editMaxProducts}
                                onChange={(e) => setEditMaxProducts(Number(e.target.value))}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                              />
                            </div>
                            
                            {isFreeTrial && (
                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">أيام الفترة التجريبية:</label>
                                <input
                                  type="number"
                                  value={editTrialDays}
                                  onChange={(e) => setEditTrialDays(Number(e.target.value))}
                                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                                />
                              </div>
                            )}

                            <div className="pt-2">
                              <label className="block text-[11px] font-bold text-brand-600 dark:text-brand-400 mb-2 border-b border-slate-200 dark:border-slateDark-800 pb-1">ميزات الباقة (تفعيل/تعطيل):</label>
                              <div className="space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                                {AVAILABLE_FEATURES.map((feature) => (
                                  <label key={feature.id} className="flex items-center gap-2 cursor-pointer group">
                                    <input
                                      type="checkbox"
                                      checked={editFeatures.includes(feature.id)}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setEditFeatures([...editFeatures, feature.id]);
                                        } else {
                                          setEditFeatures(editFeatures.filter(f => f !== feature.id));
                                        }
                                      }}
                                      className="w-3.5 h-3.5 text-brand-600 rounded border-slate-300 dark:border-slateDark-600 focus:ring-brand-500"
                                    />
                                    <span className="text-[10px] text-slate-700 dark:text-slate-300 group-hover:text-brand-600 transition-colors">{feature.name}</span>
                                  </label>
                                ))}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-3">
                              <button
                                onClick={() => handleSavePlan(plan.id)}
                                className="flex-1 py-2 rounded-xl bg-brand-600 dark:bg-brand-900 hover:bg-brand-700 text-white font-bold text-xs shadow-md"
                              >
                                حفظ
                              </button>
                              <button
                                onClick={() => handleDeletePlan(plan.id)}
                                className="p-2 rounded-xl bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 transition-colors"
                                title="حذف الباقة"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setEditingPlanId(null)}
                                className="p-2 rounded-xl bg-slate-100 dark:bg-slateDark-800 text-slate-600 dark:text-slate-300 text-xs font-bold"
                                title="إلغاء"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-4 pt-2">
                            <div className="text-2xl font-black text-slate-900 dark:text-white">
                              {plan.priceMonthlyUSD === 0 ? `مجاناً (${plan.trialDays || 14} يوماً)` : `$${plan.priceMonthlyUSD} / شهر`}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 bg-slate-50 dark:bg-slateDark-950 p-3 rounded-xl border border-slate-100 dark:border-slateDark-800">
                              <div className="flex justify-between">
                                <span>عمولة المبيعات:</span>
                                <strong className="text-slate-900 dark:text-white">{plan.commissionRate}%</strong>
                              </div>
                              <div className="flex justify-between">
                                <span>سعة المنتجات:</span>
                                <strong className="text-slate-900 dark:text-white">{plan.maxProducts.toLocaleString()}</strong>
                              </div>
                              {isFreeTrial && (
                                <div className="flex justify-between">
                                  <span>مدة التجربة:</span>
                                  <strong className="text-slate-900 dark:text-white">{plan.trialDays || 14} يوم</strong>
                                </div>
                              )}
                            </div>

                            <button
                              onClick={() => handleStartEditPlan(plan)}
                              className="w-full mt-2 py-2 rounded-xl bg-white dark:bg-slateDark-900 hover:bg-slate-50 dark:hover:bg-slateDark-800 border-2 border-slate-100 dark:border-slateDark-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Edit className="w-3.5 h-3.5 text-brand-500" />
                              <span>تعديل سعر وميزات الباقة</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
             </div>
           )}

           {/* Tab 4: Store Management */}
           {activeTab === 'stores' && (
             <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      مراقبة المتاجر
                    </h1>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slateDark-800 text-slate-700 dark:text-slate-300 text-xs font-bold">
                        إجمالي: {stores.filter(s => s.planStatus !== 'pending_approval' && s.planStatus !== 'rejected').length}
                      </span>
                      <button 
                        onClick={() => setStatusFilter(statusFilter === 'expiring' ? 'all' : 'expiring')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-sm ${
                          statusFilter === 'expiring'
                            ? 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-400/50'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        ⏳ قارب على الانتهاء: {stores.filter(s => getSubscriptionExpiryInfo(s).isExpiringSoon && s.planStatus !== 'pending_approval' && s.planStatus !== 'rejected').length}
                      </button>
                      <button 
                        onClick={() => setStatusFilter(statusFilter === 'expired' ? 'all' : 'expired')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-sm ${
                          statusFilter === 'expired'
                            ? 'bg-red-600 text-white border-red-700 ring-2 ring-red-400/50'
                            : 'bg-red-50 hover:bg-red-100 text-red-800 border-red-300 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                        }`}
                      >
                        ⛔ منتهي الصلاحية: {stores.filter(s => getSubscriptionExpiryInfo(s).isExpired && s.planStatus !== 'suspended' && s.planStatus !== 'pending_approval' && s.planStatus !== 'rejected').length}
                      </button>
                      <button 
                        onClick={() => setStatusFilter(statusFilter === 'suspended' ? 'all' : 'suspended')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-sm ${
                          statusFilter === 'suspended'
                            ? 'bg-slate-700 text-white border-slate-800 ring-2 ring-slate-400/50'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                        }`}
                      >
                        🔒 مجمد / موقوف: {stores.filter(s => s.planStatus === 'suspended').length}
                      </button>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-3">
                    <RefreshTabButton />
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-500 absolute right-3 top-3" />
                      <input
                        type="text"
                        placeholder="بحث باسم المتجر..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pr-10 pl-4 py-2.5 text-xs font-bold rounded-xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500 min-w-[200px]"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as any)}
                      className="px-4 py-2.5 text-xs font-bold rounded-xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-700 outline-none font-bold"
                    >
                      <option value="all">كافة الحالات</option>
                      <option value="expiring">⏳ قارب على الانتهاء (أصفر)</option>
                      <option value="expired">⛔ منتهي الصلاحية (أحمر)</option>
                      <option value="active">✓ نشط (أخضر)</option>
                      <option value="trial">✨ فترة تجريبية</option>
                      <option value="suspended">🔒 موقوف / مجمد</option>
                    </select>
                  </div>
                </div>

                {filteredStores.length === 0 ? (
                   <div className="py-20 text-center space-y-4 bg-white dark:bg-slateDark-900 rounded-3xl border border-slate-200 dark:border-slateDark-800">
                     <StoreIcon className="w-16 h-16 mx-auto text-slate-300 dark:text-slate-700" />
                     <h3 className="text-lg font-black text-slate-900 dark:text-white">لا توجد متاجر تطابق البحث</h3>
                   </div>
                ) : (
                  <div className="bg-white dark:bg-slateDark-900 rounded-3xl border border-slate-200 dark:border-slateDark-800 overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-slate-50 dark:bg-slateDark-950/50 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slateDark-800 font-bold">
                          <tr>
                            <th className="py-4 px-5">المتجر والتصنيف</th>
                            <th className="py-4 px-5">المدينة</th>
                            <th className="py-4 px-5">بوابات الدفع</th>
                            <th className="py-4 px-5 w-40">الباقة والعمولة</th>
                            <th className="py-4 px-5">الحالة والاشتراك</th>
                            <th className="py-4 px-5 text-center">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slateDark-800/80">
                          {filteredStores.map((store) => {
                            const defaultCommission = plans.find(p => p.id === store.planTier)?.commissionRate || 0;
                            const currentCommission = store.customCommissionRate !== undefined ? store.customCommissionRate : defaultCommission;
                            const statusInfo = getSubscriptionExpiryInfo(store);
                            const permSummary = resolveStorePermissionsSummary(store, plans);

                            return (
                            <tr key={store.id} className={`hover:bg-slate-50/70 dark:hover:bg-slateDark-800/40 transition-colors ${statusInfo.rowClass}`}>
                              <td className="py-4 px-5">
                                <div className="flex items-center gap-4">
                                  <img src={store.logo} alt="" className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slateDark-700" />
                                  <div>
                                    <div className="font-black text-sm text-slate-900 dark:text-white">{store.name}</div>
                                    <div className="text-[10px] text-slate-500 font-mono mt-0.5" dir="ltr">/store/{store.slug}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-4 px-5">
                                <div className="font-bold text-slate-700 dark:text-slate-300">{store.city}</div>
                                <div className="text-[10px] text-slate-500 mt-1" dir="ltr">{store.phone}</div>
                              </td>
                              <td className="py-4 px-5">
                                <div className="flex flex-wrap gap-1.5 max-w-[120px]">
                                  {store.paymentAccounts?.some(p => p.type === 'qutaibi') && <span className="px-1.5 py-0.5 rounded bg-brand-50 text-brand-600 text-[10px] font-bold">القطيبي</span>}
                                  {store.paymentAccounts?.some(p => p.type === 'kuraimi') && <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 text-[10px] font-bold">الكريمي</span>}
                                  {store.paymentAccounts?.some(p => p.type === 'cod') && <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 text-[10px] font-bold">COD</span>}
                                </div>
                              </td>
                              <td className="py-4 px-5 space-y-2">
                                <select
                                  value={store.planTier}
                                  onChange={(e) => handleUpgradePlan(store.id, e.target.value as SubscriptionPlanTier)}
                                  className="w-full px-2 py-1.5 text-[11px] font-bold rounded-lg bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none"
                                >
                                  <option value="free">المجانية</option>
                                  <option value="starter">الانطلاق</option>
                                  <option value="pro">المحترف</option>
                                  <option value="vip">المؤسسات VIP</option>
                                </select>
                                
                                <div className="flex items-center gap-2">
                                  <span className="text-[9px] font-bold text-slate-500">عمولة:</span>
                                  <input 
                                    type="number"
                                    step="0.1"
                                    value={currentCommission}
                                    onChange={(e) => handleUpdateStoreCommission(store.id, Number(e.target.value))}
                                    className="w-16 px-1.5 py-1 text-[11px] font-mono rounded bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none text-center"
                                  />
                                  <span className="text-[10px] font-bold text-slate-500">%</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenPermissionsModal(store)}
                                  className="flex flex-wrap items-center gap-1 pt-0.5 text-right"
                                  title="تخصيص صلاحيات التاجر (التسويق والبكسلات والصفحات القانونية)"
                                >
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                    permSummary.marketingPixels.allowed
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slateDark-950 dark:text-slate-400 dark:border-slateDark-700'
                                  }`}>
                                    البكسلات: {permSummary.marketingPixels.allowed ? 'متاح' : 'مخفي'}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                    permSummary.legalPages.allowed
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slateDark-950 dark:text-slate-400 dark:border-slateDark-700'
                                  }`}>
                                    القانونية: {permSummary.legalPages.allowed ? 'متاح' : 'مخفي'}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                    permSummary.abandonedCarts.allowed
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slateDark-950 dark:text-slate-400 dark:border-slateDark-700'
                                  }`}>
                                    السلات: {permSummary.abandonedCarts.allowed ? 'متاح' : 'مخفي'}
                                  </span>
                                </button>
                              </td>
                              <td className="py-4 px-5">
                                <div className="space-y-1.5">
                                  <span className={`px-2.5 py-1.5 rounded-xl text-[10px] inline-flex items-center gap-1.5 border ${statusInfo.badgeClass}`}>
                                    <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dotClass}`}></span>
                                    {statusInfo.label}
                                  </span>
                                  <div className={`text-[10px] ${statusInfo.textColor || 'text-slate-500 dark:text-slate-400'}`}>
                                    {statusInfo.remainingText}
                                  </div>
                                  {((store as any).planStartDate || (store as any).planEndDate) && (
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                                      {formatSubscriptionDateShort((store as any).planStartDate || store.createdAt) || '—'} → {formatSubscriptionDateShort((store as any).planEndDate) || '—'}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => handleQuickAutoRenewStore(store)}
                                      disabled={renewingStoreId === store.id}
                                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition-all disabled:opacity-60 ${
                                        statusInfo.isExpired || statusInfo.isExpiringSoon || store.planStatus === 'suspended'
                                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
                                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                      }`}
                                      title="تجديد تلقائي يمتد شهراً كاملاً من تاريخ اليوم"
                                    >
                                      <RefreshCw className={`w-3 h-3 ${renewingStoreId === store.id ? 'animate-spin' : ''}`} />
                                      <span>{renewingStoreId === store.id ? 'جاري التجديد...' : 'تجديد شهر من اليوم'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSubscriptionModal(store, 'manual')}
                                      className="px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-slateDark-950 dark:hover:bg-slateDark-800 dark:text-slate-300 dark:border-slateDark-700 transition-colors"
                                      title="تحديد فترة الاشتراك يدوياً (من تاريخ إلى تاريخ)"
                                    >
                                      <CalendarDays className="w-3 h-3" />
                                      <span>من - إلى</span>
                                    </button>
                                  </div>
                                </div>
                              </td>
                              <td className="py-4 px-5">
                                <div className="flex items-center justify-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSubscriptionModal(store, 'auto_month')}
                                    className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200 border border-slate-200 dark:border-slateDark-700 transition-colors text-slate-600 dark:text-slate-300 flex items-center gap-1 text-[11px] font-bold"
                                    title="تجديد الاشتراك تلقائياً أو تحديد المدة يدوياً (من - إلى)"
                                  >
                                    <CalendarDays className="w-4 h-4" />
                                    <span>تجديد</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPermissionsModal(store)}
                                    className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 hover:bg-teal-50 hover:text-teal-600 hover:border-teal-200 border border-slate-200 dark:border-slateDark-700 transition-colors text-slate-600 dark:text-slate-300 flex items-center gap-1 text-[11px] font-bold"
                                    title="صلاحيات الإضافات (البكسلات، الصفحات القانونية، الذكاء)"
                                  >
                                    <ShieldCheck className="w-4 h-4" />
                                    <span>الصلاحيات</span>
                                  </button>
                                  <Link
                                    href={`/merchant/${store.slug}`}
                                    className="p-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 hover:bg-brand-50 hover:text-brand-600 border border-slate-200 dark:border-slateDark-700 transition-colors text-slate-500"
                                    title="دخول كتاجر"
                                  >
                                    <KeyRound className="w-4 h-4" />
                                  </Link>
                                  <Link
                                    href={`/store/${store.slug}`}
                                    target="_blank"
                                    className="p-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 hover:bg-blue-50 hover:text-blue-600 border border-slate-200 dark:border-slateDark-700 transition-colors text-slate-500"
                                    title="عرض المتجر"
                                  >
                                    <ExternalLink className="w-4 h-4" />
                                  </Link>
                                  <button
                                    onClick={() => handleToggleStoreStatus(store.id, store.planStatus)}
                                    className={`p-2 rounded-xl border transition-colors ${
                                      store.planStatus === 'active' || store.planStatus === 'trial'
                                        ? 'bg-slate-50 dark:bg-slateDark-950 hover:bg-orange-50 hover:text-orange-600 border-slate-200 text-slate-500'
                                        : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 border-emerald-200'
                                    }`}
                                    title={store.planStatus === 'active' || store.planStatus === 'trial' ? 'تجميد' : 'تفعيل'}
                                  >
                                    <Lock className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteStore(store.id)}
                                    className="p-2 rounded-xl bg-slate-50 dark:bg-slateDark-950 hover:bg-red-50 hover:text-red-600 hover:border-red-200 border border-slate-200 dark:border-slateDark-700 transition-colors text-slate-500"
                                    title="حذف نهائي"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )})}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
             </div>
           )}

           {/* Tab: Store Requests */}
           {activeTab === 'requests' && (
             <StoreRequestsTab />
           )}

           {/* Tab 5: Broadcasts */}
           {activeTab === 'broadcasts' && (
             <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slateDark-800 pb-4">
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                      الإعلانات والتنبيهات العامة
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      إرسال تنبيهات تظهر في لوحات تحكم كافة المتاجر
                    </p>
                  </div>
                  <RefreshTabButton />
                </div>

                <form onSubmit={handlePublishBroadcast} className="p-6 rounded-3xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 shadow-sm space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="md:col-span-2 space-y-1.5">
                      <label className="block text-xs font-black text-slate-700 dark:text-slate-300">عنوان التنبيه:</label>
                      <input
                        type="text"
                        required
                        placeholder="مثال: تحديثات جديدة لمنصة سِين..."
                        value={newBroadcastTitle}
                        onChange={(e) => setNewBroadcastTitle(e.target.value)}
                        className="w-full px-4 py-3 text-sm rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-black text-slate-700 dark:text-slate-300">نوع التنبيه:</label>
                      <select
                        value={broadcastType}
                        onChange={(e) => setBroadcastType(e.target.value as any)}
                        className="w-full px-4 py-3 text-sm rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500"
                      >
                        <option value="info">معلومات (ℹ️)</option>
                        <option value="success">نجاح / ميزة (✨)</option>
                        <option value="warning">تنبيه هام (⚠️)</option>
                        <option value="alert">صيانة عاجلة (🚨)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-black text-slate-700 dark:text-slate-300">التفاصيل والرسالة:</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="أدخل نص الرسالة بالكامل..."
                      value={newBroadcastMsg}
                      onChange={(e) => setNewBroadcastMsg(e.target.value)}
                      className="w-full px-4 py-3 text-sm rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:ring-2 focus:ring-brand-500"
                    />
                  </div>

                  <div className="flex justify-end pt-2">
                    <button type="submit" className="px-6 py-3 rounded-2xl bg-brand-600 dark:bg-brand-900 hover:bg-brand-700 text-white font-bold text-sm shadow-xl shadow-brand-500/20 flex items-center gap-2 transition-all hover:scale-105 active:scale-95">
                      <Radio className="w-4 h-4" />
                      <span>نشر التنبيه لجميع المتاجر الآن</span>
                    </button>
                  </div>
                </form>

                <div className="space-y-3 pt-4">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">التنبيهات النشطة حالياً</h3>
                  {broadcasts.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">لا توجد تنبيهات نشطة.</div>
                  ) : (
                    broadcasts.map((bc) => (
                      <div key={bc.id} className="p-4 rounded-2xl bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-800 flex items-start sm:items-center justify-between gap-4">
                        <div className="flex items-start sm:items-center gap-4">
                          <span className={`w-3 h-3 rounded-full shrink-0 mt-1 sm:mt-0 ${
                            bc.type === 'success' ? 'bg-emerald-400' :
                            bc.type === 'warning' ? 'bg-amber-400' :
                            bc.type === 'alert' ? 'bg-red-400' : 'bg-blue-400'
                          }`} />
                          <div>
                            <div className="font-bold text-sm text-slate-900 dark:text-white">{bc.title}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{bc.message}</div>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteBroadcast(bc.id)}
                          className="p-2 rounded-xl text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                          title="حذف الإشعار"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
             </div>
           )}

        </div>
      </main>

      {/* Store Permissions Modal */}
      {permissionsStore && (() => {
        const currentSummary = resolveStorePermissionsSummary(permissionsStore, plans);
        const aiPlanAllowed = isAiAllowedForStore({ ...permissionsStore, themeConfig: { ...(parseJsonObject(permissionsStore.themeConfig) || {}), hideAi: false, permissions: {} } } as any, plans, siteTexts['ai_enabled']);
        const permissionItems: {
          key: string;
          title: string;
          description: string;
          mode: 'allow' | 'hide' | 'inherit';
          setMode: React.Dispatch<React.SetStateAction<'allow' | 'hide' | 'inherit'>>;
          inheritLabel: string;
          icon: React.ReactNode;
        }[] = [
          {
            key: 'marketing',
            title: 'التسويق والبكسلات (Pixels)',
            description: 'إظهار أو إخفاء تبويب بكسلات الإعلانات (Meta, TikTok, Snapchat, Google, X) في إعدادات صاحب المتجر.',
            mode: permMarketingMode,
            setMode: setPermMarketingMode,
            inheritLabel: currentSummary.marketingPixels.planAllowed ? 'حسب الباقة (متاح)' : 'حسب الباقة (مخفي افتراضياً)',
            icon: <Target className="w-4 h-4 text-teal-600" />,
          },
          {
            key: 'legal',
            title: 'الصفحات القانونية والسياسات',
            description: 'إظهار أو إخفاء تبويب الصفحات القانونية (سياسة الخصوصية، الشروط، الاسترجاع، الأسئلة الشائعة) لصاحب المتجر.',
            mode: permLegalMode,
            setMode: setPermLegalMode,
            inheritLabel: currentSummary.legalPages.planAllowed ? 'حسب الباقة (متاح)' : 'حسب الباقة (مخفي افتراضياً)',
            icon: <ShieldCheck className="w-4 h-4 text-indigo-600" />,
          },
          {
            key: 'abandoned_carts',
            title: 'استعادة وحذف السلات المتروكة',
            description: 'إتاحة قسم السلات المتروكة وصلاحية حذفها لمالك المتجر (ويمكن للمالك تفويض حذفها لموظفيه من فريق العمل).',
            mode: permAbandonedCartsMode,
            setMode: setPermAbandonedCartsMode,
            inheritLabel: currentSummary.abandonedCarts.planAllowed ? 'حسب الباقة (متاح)' : 'حسب الباقة (مخفي)',
            icon: <ShoppingBag className="w-4 h-4 text-emerald-600" />,
          },
          {
            key: 'ai',
            title: 'مستشار والأدوات بالذكاء الاصطناعي',
            description: 'منح أو حجب أدوات الذكاء الاصطناعي لصاحب المتجر بشكل مستقل عن الباقة.',
            mode: permAiMode,
            setMode: setPermAiMode,
            inheritLabel: aiPlanAllowed ? 'حسب الباقة (متاح)' : 'حسب الباقة (مخفي)',
            icon: <Sparkles className="w-4 h-4 text-amber-500" />,
          },
        ];

        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fadeIn" dir="rtl">
            <div className="w-full max-w-lg bg-white dark:bg-slateDark-900 rounded-3xl p-6 sm:p-7 border border-slate-200 dark:border-slateDark-800 shadow-2xl relative space-y-5">
              <button
                type="button"
                onClick={() => setPermissionsStore(null)}
                className="absolute top-5 left-5 p-2 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-slateDark-950 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="space-y-1">
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-teal-600" />
                  <span>صلاحيات صاحب المتجر</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  المتجر: <strong className="text-slate-900 dark:text-white">{permissionsStore.name}</strong>
                  {' • '}
                  الباقة: <span className="font-mono font-bold uppercase text-brand-600">{permissionsStore.planTier}</span>
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-800 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                بشكل افتراضي تكون ميزات <strong>التسويق والبكسلات</strong> و<strong>الصفحات القانونية</strong> مخفية في البداية لحين إتاحتها لصاحب المتجر من هنا أو من ميزات الباقة.
              </div>

              <div className="space-y-3.5 max-h-[60vh] overflow-y-auto pr-1 custom-scrollbar">
                {permissionItems.map((item) => (
                  <div
                    key={item.key}
                    className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slateDark-950/60 border border-slate-200 dark:border-slateDark-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-2">
                          {item.icon}
                          <span>{item.title}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 bg-white dark:bg-slateDark-900 p-1 rounded-xl border border-slate-200 dark:border-slateDark-700">
                      <button
                        type="button"
                        onClick={() => item.setMode('allow')}
                        className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-all ${
                          item.mode === 'allow'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slateDark-800'
                        }`}
                      >
                        متاح (تفعيل)
                      </button>
                      <button
                        type="button"
                        onClick={() => item.setMode('hide')}
                        className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-all ${
                          item.mode === 'hide'
                            ? 'bg-rose-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slateDark-800'
                        }`}
                      >
                        مخفي (إيقاف)
                      </button>
                      <button
                        type="button"
                        onClick={() => item.setMode('inherit')}
                        className={`py-2 px-2 rounded-lg text-[10px] font-bold transition-all ${
                          item.mode === 'inherit'
                            ? 'bg-slate-800 dark:bg-brand-700 text-white shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slateDark-800'
                        }`}
                      >
                        {item.inheritLabel}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleSaveStorePermissions}
                  disabled={isSavingPermissions}
                  className="flex-1 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white font-black text-xs shadow-lg shadow-teal-600/20 transition-all"
                >
                  {isSavingPermissions ? 'جاري الحفظ...' : 'حفظ الصلاحيات الآن'}
                </button>
                <button
                  type="button"
                  onClick={() => setPermissionsStore(null)}
                  className="px-5 py-3 rounded-xl bg-slate-100 dark:bg-slateDark-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 dark:hover:bg-slateDark-700 transition-colors"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Store Subscription Renewal & Custom Date Range Modal */}
      {subscriptionModalStore && (() => {
        const autoPreview = buildAutoMonthlyRenewalRange(new Date(), 1);
        const manualValidation = subMode === 'manual' ? validateManualSubscriptionRange(subStartDate, subEndDate) : null;
        const previewStartStr =
          subMode === 'auto_month' ? formatSubscriptionDateShort(autoPreview.startDate) : (subStartDate ? subStartDate.replace(/-/g, '/') : '—');
        const previewEndStr =
          subMode === 'auto_month' ? formatSubscriptionDateShort(autoPreview.endDate) : (subEndDate ? subEndDate.replace(/-/g, '/') : '—');
        const previewDays =
          subMode === 'auto_month'
            ? autoPreview.daysCount
            : manualValidation && manualValidation.valid
              ? manualValidation.daysCount
              : 0;

        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fadeIn" dir="rtl">
            <div className="w-full max-w-lg bg-white dark:bg-slateDark-900 text-slate-900 dark:text-slate-100 rounded-3xl p-6 sm:p-7 border border-slate-200 dark:border-slateDark-800 shadow-2xl relative space-y-5 max-h-[92vh] overflow-y-auto">
              <button
                type="button"
                onClick={() => setSubscriptionModalStore(null)}
                className="absolute top-5 left-5 p-2 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-slateDark-950 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="space-y-1">
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-emerald-600" />
                  <span>تجديد وتحديد مدة الاشتراك</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  المتجر: <strong className="text-slate-900 dark:text-white">{subscriptionModalStore.name}</strong>
                </p>
              </div>

              <form onSubmit={handleSaveSubscriptionModal} className="space-y-4 text-xs">
                {/* Mode Toggle: Auto 1 Month vs Manual From-To */}
                <div className="grid grid-cols-2 gap-2 bg-slate-100 dark:bg-slateDark-950 p-1.5 rounded-2xl border border-slate-200 dark:border-slateDark-800">
                  <button
                    type="button"
                    onClick={() => handleSwitchSubMode('auto_month')}
                    className={`py-2.5 px-3 rounded-xl font-black transition-all flex items-center justify-center gap-1.5 ${
                      subMode === 'auto_month'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slateDark-800'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>تجديد أوتوماتيكي (شهر)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchSubMode('manual')}
                    className={`py-2.5 px-3 rounded-xl font-black transition-all flex items-center justify-center gap-1.5 ${
                      subMode === 'manual'
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slateDark-800'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>تحديد يدوي (من - إلى)</span>
                  </button>
                </div>

                {subMode === 'auto_month' ? (
                  <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
                    <div className="font-black text-emerald-800 dark:text-emerald-300">
                      تجديد فوري لمدة شهر واحد من تاريخ اليوم
                    </div>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 leading-relaxed">
                      عند التأكيد سيبدأ الاشتراك من تاريخ اليوم (<strong className="font-mono" dir="ltr">{previewStartStr}</strong>) ويمتد شهراً كاملاً حتى (<strong className="font-mono" dir="ltr">{previewEndStr}</strong>) — ({previewDays} يوماً)، مع تفعيل المتجر وإزالة حالة الانتهاء فوراً.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-800 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="block font-bold text-slate-700 dark:text-slate-300">
                          من تاريخ (بداية الاشتراك)
                        </label>
                        <input
                          type="date"
                          required
                          value={subStartDate}
                          onChange={(e) => setSubStartDate(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slateDark-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slateDark-700 font-mono text-xs outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="block font-bold text-slate-700 dark:text-slate-300">
                          إلى تاريخ (انتهاء الاشتراك)
                        </label>
                        <input
                          type="date"
                          required
                          value={subEndDate}
                          onChange={(e) => setSubEndDate(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slateDark-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slateDark-700 font-mono text-xs outline-none focus:border-brand-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-500 ml-1">اختصارات سريعة من تاريخ البداية:</span>
                      {[
                        { label: '+ شهر', months: 1 },
                        { label: '+ 3 أشهر', months: 3 },
                        { label: '+ 6 أشهر', months: 6 },
                        { label: '+ سنة', months: 12 },
                      ].map((preset) => (
                        <button
                          key={preset.months}
                          type="button"
                          onClick={() => handleApplyManualPresetMonths(preset.months)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slateDark-900 border border-slate-200 dark:border-slateDark-700 hover:border-brand-500 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {manualValidation && !manualValidation.valid ? (
                      <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-300 text-[11px] font-bold">
                        {manualValidation.error}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 font-bold flex items-center justify-between pt-1">
                        <span>المدة المحددة:</span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {previewDays} يوماً (<span dir="ltr">{previewStartStr} ← {previewEndStr}</span>)
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-slate-700 dark:text-slate-300">الباقة:</label>
                    <select
                      value={subPlanTier}
                      onChange={(e) => setSubPlanTier(e.target.value as SubscriptionPlanTier)}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slateDark-950 text-slate-900 dark:text-white border border-slate-200 dark:border-slateDark-700 font-bold text-xs outline-none"
                    >
                      <option value="free">المجانية</option>
                      <option value="starter">الانطلاق</option>
                      <option value="pro">المحترف</option>
                      <option value="vip">المؤسسات VIP</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-slate-700 dark:text-slate-300">الحالة بعد التحديث:</label>
                    <select
                      value={subPlanStatus}
                      onChange={(e) => setSubPlanStatus(e.target.value as 'active' | 'trial' | 'suspended')}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slateDark-950 text-slate-900 dark:text-white border border-slate-200 dark:border-slateDark-700 font-bold text-xs outline-none"
                    >
                      <option value="active">✓ نشط (Active)</option>
                      <option value="trial">✨ فترة تجريبية (Trial)</option>
                      <option value="suspended">🔒 موقوف / مجمد</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="submit"
                    disabled={isSavingSubscription || (subMode === 'manual' && Boolean(manualValidation && !manualValidation.valid))}
                    className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black text-xs shadow-lg shadow-emerald-600/20 transition-all"
                  >
                    {isSavingSubscription
                      ? 'جاري الحفظ...'
                      : subMode === 'auto_month'
                        ? 'تجديد الاشتراك (شهر من اليوم)'
                        : 'حفظ المدة المحددة'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubscriptionModalStore(null)}
                    className="px-5 py-3 rounded-xl bg-slate-100 dark:bg-slateDark-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 dark:hover:bg-slateDark-700 transition-colors"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Change Password Modal */}
      {isPasswordModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fadeIn" dir="rtl">
          <div className="w-full max-w-md bg-white dark:bg-slateDark-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slateDark-800 shadow-2xl relative">
            <button
              onClick={() => setIsPasswordModalOpen(false)}
              className="absolute top-5 left-5 p-2 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-slateDark-950 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1 mb-6">
              <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Lock className="w-5 h-5 text-brand-500" />
                <span>تغيير كلمة المرور</span>
              </h3>
              <p className="text-xs text-slate-500">
                للحساب: <strong className="text-brand-600">{currentUser?.email}</strong>
              </p>
            </div>

            {passwordError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{passwordSuccess}</span>
              </div>
            )}
            
            <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">كلمة المرور الحالية</label>
                <input 
                  type="password" 
                  required 
                  value={oldPassword} 
                  onChange={e => setOldPassword(e.target.value)} 
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors" 
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">كلمة المرور الجديدة</label>
                <input 
                  type="password" 
                  required 
                  value={newPassword} 
                  onChange={e => setNewPassword(e.target.value)} 
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors" 
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تأكيد كلمة المرور الجديدة</label>
                <input 
                  type="password" 
                  required 
                  value={confirmPassword} 
                  onChange={e => setConfirmPassword(e.target.value)} 
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slateDark-950 border border-slate-200 dark:border-slateDark-700 outline-none focus:border-brand-500 transition-colors" 
                />
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black text-sm shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all">
                تأكيد التغيير
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

