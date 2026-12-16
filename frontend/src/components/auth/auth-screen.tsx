'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Eye, EyeOff, AlertCircle, Sparkles, Loader2 } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { GoogleAuthButton } from '@/components/auth/google-auth-button';
import { RegisterForm } from '@/components/auth/register-form';
import { useAuthStore } from '@/store/use-auth-store';
import { useCreditStore } from '@/store/use-credit-store';

export type AuthMode = 'login' | 'register';

interface AuthScreenProps {
  defaultMode?: AuthMode;
}

export function AuthScreen({ defaultMode = 'login' }: AuthScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useAuthStore((state) => state.login);
  const fetchBalance = useCreditStore((state) => state.fetchBalance);

  const paramMode = searchParams.get('mode')?.toLowerCase();
  const resolvedInitialMode: AuthMode =
    paramMode === 'register' || paramMode === 'login' ? paramMode : defaultMode;

  const [mode, setMode] = useState<AuthMode>(resolvedInitialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (paramMode === 'register' || paramMode === 'login') {
      setMode(paramMode);
    }
  }, [paramMode]);

  const navigateAfterAuth = async () => {
    const currentUser = useAuthStore.getState().user;
    if (currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN') {
      router.push('/admin');
    } else {
      await fetchBalance();
      router.push('/dashboard');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setErrorMessage('Email dan kata sandi wajib diisi');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      await login(email, password);
      await navigateAfterAuth();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Email atau kata sandi tidak cocok.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col md:flex-row bg-white">
      {/* Kolom Kiri: Brand Dark Forest (#0B3D36) */}
      <section
        className="w-full md:w-[48%] lg:w-[45%] bg-[#0B3D36] text-[#E8F6F3] p-8 md:p-14 lg:p-20 flex flex-col justify-between relative overflow-hidden"
        aria-label="FreshCareer Value Proposition"
      >
        {/* Subtle decorative glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#0F8B76]/15 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />

        <div className="relative z-10">
          {/* Logo Badge */}
          <div className="bg-white/95 rounded-2xl px-5 py-3.5 inline-flex items-center shadow-sm">
            <Logo size={52} />
          </div>

          <div className="mt-12 md:mt-16 max-w-md">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.15] text-white">
              Lamar dengan fakta, bukan klaim.
            </h1>
            <p className="mt-5 text-[#A7D4CB] text-base leading-relaxed">
              Setiap butir CV dan surat lamaranmu bersumber dari pengalaman yang sudah kamu verifikasi
              sendiri di Story Vault.
            </p>
          </div>

          {/* 3 Value Pillars */}
          <div className="mt-10 space-y-4 text-[#CDEBE5] text-[14.5px]">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-[#0F8B76] text-white shrink-0">
                <Check className="w-3.5 h-3.5" strokeWidth={3} />
              </span>
              <span>Resume lolos pemindai ATS</span>
            </div>

            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-[#0F8B76] text-white shrink-0">
                <Check className="w-3.5 h-3.5" strokeWidth={3} />
              </span>
              <span>Skor kecocokan 1.0 sampai 5.0 dengan bukti</span>
            </div>

            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-[#0F8B76] text-white shrink-0">
                <Check className="w-3.5 h-3.5" strokeWidth={3} />
              </span>
              <span>Kamu yang menekan tombol kirim</span>
            </div>
          </div>
        </div>

        {/* Footer info badge */}
        <div className="mt-12 pt-6 border-t border-[#12584E] text-xs text-[#8BBFB5] flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-teal-primary" />
          <span>Anti-Fabrication Guarantee &amp; Zero AI Hallucination</span>
        </div>
      </section>

      {/* Kolom Kanan: Auth Forms (Masuk / Daftar Akun) */}
      <section className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16 bg-white">
        <div className="w-full max-w-[420px]">
          {/* Tab Switcher: Masuk / Daftar Akun */}
          <div
            role="tablist"
            aria-label="Mode Autentikasi"
            className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-[#E3EAE8] mb-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setErrorMessage(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setErrorMessage(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all ${
                mode === 'register'
                  ? 'bg-white text-teal-dark shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Daftar Akun
            </button>
          </div>

          <div className="mb-6">
            <h2 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight">
              {mode === 'login' ? 'Masuk ke akunmu' : 'Buat akun baru'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {mode === 'login'
                ? 'Lanjutkan perjalanan karier impianmu dengan FreshCareer'
                : 'Daftar sebagai kandidat dan dapatkan bonus kredit awal gratis'}
            </p>
          </div>

          {mode === 'register' ? (
            <RegisterForm
              onSwitchToLogin={(prefillEmail) => {
                if (prefillEmail) setEmail(prefillEmail);
                setMode('login');
                setErrorMessage(null);
              }}
            />
          ) : (
            <>
              {/* Error Alert */}
              {errorMessage && (
                <div
                  role="alert"
                  className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 animate-in fade-in duration-200"
                >
                  <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                  <div className="leading-snug">{errorMessage}</div>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="email"
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                  >
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@perusahaan.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 text-sm outline-none transition-all"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="password"
                      className="block text-xs font-bold text-slate-700 uppercase tracking-wider"
                    >
                      Kata Sandi
                    </label>
                    <a
                      href="#forgot"
                      onClick={(e) => {
                        e.preventDefault();
                        alert('Silakan hubungi administrator sistem untuk reset sandi.');
                      }}
                      className="text-xs font-semibold text-teal-primary hover:text-teal-dark hover:underline"
                    >
                      Lupa kata sandi?
                    </a>
                  </div>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 text-sm outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span>Sesi 7 hari di perangkat ini</span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 px-4 bg-teal-primary hover:bg-teal-dark disabled:bg-teal-primary/70 text-white font-semibold rounded-xl text-sm transition-all shadow-sm hover:shadow flex items-center justify-center gap-2 mt-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : (
                    <span>Masuk</span>
                  )}
                </button>
              </form>

              {/* Separator */}
              <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
                <span className="flex-1 h-px bg-[#E3EAE8]" />
                <span>atau masuk dengan</span>
                <span className="flex-1 h-px bg-[#E3EAE8]" />
              </div>

              {/* Social Auth Button (Google Only) */}
              <GoogleAuthButton
                disabled={isSubmitting}
                onError={setErrorMessage}
                onAuthenticated={navigateAfterAuth}
              />
            </>
          )}
        </div>
      </section>
    </main>
  );
}
