export type CurrencyCode = 'YER_ADEN' | 'YER_SANAA' | 'SAR' | 'USD';

export interface CurrencyConfig {
  code: CurrencyCode;
  name: string;
  symbol: string;
  rateToUSD: number; // Conversion baseline
}

export type OrderStatus = 
  | 'pending_payment' // بانتظار تأكيد التحويل
  | 'new'             // طلب جديد
  | 'processing'      // قيد التجهيز
  | 'shipped'         // تم الشحن والتوصيل
  | 'delivered'       // تم التسليم بنجاح
  | 'cancelled';      // ملغي

export type PaymentMethodType = 
  | 'cod'             // الدفع عند الاستلام
  | 'kuraimi'         // حساب الكريمي / خدمة حاسب
  | 'jawali'          // محفظة جوالي
  | 'onecash'         // محفظة ون كاش
  | 'floosak'         // محفظة فلوسك
  | 'alamqi'          // العمقي للصرافة
  | 'qutaibi'         // بنك القطيبي
  | 'bank_transfer';  // تحويل بنكي عام

export interface PaymentAccountConfig {
  id: string;
  type: PaymentMethodType;
  name: string;
  accountNumber: string;
  accountName: string;
  instructions?: string;
  isActive: boolean;
  qrCodeUrl?: string;
}

export interface ShippingMethod {
  id: string;
  name: string;
  cost: number;
  currency: CurrencyCode;
  estimatedDelivery: string;
  isPickup?: boolean;
  isActive: boolean;
}

export interface ProductVariant {
  id: string;
  name: string; // e.g. "أزرق - L"
  attributes: {
    color?: string;
    size?: string;
    material?: string;
  } | string;
  priceOverride?: number | null;
  stock: number;
  sku?: string | null;
}

export interface Product {
  id: string;
  storeId: string;
  name: string;
  description?: string | null;
  category: string;
  price: number; // in store base currency
  comparePrice?: number | null;
  baseCurrency: CurrencyCode | string;
  images: string[];
  stock: number;
  lowStockAlert: number;
  isAvailable: boolean;
  isFeatured?: boolean;
  variants: ProductVariant[];
  viewsCount: number;
  salesCount: number;
  tags: string[];
  createdAt: string | Date;
  updatedAt: string | Date;
  // Digital / Attachment fields
  digitalFileUrl?: string;
  digitalFileName?: string;
  digitalFileAccess?: 'instant' | 'verified';
}

export interface OrderItem {
  productId: string;
  productName: string;
  productImage: string;
  variantId?: string;
  variantName?: string;
  price: number;
  quantity: number;
  total: number;
  digitalFileUrl?: string;
  digitalFileName?: string;
  digitalFileAccess?: 'instant' | 'verified';
}

export interface Order {
  id: string;
  orderNumber: string; // e.g. "ORD-9824"
  storeId: string;
  customerName: string;
  customerPhone: string;
  city: string;
  address?: string | null;
  deliveryType: 'delivery' | 'pickup' | string;
  items: OrderItem[];
  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;
  currency: CurrencyCode | string;
  paymentMethod: PaymentMethodType | string;
  paymentProofUrl?: string | null; // Receipt screenshot
  hasPaymentProof?: boolean;
  paymentProofStatus?: 'unverified' | 'verified' | 'rejected' | string | null;
  status: OrderStatus | string;
  notes?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface AbandonedCart {
  id: string;
  storeId: string;
  customerName?: string;
  customerPhone: string;
  items: OrderItem[];
  total: number;
  currency: CurrencyCode;
  abandonedAt: string;
  recoverySentAt?: string;
  recovered: boolean;
}

export type SubscriptionPlanTier = string;

export interface SubscriptionPlan {
  features: string[];
  id: SubscriptionPlanTier;
  name: string;
  nameAr: string;
  priceMonthlyUSD: number;
  priceYearlyUSD: number;
  commissionRate: number;
  maxProducts: number;
  maxOrdersPerMonth: number;
  customDomainSupport: boolean;
  aiFeatures: boolean;
  posSupport: boolean;
  whatsappAutomation: boolean;
  prioritySupport: boolean;
  badge?: string;
  trialDays?: number;
}

// Visual Theme Builder & Customizer Types
export type ThemeSectionType = 
  | 'announcement_bar'
  | 'hero_slider'
  | 'features_strip'
  | 'featured_categories'
  | 'products_grid'
  | 'promo_banner'
  | 'testimonials'
  | 'newsletter';

export interface ThemeSection {
  id: string;
  type: ThemeSectionType;
  title: string;
  subtitle?: string;
  isVisible: boolean;
  order: number;
  settings: {
    bannerImageUrl?: string;
    bannerImages?: string[];
    bannerInterval?: number;
    bannerTitle?: string;
    bannerSubtitle?: string;
    heroSlides?: {
      image: string;
      title?: string;
      subtitle?: string;
      ctaText?: string;
    }[];
    ctaText?: string;
    discountCode?: string;
    backgroundColor?: string;
    textColor?: string;
    itemsCount?: number;
    features?: any[];
  };
}

export interface PortfolioItem {
  id: string;
  title: string;
  description?: string;
  imageUrl?: string;
  fileUrl?: string;
  fileName?: string;
  externalUrl?: string;
}

export interface StoreFeaturePermissions {
  marketingPixels?: boolean;
  legalPages?: boolean;
  aiAdvisor?: boolean;
  abandonedCarts?: boolean;
}

export interface ThemeConfig {
  presetId: 'fashion-luxury' | 'tech-modern' | 'yemen-roastery' | 'minimal-clean' | 'perfume-beauty' | 'sweets-delights' | 'service-expert' | string;
  storeType?: 'PHYSICAL' | 'SERVICE' | 'DIGITAL';
  allowDigitalProducts?: boolean;
  professionalTitle?: string;
  providerBio?: string;
  bio?: string;
  bannerUrl?: string;
  bannerFit?: 'uncropped' | 'cover_top' | 'cover_center';
  bannerOverlayStyle?: 'none' | 'light' | 'dark';
  showPortfolio?: boolean;
  portfolioItems?: PortfolioItem[];
  showDeliveryFee?: boolean;
  permissions?: StoreFeaturePermissions;
  colors: {
    primary: string;       // Primary brand button & active color
    secondary: string;     // Accent & highlight
    background: string;    // Page canvas background
    surface: string;       // Cards & elements surface
    textMain: string;      // Main heading color
    textMuted: string;     // Subtext color
    scrollbar?: string;    // Optional custom vertical scrollbar thumb color
  };
  typography: {
    fontFamily: 'Tajawal' | 'Cairo' | 'Readex Pro' | 'Almarai';
    headingWeight: 'bold' | 'black';
  };
  layout: {
    borderRadius: 'sharp' | 'curved' | 'pill'; // 4px | 16px | 9999px
    cardShadow: 'none' | 'subtle' | 'elevated';
    productCardStyle: 'classic' | 'minimal' | 'bordered';
  };
  sections: ThemeSection[];
}

export interface ThemePreset {
  id: 'fashion-luxury' | 'tech-modern' | 'yemen-roastery' | 'minimal-clean' | 'perfume-beauty' | 'sweets-delights' | string;
  name: string;
  category: string;
  description: string;
  thumbnail: string;
  config: ThemeConfig;
}

export interface Store {
  id: string;
  slug: string; // e.g. "aden-boutique"
  name: string;
  description: string;
  category: string;
  logo: string;
  banner: string;
  primaryColor: string; // Hex e.g. #0d9488
  phone: string;
  whatsapp: string;
  email: string;
  city: string;
  address: string;
  baseCurrency: CurrencyCode;
  deliveryCurrency?: CurrencyCode;
  activeYemeniMarket?: 'YER_ADEN' | 'YER_SANAA';
  customRates: {
    YER_ADEN: number;
    YER_SANAA: number;
    SAR: number;
    USD: number;
  };
  paymentAccounts: PaymentAccountConfig[];
  shippingMethods: ShippingMethod[];
  planTier: SubscriptionPlanTier;
  planStatus: 'active' | 'trial' | 'expired' | 'suspended' | 'pending_approval' | 'rejected';
  planStartDate?: string | Date;
  planEndDate?: string | Date;
  trialEndsAt?: string;
  customCommissionRate?: number;
  customDomain?: string;
  activeVisitorsNow: number;
  totalSalesGMV: number;
  socialLinks?: string; // stringified JSON
  themeConfig?: ThemeConfig;
  storeServices?: {
    delivery?: boolean;
    packaging?: boolean;
    whatsapp?: boolean;
    aiAdvisor?: boolean;
    marketingPixels?: boolean;
    legalPages?: boolean;
  };
  createdAt: string;
}

export interface PlatformStats {
  totalGMV_USD: number;
  totalStoresCount: number;
  activeStoresCount: number;
  totalOrdersCount: number;
  totalRevenue_USD: number;
  activeVisitorsOnline: number;
}

export interface SystemBroadcast {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'alert' | string;
  createdAt: string | Date;
  isActive: boolean;
}

// --- AUTHENTICATION & MULTI-TIER RBAC TYPES ---
export type UserRole = 'SUPER_ADMIN' | 'STORE_OWNER' | 'STORE_STAFF' | 'CUSTOMER';

export type StaffPermission = 
  | 'manage_products'
  | 'manage_inventory'
  | 'manage_orders'
  | 'manage_customers'
  | 'manage_marketing'
  | 'delete_abandoned_carts'
  | 'view_analytics'
  | 'manage_settings'
  | 'manage_theme';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  password?: string; // Hashed/stored for demo authentication
  role: UserRole;
  storeId?: string; // Linked store ID if owner/staff
  storeSlug?: string;
  storeName?: string;
  staffTitle?: string; // e.g. "مدير العمليات", "أمين المخزون", "مسؤول التوصيل"
  permissions?: StaffPermission[];
  status: 'active' | 'suspended';
  avatarUrl?: string;
  totalSpent?: number; // For customer CRM
  ordersCount?: number; // For customer CRM
  salary?: number;
  startDate?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuthSession {
  user: User;
  token: string;
  expiresAt: string;
}

export const AVAILABLE_FEATURES = [
  { id: 'dashboard', name: 'نظرة عامة والتحليلات' },
  { id: 'products', name: 'المنتجات والتصنيفات' },
  { id: 'inventory', name: 'المخزون' },
  { id: 'orders', name: 'إدارة وتدقيق الطلبات' },
  { id: 'returns', name: 'إدارة المرتجعات' },
  { id: 'reviews', name: 'الآراء والتقييمات' },
  { id: 'abandoned_carts', name: 'استعادة السلات المتروكة' },
  { id: 'crm', name: 'قاعدة بيانات العملاء (CRM)' },
  { id: 'staff', name: 'فريق العمل والصلاحيات' },
  { id: 'ai_advisor', name: 'مستشار الذكاء الاصطناعي' },
  { id: 'theme_builder', name: 'تخصيص الواجهة والمحتوى' },
  { id: 'settings', name: 'إعدادات المتجر والمحافظ' },
  { id: 'marketing_pixels', name: 'التسويق والبكسلات' },
  { id: 'legal_pages', name: 'الصفحات القانونية' },
  { id: 'subscription', name: 'الاشتراكات والباقات' },
  { id: 'coupons', name: 'كوبونات التخفيض' },
  { id: 'offers', name: 'العروض الخاصة' },
  { id: 'reports', name: 'التقارير' },
  { id: 'audit', name: 'سجل الحركات (Audit)' },
];

