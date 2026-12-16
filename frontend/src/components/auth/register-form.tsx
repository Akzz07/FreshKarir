'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  Loader2,
  MailCheck,
  Sparkles,
} from 'lucide-react';
import { GoogleAuthButton } from '@/components/auth/google-auth-button';
import { useAuthStore } from '@/store/use-auth-store';
import { useCreditStore } from '@/store/use-credit-store';

interface RegisterFormProps {
  onSwitchToLogin?: (prefillEmail?: string) => void;
}

export function RegisterForm({ onSwitchToLogin }: RegisterFormProps) {
  const router = useRouter();
  const register = useAuthStore((state) => state.register);
  const verifyEmail = useAuthStore((state) => state.verifyEmail);
  const fetchBalance = useCreditStore((state) => state.fetchBalance);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Email verification step when autoActivate === false
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [verificationToken, setVerificationToken] = useState('');
  const [isVerifyingToken, setIsVerifyingToken] = useState(false);
  const [verifiedSuccessMsg, setVerifiedSuccessMsg] = useState<string | null>(null);

  const passwordRules = useMemo(
    () => [
      { id: 'len', label: 'Minimal 8 karakter', met: password.length >= 8 },
      { id: 'upper', label: 'Minimal 1 huruf kapital (A-Z)', met: /[A-Z]/.test(password) },
      { id: 'lower', label: 'Minimal 1 huruf kecil (a-z)', met: /[a-z]/.test(password) },
      {
        id: 'numOrSym',
        label: 'Minimal 1 angka atau simbol',
        met: /[\d\W]/.test(password) && !/^\s*$/.test(password),
      },
    ],
    [password],
  );

  const allPasswordRulesMet = passwordRules.every((r) => r.met);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2 || trimmedName.length > 150) {
      setErrorMessage('Nama lengkap wajib diisi (2–150 karakter).');
      return;
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Masukkan alamat email yang valid.');
      return;
    }

    if (!allPasswordRulesMet) {
      setErrorMessage('Kata sandi belum memenuhi seluruh kriteria keamanan.');
      return;
    }

    if (!passwordsMatch) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok dengan kata sandi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await register({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
      });

      if (res.autoActivated !== false && !res.requiresEmailVerification) {
        await fetchBalance();
        router.push('/dashboard');
        return;
      }

      setPendingVerificationEmail(res.email);
      setVerificationNotice(
        res.message ||
          'Registrasi berhasil! Masukkan token verifikasi email untuk mengaktifkan akun Anda.',
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Registrasi gagal. Silakan periksa kembali data Anda.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!verificationToken.trim()) {
      setErrorMessage('Token verifikasi email wajib diisi.');
      return;
    }

    setIsVerifyingToken(true);
    try {
      const res = await verifyEmail(verificationToken.trim());
      setVerifiedSuccessMsg(
        res.message || 'Email berhasil diverifikasi! Silakan masuk dengan akun Anda.',
      );
      if (onSwitchToLogin) {
        setTimeout(() => {
          onSwitchToLogin(pendingVerificationEmail || email);
        }, 1200);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Token verifikasi tidak valid atau sudah kedaluwarsa.';
      setErrorMessage(msg);
    } finally {
      setIsVerifyingToken(false);
    }
  };

  if (pendingVerificationEmail) {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-teal-soft/50 border border-teal-primary/20 space-y-1.5 text-xs text-teal-dark">
          <div className="flex items-center gap-2 font-bold text-sm">
            <MailCheck className="w-4 h-4 text-teal-primary" />
            <span>Verifikasi Email Diperlukan</span>
          </div>
          <p className="leading-relaxed">
            {verificationNotice} (Target: <strong>{pendingVerificationEmail}</strong>)
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <div>{errorMessage}</div>
          </div>
        )}

        {verifiedSuccessMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2.5 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>{verifiedSuccessMsg}</div>
          </div>
        )}

        <form onSubmit={handleVerifySubmit} className="space-y-4">
          <div>
            <label
              htmlFor="verificationToken"
              className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
            >
              Token Verifikasi Email
            </label>
            <input
              id="verificationToken"
              type="text"
              value={verificationToken}
              onChange={(e) => setVerificationToken(e.target.value)}
              placeholder="Tempel token verifikasi dari email Anda"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 text-sm outline-none font-mono"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isVerifyingToken}
            className="w-full py-3 px-4 bg-teal-primary hover:bg-teal-dark disabled:opacity-70 text-white font-semibold rounded-xl text-sm transition-all flex items-center justify-center gap-2"
          >
            {isVerifyingToken ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memverifikasi Token...</span>
              </>
            ) : (
              <span>Verifikasi Akun</span>
            )}
          </button>

          {onSwitchToLogin && (
            <button
              type="button"
              onClick={() => onSwitchToLogin(pendingVerificationEmail)}
              className="w-full py-2 text-xs font-semibold text-teal-primary hover:text-teal-dark hover:underline"
            >
              Kembali ke halaman Masuk
            </button>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Welcome Credits Info Badge */}
      <div className="p-3 rounded-xl bg-teal-soft/40 border border-teal-primary/20 flex items-center gap-2.5 text-xs text-teal-dark">
        <span className="p-1.5 rounded-lg bg-white text-teal-primary border border-teal-primary/20 shrink-0">
          <Gift className="w-3.5 h-3.5" />
        </span>
        <div>
          <span className="font-bold block">+10 Kredit AI gratis untuk pengguna baru</span>
          <span className="text-[11px] text-slate-600">
            Langsung aktif untuk audit CV ATS, analisis lowongan, dan cover letter.
          </span>
        </div>
      </div>

      {/* Error Alert */}
      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 animate-in fade-in duration-200"
        >
          <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="leading-snug">{errorMessage}</div>
        </div>
      )}

      <form onSubmit={handleRegisterSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="register-fullname"
            className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
          >
            Nama Lengkap
          </label>
          <input
            id="register-fullname"
            type="text"
            required
            minLength={2}
            maxLength={150}
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Contoh: Aulia Rahma"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 text-sm outline-none transition-all"
          />
        </div>

        <div>
          <label
            htmlFor="register-email"
            className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
          >
            Email
          </label>
          <input
            id="register-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@email.com"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 text-sm outline-none transition-all"
          />
        </div>

        <div>
          <label
            htmlFor="register-password"
            className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
          >
            Kata Sandi
          </label>
          <div className="relative">
            <input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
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

          {/* Live Password Rules Checklist */}
          <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
            {passwordRules.map((rule) => (
              <li
                key={rule.id}
                className={`flex items-center gap-1.5 font-medium transition-colors ${
                  rule.met ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 ${
                    rule.met ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
                <span>{rule.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label
            htmlFor="register-confirm-password"
            className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
          >
            Konfirmasi Kata Sandi
          </label>
          <div className="relative">
            <input
              id="register-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi"
              className={`w-full px-3.5 py-2.5 pr-10 rounded-lg border text-slate-900 placeholder:text-slate-400 text-sm outline-none transition-all ${
                confirmPassword.length > 0 && !passwordsMatch
                  ? 'border-red-300 focus:border-red-500 focus:ring-2 focus:ring-red-200'
                  : 'border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none"
              aria-label={
                showConfirmPassword ? 'Sembunyikan konfirmasi sandi' : 'Tampilkan konfirmasi sandi'
              }
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {confirmPassword.length > 0 && !passwordsMatch && (
            <p className="mt-1 text-[11px] font-semibold text-red-600">
              Kata sandi belum cocok.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-3 px-4 bg-teal-primary hover:bg-teal-dark disabled:bg-teal-primary/70 text-white font-semibold rounded-xl text-sm transition-all shadow-sm hover:shadow flex items-center justify-center gap-2 mt-2"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Membuat Akun...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Daftar &amp; Mulai Gratis</span>
            </>
          )}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
        <span className="flex-1 h-px bg-[#E3EAE8]" />
        <span>atau daftar dengan</span>
        <span className="flex-1 h-px bg-[#E3EAE8]" />
      </div>

      <GoogleAuthButton
        label="Daftar dengan Google"
        disabled={isSubmitting}
        onError={setErrorMessage}
        onAuthenticated={async () => {
          const currentUser = useAuthStore.getState().user;
          if (currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'ADMIN') {
            router.push('/admin');
          } else {
            await fetchBalance();
            router.push('/dashboard');
          }
        }}
      />
    </div>
  );
}
