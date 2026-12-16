'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Lock,
  PlusCircle,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useCreditStore } from '@/store/use-credit-store';

type PaymentChannel = 'QRIS' | 'VA_BCA' | 'GOPAY';

interface LedgerItem {
  id: string;
  waktu: string;
  jenis: 'HOLD' | 'REFUND' | 'CONSUME' | 'ALLOWANCE' | 'TOPUP';
  jenisLabel: string;
  badgeStyle: 'amber' | 'emerald' | 'teal' | 'neutral';
  perubahan: number;
  saldoSetelah: number;
  referensi: string;
  kunciIdempotensi: string;
}

interface RawBackendLedgerEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  entryType: string;
  idempotencyKey: string;
  description?: string;
  createdAt: string;
}

interface BackendPlan {
  id: string;
  code: string;
  name: string;
  price: number | string;
  currency: string;
  billingPeriodDays: number;
  monthlyCredits: number;
  features?: {
    bulletList?: string[];
    [key: string]: unknown;
  };
  isActive: boolean;
}

interface BackendSubscription {
  id: string;
  status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'EXPIRED';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  plan: BackendPlan;
}

interface BackendInvoice {
  id: string;
  invoiceNumber: string;
  amount: number | string;
  currency: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED';
  paymentMethod?: string | null;
  paidAt?: string | null;
  expiresAt: string;
  createdAt: string;
  subscription?: {
    plan?: BackendPlan;
  } | null;
}

interface BillingStatusPayload {
  activeSubscription: BackendSubscription | null;
  invoices: BackendInvoice[];
}

const DEFAULT_FEATURES_BY_CODE: Record<string, string[]> = {
  FREE: [
    '1x Audit CV ATS dasar bulanan',
    'Eksplorasi Story Vault tanpa batas',
    'Ekspor Resume teks polos',
    'Dukungan komunitas',
  ],
  PRO_MONTHLY: [
    '30 kredit AI bulanan (Roll-over)',
    'Evaluasi 5D lowongan kerja instan',
    'Cover letter 4-sudut tanpa batas',
    'Audit CV ATS multi-dimensi prioritas',
  ],
  CAREER_PASS: [
    '480 kredit AI total setahun',
    'Akses prioritas model AI mutakhir',
    'Dukungan review berkas manusia',
    'Hemat 32% dibanding langganan bulanan',
  ],
};

const FALLBACK_PRO_PLAN: BackendPlan = {
  id: 'fallback-pro',
  code: 'PRO_MONTHLY',
  name: 'Pro Bulanan',
  price: 49000,
  currency: 'IDR',
  billingPeriodDays: 30,
  monthlyCredits: 30,
  features: { bulletList: DEFAULT_FEATURES_BY_CODE.PRO_MONTHLY },
  isActive: true,
};

const FALLBACK_PLANS: BackendPlan[] = [
  {
    id: 'fallback-free',
    code: 'FREE',
    name: 'Gratis',
    price: 0,
    currency: 'IDR',
    billingPeriodDays: 30,
    monthlyCredits: 10,
    features: { bulletList: DEFAULT_FEATURES_BY_CODE.FREE },
    isActive: true,
  },
  FALLBACK_PRO_PLAN,
  {
    id: 'fallback-career',
    code: 'CAREER_PASS',
    name: 'Career Pass',
    price: 399000,
    currency: 'IDR',
    billingPeriodDays: 365,
    monthlyCredits: 40,
    features: { bulletList: DEFAULT_FEATURES_BY_CODE.CAREER_PASS },
    isActive: true,
  },
];

const FALLBACK_LEDGER: LedgerItem[] = [
  {
    id: 'l-1',
    waktu: '21 Nov 09:14',
    jenis: 'HOLD',
    jenisLabel: 'Tahan kredit',
    badgeStyle: 'amber',
    perubahan: -6,
    saldoSetelah: 48,
    referensi: 'Ekspor PDF + analisis',
    kunciIdempotensi: 'job:a41f…c9',
  },
  {
    id: 'l-2',
    waktu: '20 Nov 21:40',
    jenis: 'REFUND',
    jenisLabel: 'Pengembalian',
    badgeStyle: 'emerald',
    perubahan: 3,
    saldoSetelah: 54,
    referensi: 'Analisis timeout',
    kunciIdempotensi: 'refund:7be2…01',
  },
  {
    id: 'l-3',
    waktu: '20 Nov 21:38',
    jenis: 'CONSUME',
    jenisLabel: 'Konsumsi AI',
    badgeStyle: 'amber',
    perubahan: -3,
    saldoSetelah: 51,
    referensi: 'Analisis Lintas Data',
    kunciIdempotensi: 'job:7be2…aa',
  },
  {
    id: 'l-4',
    waktu: '01 Nov 00:00',
    jenis: 'ALLOWANCE',
    jenisLabel: 'Kuota paket',
    badgeStyle: 'teal',
    perubahan: 30,
    saldoSetelah: 54,
    referensi: 'Pro Bulanan',
    kunciIdempotensi: 'plan:2611…0f',
  },
];

const PAYMENT_CHANNELS: {
  id: PaymentChannel;
  label: string;
  subtitle: string;
}[] = [
    { id: 'QRIS', label: 'QRIS Instan', subtitle: 'Scan QR dari semua e-wallet & m-banking' },
    { id: 'VA_BCA', label: 'VA BCA', subtitle: 'Transfer Virtual Account terverifikasi otomatis' },
    { id: 'GOPAY', label: 'GoPay', subtitle: 'Pembayaran instan aplikasi Gojek' },
  ];

function formatIdr(amount: number | string): string {
  const num = Number(amount) || 0;
  return `Rp${new Intl.NumberFormat('id-ID').format(num)}`;
}

function formatDateId(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeId(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isMockOrNetworkOfflineError(err: unknown): boolean {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('freshcareer_access_token');
    if (token?.startsWith('mock-')) return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('Network Error') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('Failed to fetch') ||
    msg.includes('ERR_NETWORK')
  );
}

function mapLedgerEntries(items: RawBackendLedgerEntry[]): LedgerItem[] {
  return items.map((entry) => {
    let badgeStyle: 'amber' | 'emerald' | 'teal' | 'neutral' = 'neutral';
    let jenisLabel = 'Mutasi';
    let jenis: LedgerItem['jenis'] = 'CONSUME';

    if (entry.entryType.includes('HOLD')) {
      badgeStyle = 'amber';
      jenisLabel = 'Tahan kredit';
      jenis = 'HOLD';
    } else if (entry.entryType.includes('REFUND')) {
      badgeStyle = 'emerald';
      jenisLabel = 'Pengembalian';
      jenis = 'REFUND';
    } else if (entry.entryType.includes('SIGNUP_GRANT')) {
      badgeStyle = 'emerald';
      jenisLabel = 'Bonus Daftar';
      jenis = 'TOPUP';
    } else if (entry.entryType.includes('ADJUSTMENT') || entry.entryType.includes('ADMIN')) {
      badgeStyle = 'teal';
      jenisLabel = 'Penyesuaian Admin';
      jenis = 'TOPUP';
    } else if (entry.entryType.includes('PLAN')) {
      badgeStyle = 'teal';
      jenisLabel = 'Kuota paket';
      jenis = 'ALLOWANCE';
    } else if (entry.entryType.includes('TOP_UP') || entry.entryType.includes('TOPUP')) {
      badgeStyle = 'emerald';
      jenisLabel = 'Top-up';
      jenis = 'TOPUP';
    } else {
      badgeStyle = 'amber';
      jenisLabel = 'Konsumsi AI';
      jenis = 'CONSUME';
    }

    return {
      id: entry.id,
      waktu: formatDateTimeId(entry.createdAt),
      jenis,
      jenisLabel,
      badgeStyle,
      perubahan: entry.amount,
      saldoSetelah: entry.balanceAfter,
      referensi: entry.description || 'Transaksi Kredit',
      kunciIdempotensi:
        entry.idempotencyKey.length > 14
          ? `${entry.idempotencyKey.slice(0, 9)}…${entry.idempotencyKey.slice(-4)}`
          : entry.idempotencyKey,
    };
  });
}

export default function BillingPage() {
  const {
    availableBalance,
    heldBalance,
    totalBalance,
    fetchBalance,
    isLoading: isBalanceLoading,
  } = useCreditStore();

  const [ledgerItems, setLedgerItems] = useState<LedgerItem[]>([]);
  const [plans, setPlans] = useState<BackendPlan[]>(FALLBACK_PLANS);
  const [activeSubscription, setActiveSubscription] = useState<BackendSubscription | null>(null);
  const [invoices, setInvoices] = useState<BackendInvoice[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isOfflinePreview, setIsOfflinePreview] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Modal Checkout & Pembayaran Invoice
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [activeCheckoutPlan, setActiveCheckoutPlan] = useState<BackendPlan | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<BackendInvoice | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<PaymentChannel>('QRIS');
  const [isCheckingOutPlanCode, setIsCheckingOutPlanCode] = useState<string | null>(null);
  const [isSimulatingPayment, setIsSimulatingPayment] = useState(false);

  // Modal Kelola Langganan
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [isCanceling, setIsCanceling] = useState(false);

  // Modal Simulasi Top-up Eceran
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState<number>(10);
  const [isTopupSubmitting, setIsTopupSubmitting] = useState(false);
  const [topupSuccessMsg, setTopupSuccessMsg] = useState<string | null>(null);

  const loadBillingWorkspace = useCallback(async () => {
    setIsLoadingData(true);
    setErrorBanner(null);

    try {
      await fetchBalance();
      const [plansRes, statusRes, ledgerRes] = await Promise.all([
        apiClient.get<unknown, BackendPlan[]>('/billing/plans'),
        apiClient.get<unknown, BillingStatusPayload>('/billing/status'),
        apiClient.get<unknown, { items?: RawBackendLedgerEntry[] } | RawBackendLedgerEntry[]>(
          '/credits/ledger',
        ),
      ]);

      setIsOfflinePreview(false);

      if (Array.isArray(plansRes) && plansRes.length > 0) {
        setPlans(plansRes);
      }

      setActiveSubscription(statusRes?.activeSubscription ?? null);
      setInvoices(Array.isArray(statusRes?.invoices) ? statusRes.invoices : []);

      const rawItems = Array.isArray(ledgerRes)
        ? ledgerRes
        : Array.isArray(ledgerRes?.items)
          ? ledgerRes.items
          : [];
      setLedgerItems(mapLedgerEntries(rawItems));
    } catch (err) {
      if (isMockOrNetworkOfflineError(err)) {
        setIsOfflinePreview(true);
        setPlans(FALLBACK_PLANS);
        setLedgerItems(FALLBACK_LEDGER);
        setActiveSubscription({
          id: 'offline-sub-pro',
          status: 'ACTIVE',
          currentPeriodStart: new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString(),
          currentPeriodEnd: new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString(),
          cancelAtPeriodEnd: false,
          plan: FALLBACK_PRO_PLAN,
        });
        setInvoices([]);
      } else {
        setIsOfflinePreview(false);
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data billing dan kredit dari server.',
        );
      }
    } finally {
      setIsLoadingData(false);
    }
  }, [fetchBalance]);

  useEffect(() => {
    loadBillingWorkspace();
  }, [loadBillingWorkspace]);

  const handleCheckoutPlan = async (plan: BackendPlan) => {
    if (isOfflinePreview) {
      setErrorBanner(
        'Checkout langsung memerlukan koneksi ke server backend. Nonaktifkan Mode Pratinjau Offline dengan login akun aktif.',
      );
      return;
    }

    setErrorBanner(null);
    setSuccessBanner(null);
    setIsCheckingOutPlanCode(plan.code);

    try {
      const res = await apiClient.post<
        unknown,
        { invoice: BackendInvoice; plan: BackendPlan }
      >('/billing/checkout', {
        planCode: plan.code,
        paymentMethod: selectedChannel,
      });

      setActiveInvoice(res.invoice);
      setActiveCheckoutPlan(res.plan ?? plan);
      setSelectedChannel((res.invoice.paymentMethod as PaymentChannel) || 'QRIS');
      setCheckoutModalOpen(true);

      const statusRes = await apiClient.get<unknown, BillingStatusPayload>('/billing/status');
      setInvoices(Array.isArray(statusRes?.invoices) ? statusRes.invoices : []);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Gagal membuat invoice checkout paket.',
      );
    } finally {
      setIsCheckingOutPlanCode(null);
    }
  };

  const handleOpenInvoiceModal = (invoice: BackendInvoice) => {
    setActiveInvoice(invoice);
    setActiveCheckoutPlan(invoice.subscription?.plan ?? null);
    const channel = invoice.paymentMethod;
    if (channel === 'QRIS' || channel === 'VA_BCA' || channel === 'GOPAY') {
      setSelectedChannel(channel);
    } else {
      setSelectedChannel('QRIS');
    }
    setCheckoutModalOpen(true);
  };

  const handleSimulatePaid = async () => {
    if (!activeInvoice) return;
    setIsSimulatingPayment(true);
    setErrorBanner(null);

    try {
      const res = await apiClient.post<
        unknown,
        { creditsGranted?: number; subscriptionStatus?: string }
      >(`/billing/invoices/${activeInvoice.id}/simulate-paid`, {
        paymentMethod: selectedChannel,
      });

      setCheckoutModalOpen(false);
      setActiveInvoice(null);
      setActiveCheckoutPlan(null);

      await loadBillingWorkspace();

      setSuccessBanner(
        `Pembayaran lunas! Paket aktif dan +${res?.creditsGranted ?? 0} kredit kuota paket telah ditambahkan ke ledger.`,
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Gagal memproses simulasi pembayaran.',
      );
    } finally {
      setIsSimulatingPayment(false);
    }
  };

  const handleCancelAutoRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCanceling(true);
    setErrorBanner(null);

    try {
      await apiClient.post('/billing/cancel', {
        reason: cancelReason.trim() || undefined,
      });
      setManageModalOpen(false);
      setCancelReason('');
      await loadBillingWorkspace();
      setSuccessBanner(
        'Perpanjangan otomatis dijadwalkan berhenti pada akhir periode aktif saat ini.',
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Gagal membatalkan perpanjangan langganan.',
      );
    } finally {
      setIsCanceling(false);
    }
  };

  const handleSimulateTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsTopupSubmitting(true);
    setTopupSuccessMsg(null);
    setErrorBanner(null);

    try {
      const idempotencyKey = `topup_manual_${Date.now()}`;
      await apiClient.post('/credits/topup-mock', {
        amount: topupAmount,
        idempotencyKey,
        description: `Simulasi Top-up ${topupAmount} Kredit`,
      });

      await loadBillingWorkspace();
      setTopupSuccessMsg(`Berhasil menambahkan ${topupAmount} kredit ke ledger akun!`);
      setTimeout(() => {
        setIsTopupModalOpen(false);
        setTopupSuccessMsg(null);
      }, 1200);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Gagal melakukan top-up kredit.',
      );
    } finally {
      setIsTopupSubmitting(false);
    }
  };

  const badgeClass = (style: 'amber' | 'emerald' | 'teal' | 'neutral') => {
    switch (style) {
      case 'amber':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'emerald':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'teal':
        return 'bg-teal-soft text-teal-dark border-teal-primary/20';
      case 'neutral':
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const invoiceStatusBadge = (status: BackendInvoice['status']) => {
    switch (status) {
      case 'PAID':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'PENDING':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'FAILED':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'EXPIRED':
      default:
        return 'bg-slate-100 text-slate-600 border-slate-200';
    }
  };

  const activePlanCode =
    activeSubscription?.plan?.code ?? (isOfflinePreview ? 'PRO_MONTHLY' : 'FREE');

  const displayTotal = isOfflinePreview ? totalBalance || 48 : totalBalance;
  const displayHeld = isOfflinePreview ? heldBalance || 6 : heldBalance;
  const displayAvailable = isOfflinePreview ? availableBalance || 42 : availableBalance;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Banner & Header Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium tracking-wide">
              Financial Integrity Engine · Append-Only
            </span>
            {isOfflinePreview && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                <ShieldAlert className="w-3 h-3" />
                Mode Pratinjau Offline
              </span>
            )}
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Kredit, Paket, dan Ledger Mutasi
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => loadBillingWorkspace()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#DCE4E2] hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-all shadow-xs"
            title="Refresh Saldo & Status Langganan"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isBalanceLoading || isLoadingData ? 'animate-spin text-teal-primary' : ''
                }`}
            />
            <span>Sinkron Saldo</span>
          </button>

          <button
            type="button"
            onClick={() => setIsTopupModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs sm:text-sm font-semibold transition-all shadow-sm shadow-teal-primary/20 hover:shadow"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Isi Ulang Kredit</span>
          </button>
        </div>
      </div>

      {/* Inline Notification Banners */}
      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700"
            aria-label="Tutup pesan error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-emerald-600 hover:text-emerald-800"
            aria-label="Tutup notifikasi sukses"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Ringkasan Saldo 3-Kartu (Header Metric Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Saldo total</span>
              <span className="p-1 rounded-md bg-slate-100 text-slate-500">
                <Wallet className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="my-2.5 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-slate-900 font-mono">
                {displayTotal}
              </span>
              <span className="text-xs text-slate-500 font-medium">kredit</span>
            </div>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            Total kepemilikan akun kandidat
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Ditahan</span>
              <span className="p-1 rounded-md bg-amber-50 text-amber-600">
                <Clock className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="my-2.5 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-amber-600 font-mono">
                {displayHeld}
              </span>
              <span className="text-xs text-amber-700/80 font-medium">kredit</span>
            </div>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            cadangan transaksi 2-phase hold aktif
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
              <span>Tersedia</span>
              <span className="p-1 rounded-md bg-teal-soft text-teal-primary">
                <Coins className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="my-2.5 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-teal-primary font-mono">
                {displayAvailable}
              </span>
              <span className="text-xs text-teal-dark font-medium">kredit</span>
            </div>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            siap dipakai untuk task AI baru
          </span>
        </div>
      </div>

      {/* 2. Tabel Riwayat Mutasi Kredit (Append-Only Ledger Table) */}
      <section className="bg-white rounded-2xl border border-[#E3EAE8] p-5 md:p-6 shadow-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E3EAE8]">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">Riwayat kredit</h2>
            <span className="text-xs text-slate-400">({ledgerItems.length} mutasi)</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 font-mono">
            <Lock className="w-3 h-3 text-slate-500" />
            <span>Hanya tambah, tidak bisa diubah</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3EAE8] text-slate-400 font-semibold uppercase tracking-wider text-[10.5px]">
                <th className="pb-3 font-semibold">Waktu</th>
                <th className="pb-3 font-semibold">Jenis</th>
                <th className="pb-3 font-semibold">Perubahan</th>
                <th className="pb-3 font-semibold">Saldo setelah</th>
                <th className="pb-3 font-semibold">Referensi</th>
                <th className="pb-3 font-semibold">Kunci idempotensi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE8] text-slate-700">
              {isLoadingData && ledgerItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    <RefreshCw className="w-4 h-4 animate-spin text-teal-primary mx-auto mb-2" />
                    <span>Memuat riwayat ledger...</span>
                  </td>
                </tr>
              ) : ledgerItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Belum ada mutasi kredit pada ledger akun ini.
                  </td>
                </tr>
              ) : (
                ledgerItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 font-medium text-slate-900 whitespace-nowrap">
                      {item.waktu}
                    </td>
                    <td className="py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${badgeClass(
                          item.badgeStyle,
                        )}`}
                      >
                        {item.jenisLabel}
                      </span>
                    </td>
                    <td className="py-3.5 whitespace-nowrap font-mono font-bold text-sm">
                      <span className={item.perubahan > 0 ? 'text-teal-primary' : 'text-amber-600'}>
                        {item.perubahan > 0 ? `+${item.perubahan}` : `−${Math.abs(item.perubahan)}`}
                      </span>
                    </td>
                    <td className="py-3.5 whitespace-nowrap font-mono font-semibold text-slate-900">
                      {item.saldoSetelah}
                    </td>
                    <td className="py-3.5 text-slate-600 max-w-xs truncate">{item.referensi}</td>
                    <td className="py-3.5 whitespace-nowrap font-mono text-[11px] text-slate-400">
                      {item.kunciIdempotensi}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Katalog Paket Langganan (3 Paket Grid) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 tracking-tight">
            Pilihan Paket dan Kuota Kredit
          </h2>
          <span className="text-xs text-slate-500">
            Kredit tidak pernah hangus selama akun aktif
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {plans.map((plan) => {
            const isSelected = plan.code === activePlanCode;
            const isPaidActive = isSelected && activeSubscription?.plan?.code === plan.code;
            const isAnnual = plan.billingPeriodDays >= 365;
            const periodLabel =
              plan.code === 'FREE' ? 'selamanya' : `per ${plan.billingPeriodDays} hari`;
            const creditLabel = isAnnual
              ? `${plan.monthlyCredits} kredit per bulan, ${plan.billingPeriodDays} hari`
              : plan.code === 'FREE'
                ? `${plan.monthlyCredits} kredit per bulan`
                : `${plan.monthlyCredits} kredit per ${plan.billingPeriodDays} hari`;

            const featureBullets =
              Array.isArray(plan.features?.bulletList) && plan.features.bulletList.length > 0
                ? plan.features.bulletList
                : DEFAULT_FEATURES_BY_CODE[plan.code] || [];

            return (
              <div
                key={plan.id}
                className={`p-6 rounded-2xl bg-white flex flex-col justify-between transition-all relative ${isSelected
                    ? 'border-2 border-teal-primary shadow-card ring-1 ring-teal-primary/20'
                    : 'border border-[#E3EAE8] shadow-xs hover:border-slate-300'
                  }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="font-bold text-slate-900 text-lg">{plan.name}</h3>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <Check className="w-3 h-3 stroke-[3]" />
                        Paket aktif
                      </span>
                    )}
                  </div>

                  {isPaidActive && activeSubscription && (
                    <div className="mb-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <CalendarClock className="w-3.5 h-3.5 text-teal-primary shrink-0" />
                        <span>
                          Aktif hingga{' '}
                          <strong className="text-slate-700">
                            {formatDateId(activeSubscription.currentPeriodEnd)}
                          </strong>
                        </span>
                      </div>
                      {activeSubscription.cancelAtPeriodEnd && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          Akan berhenti di akhir periode
                        </span>
                      )}
                    </div>
                  )}

                  <div className="my-3 flex items-baseline gap-1">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
                      {formatIdr(plan.price)}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">/{periodLabel}</span>
                  </div>

                  <p className="text-xs font-semibold text-teal-dark pb-3 mb-4 border-b border-[#E3EAE8]">
                    {creditLabel}
                  </p>

                  <ul className="space-y-2.5 text-xs text-slate-600 mb-6">
                    {featureBullets.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-primary shrink-0 mt-0.5" />
                        <span className="leading-snug">{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  {plan.code === 'FREE' ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-xl border border-[#DCE4E2] bg-slate-50 text-slate-400 font-semibold text-xs sm:text-sm flex items-center justify-center transition-all cursor-not-allowed"
                    >
                      <span>{isSelected ? 'Paket Dasar Aktif' : 'Paket Dasar'}</span>
                    </button>
                  ) : isPaidActive ? (
                    <button
                      type="button"
                      onClick={() => setManageModalOpen(true)}
                      className="w-full py-2.5 px-4 rounded-xl bg-teal-primary hover:bg-teal-dark text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-sm"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Kelola Langganan</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isCheckingOutPlanCode === plan.code}
                      onClick={() => handleCheckoutPlan(plan)}
                      className={`w-full py-2.5 px-4 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-sm disabled:opacity-60 ${plan.code === 'PRO_MONTHLY'
                          ? 'bg-teal-primary hover:bg-teal-dark text-white'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                    >
                      <span>
                        {isCheckingOutPlanCode === plan.code
                          ? 'Membuat Invoice...'
                          : `Pilih ${plan.name}`}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Riwayat Tagihan & Invoice */}
      <section className="bg-white rounded-2xl border border-[#E3EAE8] p-5 md:p-6 shadow-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E3EAE8]">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-teal-primary" />
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              Riwayat Tagihan &amp; Invoice
            </h2>
            <span className="text-xs text-slate-400">({invoices.length} invoice)</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Diverifikasi via webhook HMAC-SHA256 idempoten
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3EAE8] text-slate-400 font-semibold uppercase tracking-wider text-[10.5px]">
                <th className="pb-3 font-semibold">No. Invoice</th>
                <th className="pb-3 font-semibold">Paket</th>
                <th className="pb-3 font-semibold">Nominal</th>
                <th className="pb-3 font-semibold">Metode</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 font-semibold">Tanggal / Batas</th>
                <th className="pb-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE8] text-slate-700">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada invoice langganan. Pilih paket berbayar di atas untuk membuat checkout.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3.5 text-slate-700 whitespace-nowrap">
                      {inv.subscription?.plan?.name || 'Paket Langganan'}
                    </td>
                    <td className="py-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {formatIdr(inv.amount)}
                    </td>
                    <td className="py-3.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {inv.paymentMethod || 'QRIS'}
                    </td>
                    <td className="py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${invoiceStatusBadge(
                          inv.status,
                        )}`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3.5 text-slate-500 whitespace-nowrap">
                      {inv.status === 'PAID' && inv.paidAt
                        ? `Lunas ${formatDateTimeId(inv.paidAt)}`
                        : `Batas ${formatDateTimeId(inv.expiresAt)}`}
                    </td>
                    <td className="py-3.5 text-right whitespace-nowrap">
                      {inv.status === 'PENDING' ? (
                        <button
                          type="button"
                          onClick={() => handleOpenInvoiceModal(inv)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-teal-primary hover:bg-teal-dark text-white text-[11px] font-semibold transition-all"
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>Bayar / Simulasi</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Callout Invarian Finansial */}
      <div className="p-4 rounded-xl bg-[#F1FAF8] border border-[#BFE6DD] flex items-start gap-3 text-xs text-[#0B5F52]">
        <Lock className="w-4 h-4 text-teal-primary shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>Append-Only &amp; Anti Double-Spending Invariant (REQ-FCL-001 s/d 003):</strong>{' '}
          Saldo akun adalah representasi agregat dari seluruh riwayat ledger transaksi. Setiap
          mutasi kredit dan aktivasi webhook selalu menyertakan kunci idempotensi terlindungi
          unique constraint dan verifikasi signature HMAC-SHA256.
        </div>
      </div>

      {/* Modal Checkout & Pembayaran Invoice */}
      {checkoutModalOpen && activeInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-[#E3EAE8] shadow-floating space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE8]">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-teal-primary" />
                <h3 className="font-bold text-slate-900 text-sm">
                  Checkout &amp; Pembayaran Invoice
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup modal checkout"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-[#E3EAE8] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Nomor Invoice</span>
                <span className="font-mono font-bold text-slate-900">
                  {activeInvoice.invoiceNumber}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Paket Dipilih</span>
                <span className="font-semibold text-slate-900">
                  {activeCheckoutPlan?.name ||
                    activeInvoice.subscription?.plan?.name ||
                    'Paket Berbayar'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Total Tagihan</span>
                <span className="font-mono text-base font-extrabold text-teal-dark">
                  {formatIdr(activeInvoice.amount)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Batas Waktu Bayar</span>
                <span className="font-medium text-amber-700">
                  {formatDateTimeId(activeInvoice.expiresAt)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Pilih Metode Pembayaran
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_CHANNELS.map((ch) => {
                  const active = selectedChannel === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChannel(ch.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${active
                          ? 'bg-teal-soft border-teal-primary text-teal-dark'
                          : 'bg-white border-[#DCE4E2] text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        {ch.id === 'QRIS' ? (
                          <QrCode className="w-3.5 h-3.5" />
                        ) : ch.id === 'VA_BCA' ? (
                          <CreditCard className="w-3.5 h-3.5" />
                        ) : (
                          <Smartphone className="w-3.5 h-3.5" />
                        )}
                        <span>{ch.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500">
                {PAYMENT_CHANNELS.find((c) => c.id === selectedChannel)?.subtitle}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
              Tombol simulasi di bawah mengeksekusi endpoint non-production{' '}
              <code className="font-mono font-semibold">simulate-paid</code> di server backend agar
              secret HMAC-SHA256 tetap terlindungi.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3EAE8]">
              <button
                type="button"
                onClick={() => setCheckoutModalOpen(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isSimulatingPayment}
                onClick={handleSimulatePaid}
                className="px-4 py-2 text-xs font-semibold bg-teal-primary hover:bg-teal-dark text-white rounded-xl shadow-xs transition-all disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {isSimulatingPayment
                    ? 'Memverifikasi Pembayaran...'
                    : 'Simulasikan Pembayaran Lunas'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Kelola Langganan */}
      {manageModalOpen && activeSubscription && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-[#E3EAE8] shadow-floating space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE8]">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-teal-primary" />
                <h3 className="font-bold text-slate-900 text-sm">Kelola Langganan Aktif</h3>
              </div>
              <button
                type="button"
                onClick={() => setManageModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Tutup modal kelola langganan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-[#E3EAE8] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Paket Saat Ini</span>
                <span className="font-bold text-slate-900">{activeSubscription.plan.name}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Berlaku Hingga</span>
                <span className="font-semibold text-slate-800">
                  {formatDateId(activeSubscription.currentPeriodEnd)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Status Perpanjangan</span>
                <span
                  className={`font-semibold ${activeSubscription.cancelAtPeriodEnd ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                >
                  {activeSubscription.cancelAtPeriodEnd
                    ? 'Akan berhenti di akhir periode'
                    : 'Perpanjangan otomatis aktif'}
                </span>
              </div>
            </div>

            {activeSubscription.cancelAtPeriodEnd ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Langganan Anda sudah dijadwalkan untuk berhenti pada{' '}
                  <strong>{formatDateId(activeSubscription.currentPeriodEnd)}</strong>. Anda tetap
                  dapat menggunakan seluruh sisa kredit yang ada.
                </p>
                <div className="flex justify-end pt-2 border-t border-[#E3EAE8]">
                  <button
                    type="button"
                    onClick={() => setManageModalOpen(false)}
                    className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-xl"
                  >
                    Mengerti
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCancelAutoRenew} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alasan Pembatalan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Contoh: Sudah mendapatkan pekerjaan"
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE4E2] text-xs focus:outline-none focus:ring-2 focus:ring-teal-primary/30"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3EAE8]">
                  <button
                    type="button"
                    onClick={() => setManageModalOpen(false)}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800"
                  >
                    Pertahankan Paket
                  </button>
                  <button
                    type="submit"
                    disabled={isCanceling}
                    className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xl transition-all disabled:opacity-60"
                  >
                    {isCanceling ? 'Memproses...' : 'Batalkan Perpanjangan Otomatis'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Simulasi Top-up Eceran */}
      {isTopupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 border border-[#E3EAE8] shadow-floating space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E3EAE8]">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-teal-primary" />
                <h3 className="font-bold text-slate-900 text-sm">Simulasi Isi Ulang Kredit</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsTopupModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            </div>

            {topupSuccessMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                {topupSuccessMsg}
              </div>
            )}

            <form onSubmit={handleSimulateTopup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Jumlah Kredit yang Ditambahkan
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[10, 20, 50].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmount(amt)}
                      className={`py-2 rounded-xl text-xs font-bold font-mono transition-all border ${topupAmount === amt
                          ? 'bg-teal-soft text-teal-dark border-teal-primary'
                          : 'bg-white border-[#DCE4E2] text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                      +{amt} Kredit
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-tight">
                Simulasi ini langsung mencatat mutasi atomik di tabel{' '}
                <code className="font-mono text-teal-dark">credit_ledger_entries</code> backend.
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3EAE8]">
                <button
                  type="button"
                  onClick={() => setIsTopupModalOpen(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isTopupSubmitting}
                  className="px-4 py-1.5 text-xs font-semibold bg-teal-primary hover:bg-teal-dark text-white rounded-xl shadow-xs transition-all disabled:opacity-60"
                >
                  {isTopupSubmitting ? 'Memproses...' : 'Tambahkan Kredit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
