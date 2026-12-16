'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  User as UserIcon,
  FileText,
  Upload,
  Target,
  Mail,
  Wallet,
  Shield,
  ShieldAlert,
  LogOut,
  Sparkles,
  RefreshCw,
  Coins,
  Menu,
  X,
  BookOpen,
} from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { useAuthStore } from '@/store/use-auth-store';
import { useCreditStore } from '@/store/use-credit-store';

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CANDIDATE_NAV_ITEMS: NavItem[] = [
  { title: 'Dasbor', href: '/dashboard', icon: Home },
  { title: 'Career Profile', href: '/profile', icon: UserIcon },
  { title: 'Resume', href: '/resumes', icon: FileText },
  { title: 'Analisis CV', href: '/cv', icon: Upload },
  { title: 'Analisis Lowongan', href: '/jobs', icon: Target },
  { title: 'Cover Letter', href: '/cover-letters', icon: Mail },
  { title: 'Kredit dan Paket', href: '/billing', icon: Wallet },
];

const ADMIN_NAV_ITEMS: NavItem[] = [
  { title: 'Konsol Admin', href: '/admin', icon: ShieldAlert },
  { title: 'Audit Log SOC2', href: '/audit', icon: Shield },
  { title: 'Billing & Kredit Platform', href: '/admin/billing', icon: Wallet },
  { title: 'Dokumentasi API', href: '/admin/api-docs', icon: BookOpen },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const { user, isAuthenticated, isLoading: authLoading, logout, initialize } = useAuthStore();
  const { availableBalance, heldBalance, fetchBalance, isLoading: creditLoading } = useCreditStore();
  const [isMounted, setIsMounted] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isAdmin = user?.role === 'ADMIN' || isSuperAdmin;
  const navItems = isAdmin ? ADMIN_NAV_ITEMS : CANDIDATE_NAV_ITEMS;

  useEffect(() => {
    setIsMounted(true);
    initialize();
  }, [initialize]);

  useEffect(() => {
    if (isMounted && !authLoading) {
      if (!isAuthenticated) {
        router.replace('/login');
      } else if (!isAdmin) {
        // Hanya muat saldo personal untuk akun kandidat
        fetchBalance();
      }
    }
  }, [isMounted, authLoading, isAuthenticated, isAdmin, router, fetchBalance]);

  // Route Guard: Pemisahan total rute Admin vs Kandidat
  useEffect(() => {
    if (isMounted && !authLoading && isAuthenticated && user) {
      const userIsAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

      const isCandidateBillingRoute =
        pathname === '/billing' || pathname.startsWith('/billing/');

      const isCandidateRoute =
        pathname === '/dashboard' ||
        pathname === '/profile' ||
        pathname.startsWith('/profile/') ||
        pathname.startsWith('/resumes') ||
        pathname === '/cv' ||
        pathname.startsWith('/jobs') ||
        pathname.startsWith('/cover-letters') ||
        isCandidateBillingRoute;

      if (userIsAdmin && isCandidateBillingRoute) {
        router.replace('/admin/billing');
      } else if (userIsAdmin && isCandidateRoute) {
        router.replace('/admin');
      } else if (!userIsAdmin && (pathname.startsWith('/admin') || pathname.startsWith('/audit'))) {
        router.replace('/dashboard');
      }
    }
  }, [isMounted, authLoading, isAuthenticated, user, pathname, router]);

  // Otomatis tutup drawer di mobile saat rute halaman berganti
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  const getPageTitle = (): string => {
    const active = navItems.find((item) =>
      item.href === '/dashboard' || item.href === '/admin'
        ? pathname === item.href
        : pathname.startsWith(item.href),
    );
    if (active) return active.title;
    return isAdmin ? 'Konsol Admin Back Office' : 'Dasbor';
  };

  const getInitials = (name?: string): string => {
    if (!name) return 'FC';
    const parts = name.trim().split(' ');
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return (parts[0][0]! + parts[1][0]!).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  if (!isMounted || authLoading) {
    return (
      <div className="min-h-screen bg-app-bg flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Logo size={60} />
          <div className="flex items-center gap-2 text-sm text-slate-500 font-medium">
            <RefreshCw className="w-4 h-4 animate-spin text-teal-primary" />
            <span>Memuat workspace FreshCareer...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-app-bg font-sans text-app-text selection:bg-teal-soft selection:text-teal-dark">
      {/* Mobile Backdrop Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40 md:hidden animate-in fade-in duration-200"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigasi Kiri (Drawer responsif di HP, tetap fixed di Desktop) */}
      <aside
        className={`w-[240px] md:w-[216px] bg-white border-r border-[#E3EAE8] flex flex-col justify-between shrink-0 fixed top-0 bottom-0 left-0 z-50 md:z-30 transition-transform duration-200 ease-in-out ${
          isMobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
        }`}
        aria-label="Main Navigation"
      >
        <div className="p-3.5 flex flex-col gap-1 overflow-y-auto flex-1">
          {/* Logo Header & Tombol Tutup Mobile */}
          <div className="px-2 pt-1 pb-2 mb-2 flex items-center justify-between">
            <Link
              href={isAdmin ? '/admin' : '/dashboard'}
              onClick={() => setIsMobileMenuOpen(false)}
              className="w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-primary rounded-xl block hover:opacity-90 transition-opacity"
            >
              <Logo fullWidth />
            </Link>
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors ml-2"
              aria-label="Tutup Menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigasi Links */}
          <nav className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/dashboard' || item.href === '/admin'
                  ? pathname === item.href
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                    isActive
                      ? isAdmin
                        ? 'bg-purple-100 text-purple-900 font-bold shadow-xs'
                        : 'bg-teal-soft text-teal-dark font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                  }`}
                >
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      isActive
                        ? isAdmin
                          ? 'text-purple-700'
                          : 'text-teal-primary'
                        : 'text-slate-400'
                    }`}
                  />
                  <span>{item.title}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Sidebar: Dinamis Berdasarkan Role (Kandidat vs Superadmin Back Office) */}
        {isAdmin ? (
          <div className="p-3 border-t border-[#E3EAE8] flex flex-col gap-2.5 bg-purple-50/30">
            <div className="p-3 rounded-xl bg-white border border-purple-200/80 flex flex-col gap-1.5 shadow-xs">
              <div className="flex items-center justify-between text-xs text-purple-900 font-bold">
                <span className="flex items-center gap-1.5 text-[11.5px]">
                  <Shield className="w-3.5 h-3.5 text-purple-600" />
                  SOC2 Compliance
                </span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Security Active" />
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Hak istimewa Back Office aktif. Seluruh mutasi &amp; audit log tercatat append-only.
              </p>
              <Link
                href="/audit"
                onClick={() => setIsMobileMenuOpen(false)}
                className="text-[11px] font-semibold text-purple-700 hover:text-purple-950 hover:underline mt-0.5"
              >
                Buka Log Audit &rarr;
              </Link>
            </div>

            <div className="px-2 py-0.5 flex items-center gap-1.5 text-[11px] text-purple-700 font-semibold">
              <ShieldAlert className="w-3.5 h-3.5 text-purple-600" />
              <span>{isSuperAdmin ? 'Akses Superadmin Penuh' : 'Akses Admin Terotorisasi'}</span>
            </div>
          </div>
        ) : (
          <div className="p-3 border-t border-[#E3EAE8] flex flex-col gap-2.5 bg-white">
            <div className="p-3 rounded-xl bg-teal-soft/50 border border-teal-primary/20 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span className="flex items-center gap-1 text-[11.5px]">
                  <Coins className="w-3.5 h-3.5 text-teal-primary" />
                  Kredit tersedia
                </span>
                <button
                  type="button"
                  onClick={() => fetchBalance()}
                  title="Refresh saldo"
                  className="text-slate-400 hover:text-teal-primary transition-colors"
                  aria-label="Refresh Saldo Kredit"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${creditLoading ? 'animate-spin text-teal-primary' : ''}`}
                  />
                </button>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-slate-900 font-mono">
                  {availableBalance}
                </span>
                {heldBalance > 0 && (
                  <span className="text-[11px] text-amber-600 font-medium font-mono">
                    ({heldBalance} ditahan)
                  </span>
                )}
              </div>
              <Link
                href="/billing"
                onClick={() => setIsMobileMenuOpen(false)}
                className="text-[11px] font-semibold text-teal-primary hover:text-teal-dark hover:underline mt-0.5"
              >
                Top-up atau langganan &rarr;
              </Link>
            </div>

            <div className="px-2 py-1 flex items-center gap-1.5 text-[11px] text-slate-400">
              <Sparkles className="w-3 h-3 text-teal-primary" />
              <span>Story Vault Protected</span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Container Area: pl-0 di mobile, pl-[216px] di desktop */}
      <div className="flex-1 flex flex-col pl-0 md:pl-[216px] min-h-screen w-full">
        {/* Top Header (Tinggi 58px, sticky) */}
        <header
          className="h-[58px] bg-white border-b border-[#E3EAE8] px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20"
          aria-label="Page Header"
        >
          {/* Judul & Tombol Hamburger Menu */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
              aria-label="Buka Menu Navigasi"
            >
              <Menu className="w-5 h-5 text-slate-700" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              {getPageTitle()}
            </h1>
            {isAdmin ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200 font-mono shadow-xs">
                <ShieldAlert className="w-3.5 h-3.5 text-purple-600" />
                {isSuperAdmin ? 'SUPERADMIN · BACK OFFICE' : 'ADMIN · BACK OFFICE'}
              </span>
            ) : pathname.startsWith('/audit') ? (
              <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 font-mono">
                BACK OFFICE · SOC2
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-teal-primary border border-teal-primary/20">
                Kandidat Aktif
              </span>
            )}
          </div>

          {/* Right Header: Saldo Badge & Profil Pill */}
          <div className="flex items-center gap-2 sm:gap-3.5">
            {/* Saldo Kredit Chip atau Status Back Office */}
            {isAdmin ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-50 text-purple-800 font-semibold text-xs border border-purple-200 font-mono shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-600 animate-pulse" />
                <span className="font-bold">Enterprise SOC2</span>
                <span className="hidden sm:inline text-purple-600">· Unlimited</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-teal-soft text-teal-dark font-medium text-xs border border-teal-primary/20 shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-primary animate-pulse" />
                <span className="font-bold font-mono text-slate-900">{availableBalance}</span>
                <span className="hidden sm:inline">Kredit</span>
              </div>
            )}

            {/* Profil Pill */}
            <div className="flex items-center gap-1.5 sm:gap-2 pl-2 border-l border-[#E3EAE8]">
              <div
                className={`w-8 h-8 rounded-full text-white font-bold text-xs flex items-center justify-center shadow-xs select-none ${
                  isAdmin ? 'bg-purple-700' : 'bg-teal-primary'
                }`}
                title={user?.fullName || 'User'}
              >
                {getInitials(user?.fullName)}
              </div>
              <div className="hidden lg:flex flex-col text-left leading-tight">
                <span className="text-xs font-bold text-slate-900 truncate max-w-[130px]">
                  {user?.fullName || (isSuperAdmin ? 'Superadmin' : isAdmin ? 'Admin' : 'Kandidat FreshCareer')}
                </span>
                <span className="text-[10.5px] text-slate-400 truncate max-w-[130px]">
                  {user?.email || (isAdmin ? 'admin@freshcareer.id' : 'kandidat@mail.com')}
                </span>
              </div>

              {/* Tombol Logout */}
              <button
                type="button"
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                title="Keluar dari akun"
                aria-label="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Dynamic Main Content Container */}
        <main className="flex-1 p-4 sm:p-6 md:p-8 bg-[#F6F8F7]">
          {children}
        </main>
      </div>
    </div>
  );
}
