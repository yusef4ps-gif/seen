'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Menu,
  X,
  User,
  ArrowLeft,
  Building2,
  ShoppingBag,
  LogIn,
} from 'lucide-react';
import BrandLogo from './BrandLogo';
import ThemeToggle from './ThemeToggle';
import { authEngine } from '@/lib/auth-engine';
import { User as AuthUser } from '@/lib/types';
import {
  LandingPreviewFocus,
  PlatformOfferingMode,
  isServiceCreationAllowed,
  isStoreCreationAllowed,
} from '@/lib/platform-mode';

interface NavbarProps {
  platformMode?: PlatformOfferingMode;
  onSelectPreview?: (focus: LandingPreviewFocus) => void;
}

export default function Navbar({
  platformMode = 'both',
  onSelectPreview,
}: NavbarProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const serviceAllowed = isServiceCreationAllowed(platformMode);
  const storeAllowed = isStoreCreationAllowed(platformMode);

  const primaryCreateHref =
    platformMode === 'service_only'
      ? '/create-store?type=service'
      : platformMode === 'store_only'
        ? '/create-store?type=store'
        : '/create-store';

  useEffect(() => {
    const user = authEngine.getCurrentUser();
    setCurrentUser(user?.role === 'SUPER_ADMIN' ? null : user);
  }, []);

  const handleLogout = () => {
    authEngine.logout();
    setCurrentUser(null);
    window.location.href = '/';
  };

  const handlePreviewJump = (focus: LandingPreviewFocus) => {
    setIsMobileMenuOpen(false);
    if (onSelectPreview) {
      onSelectPreview(focus);
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-white/90 dark:bg-[#06131d]/90 backdrop-blur-xl border-b border-slate-200/70 dark:border-slate-800/80 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16 sm:h-18 gap-4">
          {/* Brand Logo */}
          <BrandLogo size="md" />

          {/* Desktop Center Nav Matching Mockup */}
          <nav className="hidden lg:flex items-center gap-1">
            <Link
              href="/"
              className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 hover:text-teal-600 dark:hover:text-teal-400 rounded-full transition-colors"
            >
              الرئيسية
            </Link>

            {storeAllowed && (
              <Link
                href="/#choose-space"
                onClick={() => handlePreviewJump('store')}
                className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 rounded-full transition-colors"
              >
                المتاجر الإلكترونية
              </Link>
            )}

            <Link
              href="/#features"
              className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 rounded-full transition-colors"
            >
              المميزات
            </Link>

            <Link
              href="/#how-it-works"
              className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 rounded-full transition-colors"
            >
              كيف تعمل؟
            </Link>

            {serviceAllowed && (
              <Link
                href="/#choose-space"
                onClick={() => handlePreviewJump('service')}
                className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 rounded-full transition-colors"
              >
                الصفحات المهنية
              </Link>
            )}

            <Link
              href="/#pricing"
              className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-400 rounded-full transition-colors"
            >
              الأسعار
            </Link>
          </nav>

          {/* Left Action Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <ThemeToggle />

            {/* Merchant Dashboard Pill */}
            {(currentUser?.role === 'STORE_OWNER' || currentUser?.role === 'STORE_STAFF') && (
              <Link
                href={currentUser.storeSlug ? `/merchant/${currentUser.storeSlug}` : primaryCreateHref}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-full hover:bg-teal-100 transition-all"
              >
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <span>لوحة متجري</span>
              </Link>
            )}

            {/* Customer Account Pill */}
            {currentUser?.role === 'CUSTOMER' && (
              <Link
                href="/profile"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-full hover:bg-teal-100 transition-all"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-teal-600" />
                <span>حسابي وطلباتي</span>
              </Link>
            )}

            {/* Logged In User Link */}
            {currentUser ? (
              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-teal-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-all"
                title="الملف الشخصي"
              >
                <User className="w-4 h-4 text-teal-600" />
                <span className="hidden sm:inline">{currentUser.name.split(' ')[0]}</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-teal-600 rounded-full transition-colors"
              >
                <LogIn className="w-4 h-4 text-teal-600" />
                <span>تسجيل الدخول</span>
              </Link>
            )}

            {/* Primary CTA Button */}
            <Link
              href={primaryCreateHref}
              className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#0d9488] hover:bg-[#0f766e] rounded-full shadow-md shadow-teal-600/20 active:scale-95 transition-all"
            >
              <span>ابدأ الآن</span>
              <ArrowLeft className="w-4 h-4" />
            </Link>

            {/* Mobile Menu Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden p-2 rounded-2xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="القائمة"
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5 text-teal-600" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {isMobileMenuOpen && (
          <div className="lg:hidden py-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-right animate-fadeIn">
            {currentUser && (
              <div className="p-3 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{currentUser.name}</div>
                  <div className="text-[10px] text-teal-600 font-medium">{currentUser.role}</div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-600 text-[10px] font-bold"
                >
                  خروج
                </button>
              </div>
            )}

            <Link
              href="/"
              onClick={() => setIsMobileMenuOpen(false)}
              className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              الرئيسية
            </Link>

            {storeAllowed && (
              <Link
                href="/#choose-space"
                onClick={() => handlePreviewJump('store')}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                المتاجر الإلكترونية (معاينة وتجربة)
              </Link>
            )}

            {serviceAllowed && (
              <Link
                href="/#choose-space"
                onClick={() => handlePreviewJump('service')}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                الصفحات المهنية (معاينة وتجربة)
              </Link>
            )}

            <Link
              href="/#features"
              onClick={() => setIsMobileMenuOpen(false)}
              className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              المميزات
            </Link>
            <Link
              href="/#how-it-works"
              onClick={() => setIsMobileMenuOpen(false)}
              className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              كيف تعمل؟
            </Link>
            <Link
              href="/#pricing"
              onClick={() => setIsMobileMenuOpen(false)}
              className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              الأسعار والباقات
            </Link>

            {!currentUser && (
              <Link
                href="/login"
                onClick={() => setIsMobileMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60"
              >
                تسجيل الدخول
              </Link>
            )}

            {(currentUser?.role === 'STORE_OWNER' || currentUser?.role === 'STORE_STAFF') && (
              <Link
                href={currentUser.storeSlug ? `/merchant/${currentUser.storeSlug}` : primaryCreateHref}
                onClick={() => setIsMobileMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60"
              >
                لوحة تحكم متجري
              </Link>
            )}

            {currentUser && (
              <Link
                href="/profile"
                onClick={() => setIsMobileMenuOpen(false)}
                className="block px-3.5 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                حسابي وإعداداتي
              </Link>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
