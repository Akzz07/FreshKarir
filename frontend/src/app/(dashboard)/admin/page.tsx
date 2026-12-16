'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldAlert,
  Users,
  Cpu,
  Coins,
  CheckCircle2,
  Search,
  Lock,
  Loader2,
  Sparkles,
  BarChart3,
  X,
  RefreshCw,
  AlertTriangle,
  ArrowRight,
  Activity,
  WifiOff,
  Clock,
  Crown,
  BookOpen,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/use-auth-store';

interface AdminUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
  balance: number;
  totalBalance?: number;
  heldBalance?: number;
  plan: string;
  planCode?: string;
  aiCallsCount?: number;
  lastLoginAt?: string | null;
  createdAt: string;
}

interface PlatformOverview {
  kpis: {
    totalUsers: number;
    activeCandidates: number;
    suspendedUsers?: number;
    totalAiCalls?: number;
    totalAiTokensConsumed: number;
    estimatedAiCostUsd: number;
    ledgerDiscrepancy: number;
    totalAccountsChecked?: number;
    averageLatencyMs: number;
    aiSuccessRate?: number;
  };
  aiModelBreakdown: Array<{
    model: string;
    calls?: number;
    usagePercentage: number;
    totalTokens?: number;
    costUsd?: number;
    latencyMs: number;
  }>;
  subscriptionBreakdown: Array<{ plan: string; count: number }>;
}

interface TelemetryItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  taskType: string;
  provider: string;
  modelName: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  latencyMs: number;
  status: string;
  errorCode?: string | null;
  createdAt: string;
}

interface TaskBreakdownItem {
  taskType: string;
  calls: number;
  totalTokens: number;
  costUsd: number;
  avgLatencyMs: number;
}

interface TelemetryResponse {
  items: TelemetryItem[];
  taskBreakdown: TaskBreakdownItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

interface LedgerAnomaly {
  accountId: string;
  userId: string;
  accountBalance: number;
  reservedBalance: number;
  expectedBalanceFromLatestLedger: number | null;
  issue: string;
}

interface LedgerReconciliationResult {
  totalAccountsChecked: number;
  discrepancyCount: number;
  reconciledAt: string;
  anomalies: LedgerAnomaly[];
}

interface AuditLogPreviewItem {
  id: string;
  createdAt: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetEntity: string;
  targetId?: string | null;
  ipAddress: string;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AdminDashboardPage() {
  const { user: currentUser } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'audit'>('overview');
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryResponse | null>(null);
  const [telemetryPage, setTelemetryPage] = useState(1);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPagination, setUsersPagination] = useState({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });
  const [auditPreview, setAuditPreview] = useState<AuditLogPreviewItem[]>([]);
  const [searchUser, setSearchUser] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [isTelemetryLoading, setIsTelemetryLoading] = useState(false);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const [isOfflinePreview, setIsOfflinePreview] = useState(false);

  // Rekonsiliasi Ledger Interaktif
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconciliationResult, setReconciliationResult] =
    useState<LedgerReconciliationResult | null>(null);

  // Modal Penyesuaian Kredit & Status Error
  const [selectedUserForCredit, setSelectedUserForCredit] = useState<AdminUser | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<number>(5);
  const [adjustReason, setAdjustReason] = useState('Kompensasi kendala AI timeout');
  const [creditError, setCreditError] = useState<string | null>(null);
  const [creditSuccessBanner, setCreditSuccessBanner] = useState<string | null>(null);
  const [isSubmittingCredit, setIsSubmittingCredit] = useState(false);
  const [statusActionError, setStatusActionError] = useState<string | null>(null);

  // Modal Aktivasi / Ubah Paket Akun (Jadikan Pro)
  const [selectedUserForPlan, setSelectedUserForPlan] = useState<AdminUser | null>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<'PRO_MONTHLY' | 'CAREER_PASS' | 'FREE'>('PRO_MONTHLY');
  const [grantPlanCredits, setGrantPlanCredits] = useState(true);
  const [planReason, setPlanReason] = useState('Aktivasi paket Pro secara manual oleh Admin');
  const [planError, setPlanError] = useState<string | null>(null);
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const normalized = searchUser.trim();
      setDebouncedUserSearch((prev) => {
        if (prev !== normalized) {
          setUsersPage(1);
        }
        return normalized;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchUser]);

  const loadOverviewAndAudit = useCallback(async () => {
    setIsLoading(true);
    try {
      const [overRes, auditRes] = await Promise.all([
        apiClient.get<any, PlatformOverview>('/admin/overview'),
        apiClient.get<any, { items?: AuditLogPreviewItem[] }>(
          '/admin/audit-logs?limit=8&includeReconciliation=false',
        ),
      ]);

      const overviewData = (overRes as any)?.kpis ? overRes : (overRes as any)?.data;
      if (overviewData?.kpis) setOverview(overviewData as PlatformOverview);

      const auditData = (auditRes as any)?.items ? auditRes : (auditRes as any)?.data;
      if (Array.isArray(auditData?.items)) setAuditPreview(auditData.items as AuditLogPreviewItem[]);

      setIsOfflinePreview(false);
    } catch {
      setIsOfflinePreview(true);
      setOverview({
        kpis: {
          totalUsers: 3,
          activeCandidates: 2,
          suspendedUsers: 0,
          totalAiCalls: 12,
          totalAiTokensConsumed: 24500,
          estimatedAiCostUsd: 0.04,
          ledgerDiscrepancy: 0,
          totalAccountsChecked: 3,
          averageLatencyMs: 680,
          aiSuccessRate: 100,
        },
        aiModelBreakdown: [
          {
            model: 'gemini-2.5-flash',
            calls: 10,
            usagePercentage: 83,
            totalTokens: 18500,
            costUsd: 0.015,
            latencyMs: 540,
          },
          {
            model: 'gemini-2.5-pro',
            calls: 2,
            usagePercentage: 17,
            totalTokens: 6000,
            costUsd: 0.025,
            latencyMs: 1380,
          },
        ],
        subscriptionBreakdown: [
          { plan: 'Pro Bulanan (30 kredit/bln)', count: 1 },
          { plan: 'Gratis / Tanpa Paket Berbayar (10 kredit/bln)', count: 1 },
        ],
      });
      setAuditPreview([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadTelemetry = useCallback(async () => {
    setIsTelemetryLoading(true);
    try {
      const telRes = await apiClient.get<any, TelemetryResponse>(
        `/admin/telemetry?page=${telemetryPage}&limit=15`,
      );
      const telemetryData = (telRes as any)?.items ? telRes : (telRes as any)?.data;
      if (telemetryData?.items) {
        setTelemetry(telemetryData as TelemetryResponse);
      }
    } catch {
      setTelemetry((prev) =>
        prev ?? {
          items: [],
          taskBreakdown: [],
          pagination: { total: 0, page: 1, limit: 15, totalPages: 1 },
        },
      );
    } finally {
      setIsTelemetryLoading(false);
    }
  }, [telemetryPage]);

  const loadUsers = useCallback(async () => {
    setIsUsersLoading(true);
    try {
      const params = new URLSearchParams({
        paginated: 'true',
        page: String(usersPage),
        limit: '25',
      });
      if (debouncedUserSearch) {
        params.set('search', debouncedUserSearch);
      }
      if (userStatusFilter !== 'ALL') {
        params.set('status', userStatusFilter);
      }

      const usersRes = await apiClient.get<
        any,
        | AdminUser[]
        | {
            items: AdminUser[];
            pagination: { total: number; page: number; limit: number; totalPages: number };
          }
      >(`/admin/users?${params.toString()}`);

      const payload = (usersRes as any)?.items || Array.isArray(usersRes)
        ? usersRes
        : (usersRes as any)?.data;

      if (payload && Array.isArray(payload.items)) {
        setUsers(payload.items as AdminUser[]);
        if (payload.pagination) {
          setUsersPagination(payload.pagination);
        }
      } else if (Array.isArray(payload)) {
        setUsers(payload as AdminUser[]);
        setUsersPagination({
          total: payload.length,
          page: 1,
          limit: 25,
          totalPages: 1,
        });
      }
    } catch {
      const fallbackUsers: AdminUser[] = [
        {
          id: 'user-aulia-01',
          fullName: 'Aulia Rahma',
          email: 'aulia.rahma@mail.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
          balance: 42,
          totalBalance: 48,
          heldBalance: 6,
          plan: 'Pro Bulanan',
          planCode: 'PRO_MONTHLY',
          aiCallsCount: 9,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'user-admin-01',
          fullName: 'Super Administrator FreshCareer',
          email: 'admin@freshcareer.id',
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
          balance: 9999,
          totalBalance: 9999,
          heldBalance: 0,
          plan: 'Enterprise Staff',
          planCode: 'STAFF',
          aiCallsCount: 0,
          createdAt: new Date(Date.now() - 86400000 * 30).toISOString(),
        },
      ].filter((u) => {
        if (userStatusFilter !== 'ALL' && u.status !== userStatusFilter) return false;
        if (!debouncedUserSearch) return true;
        const q = debouncedUserSearch.toLowerCase();
        return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      });
      setUsers(fallbackUsers);
      setUsersPagination({
        total: fallbackUsers.length,
        page: 1,
        limit: 25,
        totalPages: 1,
      });
    } finally {
      setIsUsersLoading(false);
    }
  }, [usersPage, debouncedUserSearch, userStatusFilter]);

  const loadAdminData = useCallback(async () => {
    await Promise.all([loadOverviewAndAudit(), loadTelemetry(), loadUsers()]);
  }, [loadOverviewAndAudit, loadTelemetry, loadUsers]);

  useEffect(() => {
    loadOverviewAndAudit();
  }, [loadOverviewAndAudit]);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleRunReconciliation = async () => {
    setIsReconciling(true);
    try {
      const res = await apiClient.get<any, LedgerReconciliationResult>(
        '/admin/ledger-reconciliation',
      );
      const data = (res as any)?.totalAccountsChecked !== undefined ? res : (res as any)?.data;
      if (data) {
        setReconciliationResult(data as LedgerReconciliationResult);
      }
      await loadAdminData();
    } catch {
      // Biarkan hasil tetap null bila offline
    } finally {
      setIsReconciling(false);
    }
  };

  const handleOpenCreditModal = (target: AdminUser) => {
    setSelectedUserForCredit(target);
    setCreditError(null);
    setAdjustAmount(5);
    setAdjustReason('Kompensasi kendala AI timeout');
  };

  const handleAdjustCreditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserForCredit) return;

    setCreditError(null);
    if (!Number.isInteger(adjustAmount) || adjustAmount === 0) {
      setCreditError('Nominal perubahan kredit harus bilangan bulat dan tidak boleh bernilai 0.');
      return;
    }
    if (adjustAmount < -1000 || adjustAmount > 10000) {
      setCreditError('Nominal perubahan kredit harus di antara -1.000 hingga 10.000.');
      return;
    }
    if (!adjustReason.trim() || adjustReason.trim().length < 5) {
      setCreditError('Alasan audit SOC2 wajib diisi minimal 5 karakter.');
      return;
    }

    setIsSubmittingCredit(true);
    try {
      const res = await apiClient.post<any, { success: boolean; newBalance: number }>(
        `/admin/users/${selectedUserForCredit.id}/adjust-credits`,
        {
          amount: Number(adjustAmount),
          reason: adjustReason.trim(),
        },
      );
      const payload = (res as any)?.newBalance !== undefined ? res : (res as any)?.data;
      setCreditSuccessBanner(
        `Saldo ${selectedUserForCredit.fullName} berhasil disesuaikan sebesar ${Number(adjustAmount) > 0 ? `+${adjustAmount}` : adjustAmount
        } kredit (Saldo total baru: ${payload?.newBalance ?? '-'}). Tercatat di SOC2 Audit Log.`,
      );
      setSelectedUserForCredit(null);
      await loadAdminData();
    } catch (err: unknown) {
      // Tampilkan pesan error backend yang sesungguhnya; jangan mutasi UI secara diam-diam
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menyesuaikan saldo kredit. Periksa input atau izin administrator.';
      setCreditError(message);
    } finally {
      setIsSubmittingCredit(false);
    }
  };

  const toggleUserStatus = async (target: AdminUser) => {
    setStatusActionError(null);
    const nextStatus = target.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiClient.post(`/admin/users/${target.id}/status`, {
        status: nextStatus,
        reason: `Perubahan status via Admin Console menjadi ${nextStatus}`,
      });
      await loadAdminData();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal mengubah status pengguna.';
      setStatusActionError(message);
    }
  };

  const isPaidPlanUser = (u: AdminUser): boolean =>
    u.planCode === 'PRO_MONTHLY' ||
    u.planCode === 'CAREER_PASS' ||
    (u.planCode === undefined && u.plan !== 'Gratis' && u.plan !== 'Enterprise Staff');

  const handleOpenPlanModal = (target: AdminUser) => {
    const currentlyPaid = isPaidPlanUser(target);
    setSelectedUserForPlan(target);
    setSelectedPlanCode(currentlyPaid ? 'FREE' : 'PRO_MONTHLY');
    setGrantPlanCredits(!currentlyPaid);
    setPlanReason(
      currentlyPaid
        ? 'Pengelolaan / penyesuaian paket langganan oleh Admin'
        : 'Aktivasi akun Pro secara manual oleh Admin',
    );
    setPlanError(null);
  };

  const handleUpdatePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserForPlan) return;

    setPlanError(null);
    setIsSubmittingPlan(true);
    try {
      const res = await apiClient.post<
        any,
        { success: boolean; planCode: string; planName: string; creditsGranted: number }
      >(`/admin/users/${selectedUserForPlan.id}/subscription`, {
        planCode: selectedPlanCode,
        grantPlanCredits: selectedPlanCode !== 'FREE' ? grantPlanCredits : false,
        reason: planReason.trim() || 'Perubahan paket melalui Konsol Admin',
      });
      const payload = (res as any)?.planName !== undefined ? res : (res as any)?.data;
      const granted = payload?.creditsGranted ?? 0;
      const planLabel = payload?.planName || selectedPlanCode;
      setCreditSuccessBanner(
        selectedPlanCode === 'FREE'
          ? `Akun ${selectedUserForPlan.fullName} berhasil dikembalikan ke paket Gratis.`
          : `Akun ${selectedUserForPlan.fullName} berhasil diaktifkan menjadi ${planLabel}${
              granted > 0 ? ` (+${granted} kredit AI)` : ''
            }. Tercatat di SOC2 Audit Log.`,
      );
      setSelectedUserForPlan(null);
      await loadAdminData();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal memperbarui status paket akun.';
      setPlanError(message);
    } finally {
      setIsSubmittingPlan(false);
    }
  };

  const totalTokensFormatted = useMemo(() => {
    const tokens = overview?.kpis.totalAiTokensConsumed || 0;
    if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(2)}M`;
    if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}K`;
    return `${tokens}`;
  }, [overview?.kpis.totalAiTokensConsumed]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header Admin Console */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl p-6 text-white shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-purple-500/20 text-purple-300">
              <ShieldAlert className="w-4 h-4" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-purple-300">
              Back Office Console · SOC2 Compliant
            </span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">
            Konsol Manajemen Platform FreshCareer
          </h1>
          <p className="text-xs text-slate-300">
            Akses Terotorisasi: Administrator Platform (
            <span className="text-teal-300 font-semibold">
              {currentUser?.fullName || 'Administrator'} · {currentUser?.role || 'SUPER_ADMIN'}
            </span>
            )
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <Link
            href="/admin/api-docs"
            className="px-3 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-400/30 text-xs font-semibold text-purple-200 flex items-center gap-1.5 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Dokumentasi API</span>
          </Link>

          <button
            type="button"
            onClick={() => loadAdminData()}
            disabled={isLoading}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Data</span>
          </button>

          <span className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-mono text-emerald-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              AI Success: {overview?.kpis.aiSuccessRate ?? 100}%
            </span>
          </span>
        </div>
      </div>

      {/* Offline Preview Warning Banner */}
      {isOfflinePreview && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 flex items-center gap-3 text-xs shadow-xs">
          <WifiOff className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <strong className="font-bold block">
              Mode Pratinjau Offline: Backend Admin tidak terjangkau
            </strong>
            <span className="text-amber-800">
              Pastikan Anda login dengan akun ADMIN / SUPER_ADMIN (`admin@freshcareer.id`) dan server NestJS berjalan pada port 3000.
            </span>
          </div>
        </div>
      )}

      {/* Credit Adjustment Success Banner */}
      {creditSuccessBanner && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{creditSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setCreditSuccessBanner(null)}
            className="p-1 text-emerald-600 hover:text-emerald-800 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 3 Admin Tabs */}
      <div className="flex items-center gap-2 border-b border-[#E3EAE8] pb-1 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${activeTab === 'overview'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Ringkasan Platform & AI Telemetry</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${activeTab === 'users'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>
            Manajemen Pengguna &amp; Saldo Kredit (
            {overview?.kpis.totalUsers ?? usersPagination.total})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shrink-0 ${activeTab === 'audit'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>SOC2 Immutable Audit Trail</span>
        </button>
      </div>

      {/* ======================================================== */}
      {/* TAB 1: OVERVIEW & AI TELEMETRY                           */}
      {/* ======================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
              <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-teal-primary" />
                <span>Total Pengguna</span>
              </span>
              <div className="text-3xl font-extrabold text-slate-900 font-mono">
                {(overview?.kpis.totalUsers ?? 0).toLocaleString()}
              </div>
              <span className="text-[11px] text-slate-600 font-medium block">
                {overview?.kpis.activeCandidates ?? 0} kandidat aktif ·{' '}
                {overview?.kpis.suspendedUsers ?? 0} disuspend
              </span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
              <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-purple-600" />
                <span>Token AI Terpakai</span>
              </span>
              <div className="text-3xl font-extrabold text-slate-900 font-mono">
                {totalTokensFormatted}
              </div>
              <span className="text-[11px] text-slate-500 font-mono block">
                {overview?.kpis.totalAiCalls ?? 0} eksekusi · $
                {(overview?.kpis.estimatedAiCostUsd || 0).toFixed(4)} USD
              </span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
              <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-amber-500" />
                <span>Rekonsiliasi Ledger</span>
              </span>
              <div
                className={`text-3xl font-extrabold font-mono ${(overview?.kpis.ledgerDiscrepancy ?? 0) === 0
                    ? 'text-emerald-700'
                    : 'text-rose-600'
                  }`}
              >
                {overview?.kpis.ledgerDiscrepancy ?? 0} Selisih
              </div>
              <span className="text-[11px] text-emerald-700 font-semibold block">
                {overview?.kpis.totalAccountsChecked ?? 0} akun diaudit terhadap mutasi ledger
              </span>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
              <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-teal-primary" />
                <span>Latensi Rata-rata AI</span>
              </span>
              <div className="text-3xl font-extrabold text-slate-900 font-mono">
                {overview?.kpis.averageLatencyMs ?? 0} ms
              </div>
              <span className="text-[11px] text-slate-500 block">
                Tingkat keberhasilan: {overview?.kpis.aiSuccessRate ?? 100}%
              </span>
            </div>
          </div>

          {/* Interactive Ledger Reconciliation Control */}
          <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Audit Integritas Double-Entry Credit Ledger</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Memverifikasi kesesuaian berantai `prev.balanceAfter + amount === balanceAfter` serta invariant `reservedBalance &le; balance`.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunReconciliation}
                disabled={isReconciling || isOfflinePreview}
                className="px-4 py-2 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-colors flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {isReconciling ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Mengaudit Ledger...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Jalankan Rekonsiliasi Ledger</span>
                  </>
                )}
              </button>
            </div>

            {reconciliationResult && (
              <div
                className={`p-3.5 rounded-xl border text-xs space-y-2 ${reconciliationResult.discrepancyCount === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold">
                    {reconciliationResult.discrepancyCount === 0
                      ? `✓ Rekonsiliasi Lulus: 0 selisih pada ${reconciliationResult.totalAccountsChecked} CreditAccount.`
                      : `⚠️ Terdeteksi ${reconciliationResult.discrepancyCount} anomali ledger dari ${reconciliationResult.totalAccountsChecked} akun!`}
                  </span>
                  <span className="font-mono text-[11px] opacity-80">
                    {formatDateTime(reconciliationResult.reconciledAt)}
                  </span>
                </div>

                {reconciliationResult.anomalies.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 font-mono text-[11px]">
                    {reconciliationResult.anomalies.map((a) => (
                      <li key={a.accountId}>
                        Account {a.accountId} (User {a.userId}): {a.issue}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* AI Model Routing & Subscription Distribution */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* AI Model Routing */}
            <div className="bg-white p-6 rounded-2xl border border-app-border shadow-card space-y-4">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
                <span>Distribusi Model AI (Telemetri Riil)</span>
                <span className="text-[10px] text-teal-primary bg-teal-softest px-2 py-0.5 rounded-md">
                  Smart Routing
                </span>
              </h3>
              <div className="space-y-3">
                {overview?.aiModelBreakdown.map((m, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-700 truncate">{m.model}</span>
                      <span className="font-bold text-slate-900 font-mono shrink-0">
                        {m.usagePercentage}% · {m.calls ?? 0} calls · ${(m.costUsd ?? 0).toFixed(4)} ·{' '}
                        {m.latencyMs}ms
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${idx % 2 === 0 ? 'bg-teal-primary' : 'bg-purple-600'
                          }`}
                        style={{ width: `${Math.max(m.usagePercentage, 4)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-slate-100">
                Eksekusi cepat dialihkan ke model Flash (biaya rendah), sedangkan penalaran tingkat lanjut dicatat akurat di tabel `ai_usage_telemetries`.
              </p>
            </div>

            {/* Subscription Distribution */}
            <div className="bg-white p-6 rounded-2xl border border-app-border shadow-card space-y-4">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
                <span>Sebaran Paket Langganan Aktif</span>
                <span className="text-[10px] text-slate-400">
                  {overview?.kpis.activeCandidates ?? 0} Kandidat Aktif
                </span>
              </h3>
              <div className="space-y-2.5">
                {overview?.subscriptionBreakdown.map((s, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold text-slate-800">{s.plan}</span>
                    <span className="font-bold font-mono text-slate-900">{s.count} Pengguna</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Ringkasan per Task Type */}
          <div className="bg-white p-6 rounded-2xl border border-app-border shadow-card space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-teal-primary" />
                <span>Ringkasan Biaya & Latensi per AI Task Type</span>
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                {telemetry?.pagination.total ?? 0} total eksekusi tercatat
              </span>
            </div>

            {!telemetry?.taskBreakdown || telemetry.taskBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                Belum ada ringkasan task type di tabel telemetri.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {telemetry.taskBreakdown.map((tb) => (
                  <div
                    key={tb.taskType}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5"
                  >
                    <span className="text-[11px] font-bold font-mono text-teal-dark block">
                      {tb.taskType}
                    </span>
                    <div className="text-lg font-extrabold text-slate-900 font-mono">
                      {tb.calls} calls
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {tb.totalTokens.toLocaleString()} tok · ${tb.costUsd.toFixed(4)} ·{' '}
                      {tb.avgLatencyMs}ms
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabel Log Eksekusi AI Terbaru */}
          <div className="bg-white p-6 rounded-2xl border border-app-border shadow-card space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Log Eksekusi AI Terbaru (`ai_usage_telemetries`)
                </h3>
                <p className="text-xs text-slate-500">
                  Pemantauan token masuk/keluar, biaya USD, latensi, dan status eksekusi AI Gateway
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                    <th className="pb-3 px-2">Waktu</th>
                    <th className="pb-3 px-2">Pengguna</th>
                    <th className="pb-3 px-2">Task</th>
                    <th className="pb-3 px-2">Model</th>
                    <th className="pb-3 px-2">Token (In / Out)</th>
                    <th className="pb-3 px-2">Biaya USD</th>
                    <th className="pb-3 px-2">Latensi</th>
                    <th className="pb-3 px-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!telemetry?.items || telemetry.items.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Belum ada rekaman eksekusi AI Gateway.
                      </td>
                    </tr>
                  ) : (
                    telemetry.items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-2 whitespace-nowrap font-mono text-[11px] text-slate-500">
                          {formatDateTime(item.createdAt)}
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{item.userName}</div>
                          <div className="text-[10.5px] text-slate-400">{item.userEmail}</div>
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap font-mono font-bold text-[11px] text-slate-800">
                          {item.taskType}
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap font-mono text-[11px] text-slate-600">
                          {item.modelName}
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap font-mono text-[11px]">
                          {item.inputTokens} / {item.outputTokens} ({item.totalTokens})
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap font-mono text-[11px] text-slate-800">
                          ${Number(item.costUsd).toFixed(5)}
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap font-mono text-[11px] text-slate-600">
                          {item.latencyMs} ms
                        </td>
                        <td className="py-3 px-2 whitespace-nowrap text-right">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${item.status === 'SUCCESS'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Telemetry */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <span className="font-mono">
                Halaman {telemetry?.pagination.page ?? telemetryPage} dari{' '}
                {telemetry?.pagination.totalPages ?? 1} · Total {telemetry?.pagination.total ?? 0}{' '}
                eksekusi
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTelemetryPage((p) => Math.max(1, p - 1))}
                  disabled={isTelemetryLoading || telemetryPage <= 1}
                  className="px-3 py-1.5 rounded-lg border border-app-border bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTelemetryPage((p) =>
                      Math.min(telemetry?.pagination.totalPages ?? 1, p + 1),
                    )
                  }
                  disabled={
                    isTelemetryLoading ||
                    telemetryPage >= (telemetry?.pagination.totalPages ?? 1)
                  }
                  className="px-3 py-1.5 rounded-lg border border-app-border bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 2: MANAJEMEN PENGGUNA & SALDO KREDIT                 */}
      {/* ======================================================== */}
      {activeTab === 'users' && (
        <div className="bg-white rounded-2xl border border-app-border shadow-card p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-app-border">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Direktori Pengguna Terdaftar ({usersPagination.total})
              </h2>
              <p className="text-xs text-slate-500">
                Kelola status akses kandidat dan lakukan penyesuaian kredit manual dengan audit trail
              </p>
            </div>

            {/* Search & Status Filter */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-app-border p-0.5 bg-slate-50">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'ACTIVE', label: 'Aktif' },
                    { id: 'SUSPENDED', label: 'Suspended' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setUserStatusFilter(st.id);
                      setUsersPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      userStatusFilter === st.id
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari nama atau email..."
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-app-border focus:outline-none focus:border-slate-800"
                />
              </div>
            </div>
          </div>

          {statusActionError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{statusActionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusActionError(null)}
                className="p-1 text-rose-600 hover:text-rose-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* User Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                  <th className="pb-3 px-3">Kandidat / Pengguna</th>
                  <th className="pb-3 px-3">Role</th>
                  <th className="pb-3 px-3">Status</th>
                  <th className="pb-3 px-3">Paket Aktif</th>
                  <th className="pb-3 px-3">Aksi AI</th>
                  <th className="pb-3 px-3">Tersedia / Ditahan</th>
                  <th className="pb-3 px-3 text-right">Aksi Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {isUsersLoading && users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memuat daftar pengguna...</span>
                      </span>
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Tidak ditemukan pengguna yang cocok dengan filter pencarian.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isStaff = u.role === 'ADMIN' || u.role === 'SUPER_ADMIN';
                    const isSelf = currentUser?.id === u.id;
                    const held = u.heldBalance ?? 0;
                    const canAdjustCredits =
                      !isSelf && (!isStaff || currentUser?.role === 'SUPER_ADMIN');

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-3">
                        <div className="font-bold text-slate-900">{u.fullName}</div>
                        <div className="text-[11px] text-slate-400">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${isStaff
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-slate-100 text-slate-700'
                            }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${u.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${u.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                          />
                          <span>{u.status}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-3">
                        {isPaidPlanUser(u) ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            <Crown className="w-3 h-3 text-amber-600" />
                            <span>{u.plan}</span>
                          </span>
                        ) : (
                          <span className="text-slate-600 font-semibold">{u.plan}</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-700">
                        {u.aiCallsCount ?? 0} calls
                      </td>
                      <td className="py-3.5 px-3 font-mono">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">
                            {u.balance} tersedia
                          </span>
                          {held > 0 && (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 rounded-md">
                              {held} ditahan
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          {!isStaff && !isSelf && (
                            <button
                              type="button"
                              onClick={() => handleOpenPlanModal(u)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 border ${
                                isPaidPlanUser(u)
                                  ? 'text-purple-700 bg-purple-50 hover:bg-purple-100 border-purple-200'
                                  : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                              }`}
                            >
                              <Crown className="w-3 h-3" />
                              <span>{isPaidPlanUser(u) ? 'Kelola Paket' : 'Jadikan Pro'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={!canAdjustCredits}
                            title={
                              isSelf
                                ? 'Administrator tidak dapat menyesuaikan kredit akun sendiri'
                                : !canAdjustCredits
                                  ? 'Hanya SUPER_ADMIN yang dapat menyesuaikan kredit akun staff'
                                  : 'Sesuaikan saldo kredit pengguna'
                            }
                            onClick={() => canAdjustCredits && handleOpenCreditModal(u)}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-100"
                          >
                            <Coins className="w-3 h-3 text-amber-600" />
                            <span>Sesuaikan Kredit</span>
                          </button>

                          {!isStaff && !isSelf && (
                            <button
                              type="button"
                              onClick={() => toggleUserStatus(u)}
                              className={`px-2 py-1 text-xs font-semibold rounded-lg transition-colors ${u.status === 'ACTIVE'
                                  ? 'text-rose-600 hover:bg-rose-50'
                                  : 'text-emerald-600 hover:bg-emerald-50'
                                }`}
                            >
                              {u.status === 'ACTIVE' ? 'Suspend' : 'Aktifkan'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Users */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <span className="font-mono">
              Halaman {usersPagination.page} dari {usersPagination.totalPages} · Total{' '}
              {usersPagination.total} pengguna
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                disabled={isUsersLoading || usersPage <= 1}
                className="px-3 py-1.5 rounded-lg border border-app-border bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                onClick={() =>
                  setUsersPage((p) => Math.min(usersPagination.totalPages, p + 1))
                }
                disabled={isUsersLoading || usersPage >= usersPagination.totalPages}
                className="px-3 py-1.5 rounded-lg border border-app-border bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* TAB 3: SOC2 IMMUTABLE AUDIT TRAIL                        */}
      {/* ======================================================== */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-app-border shadow-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-app-border">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Jejak Audit SOC2 & Kepatuhan Keamanan (8 Terbaru)
                </h2>
                <p className="text-xs text-slate-500">
                  Seluruh perubahan state, aksi admin, dan mutasi kredit tersimpan permanen (Append-Only)
                </p>
              </div>

              <Link
                href="/audit"
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors flex items-center gap-1.5 self-start sm:self-auto"
              >
                <span>Buka Konsol Audit Lengkap (W09)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {auditPreview.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                      <th className="pb-2.5 px-2">Waktu</th>
                      <th className="pb-2.5 px-2">Aktor</th>
                      <th className="pb-2.5 px-2">Aksi</th>
                      <th className="pb-2.5 px-2">Target</th>
                      <th className="pb-2.5 px-2">IP Address</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditPreview.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {formatDateTime(log.createdAt)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap font-semibold text-slate-800">
                          {log.actorName}{' '}
                          <span className="text-[10px] font-mono text-slate-400">
                            · {log.actorRole}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap font-mono font-bold text-[11px] text-amber-800">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap font-mono text-[11px] text-slate-600">
                          {log.targetEntity}
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap font-mono text-[11px] text-slate-500">
                          {log.ipAddress}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">
                Belum ada pratinjau audit log yang dimuat.
              </p>
            )}

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700 space-y-2">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Kepatuhan Keamanan Berjalan (SOC2 REQ-SAA-001/002):</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-slate-600">
                <li>Semua penyesuaian saldo admin wajib menyertakan alasan investigasi minimal 5 karakter.</li>
                <li>Token reuse revocation memantau siklus refresh token JWT untuk mencegah pencurian sesi.</li>
                <li>Data retensi log dijamin tersimpan minimal 2 tahun tanpa hak hapus (append-only trail).</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PENYESUAIAN KREDIT MANUAL */}
      {selectedUserForCredit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-md overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-slate-900 text-base">Penyesuaian Kredit Manual</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserForCredit(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdjustCreditSubmit} className="p-6 space-y-4">
              {creditError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{creditError}</span>
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                <span className="text-slate-400 block text-[11px]">Target Kandidat:</span>
                <span className="font-bold text-slate-900 block">
                  {selectedUserForCredit.fullName} ({selectedUserForCredit.email})
                </span>
                <span className="text-slate-600 text-[11px] block mt-1">
                  Saldo tersedia: <strong>{selectedUserForCredit.balance} Kredit</strong> · Ditahan:{' '}
                  <strong>{selectedUserForCredit.heldBalance ?? 0} Kredit</strong>
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nominal Perubahan Kredit (+ / −)
                </label>
                <input
                  type="number"
                  min={-1000}
                  max={10000}
                  step={1}
                  value={Number.isNaN(adjustAmount) ? '' : adjustAmount}
                  onChange={(e) => setAdjustAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-app-border focus:outline-none focus:border-slate-800"
                  required
                />
                <span className="text-[10.5px] text-slate-400 mt-1 block">
                  Gunakan angka positif untuk menambah (misal: 5), atau negatif untuk memotong (misal: -3).
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Alasan Investigasi / Justifikasi Audit (Wajib, min. 5 karakter)
                </label>
                <textarea
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  rows={3}
                  placeholder="Contoh: Kompensasi kendala AI timeout pada analisis lowongan"
                  className="w-full p-3 text-xs rounded-xl border border-app-border focus:outline-none focus:border-slate-800"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedUserForCredit(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCredit}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                >
                  {isSubmittingCredit ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan & Catat ke Audit Log</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL AKTIVASI / KELOLA PAKET PRO */}
      {selectedUserForPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-md overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-slate-900 text-base">Kelola Paket Akun Pengguna</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserForPlan(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdatePlanSubmit} className="p-6 space-y-4">
              {planError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{planError}</span>
                </div>
              )}

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                <span className="text-slate-400 block text-[11px]">Target Pengguna:</span>
                <span className="font-bold text-slate-900 block">
                  {selectedUserForPlan.fullName} ({selectedUserForPlan.email})
                </span>
                <span className="text-slate-600 text-[11px] block mt-1">
                  Paket saat ini: <strong>{selectedUserForPlan.plan}</strong> · Saldo:{' '}
                  <strong>{selectedUserForPlan.balance} Kredit</strong>
                </span>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Pilih Paket Target
                </label>
                {(
                  [
                    {
                      code: 'PRO_MONTHLY',
                      title: 'Pro Bulanan (PRO_MONTHLY)',
                      desc: 'Aktif 30 hari · Buka seluruh template ATS Pro · +30 Kredit AI',
                    },
                    {
                      code: 'CAREER_PASS',
                      title: 'Career Pass Tahunan (CAREER_PASS)',
                      desc: 'Aktif 365 hari · Akses penuh sepanjang tahun · +480 Kredit AI',
                    },
                    {
                      code: 'FREE',
                      title: 'Gratis / Non-Pro (FREE)',
                      desc: 'Cabut langganan aktif dan kembalikan akun ke tier Gratis',
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.code}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      selectedPlanCode === opt.code
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-white border-app-border hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="targetPlanCode"
                      value={opt.code}
                      checked={selectedPlanCode === opt.code}
                      onChange={() => setSelectedPlanCode(opt.code)}
                      className="mt-0.5 accent-amber-600"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-slate-900 block">{opt.title}</span>
                      <span className="text-[11px] text-slate-500">{opt.desc}</span>
                    </div>
                  </label>
                ))}
              </div>

              {selectedPlanCode !== 'FREE' && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-teal-softest border border-teal-primary/20 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grantPlanCredits}
                    onChange={(e) => setGrantPlanCredits(e.target.checked)}
                    className="accent-teal-primary rounded"
                  />
                  <span className="font-semibold text-slate-800">
                    Tambahkan kuota kredit paket (+
                    {selectedPlanCode === 'CAREER_PASS' ? '480' : '30'} kredit AI) secara otomatis
                  </span>
                </label>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Audit SOC2 (Opsional)
                </label>
                <input
                  type="text"
                  value={planReason}
                  onChange={(e) => setPlanReason(e.target.value)}
                  placeholder="Contoh: Aktivasi paket Pro secara manual oleh Admin"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-app-border focus:outline-none focus:border-slate-800"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedUserForPlan(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPlan}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                >
                  {isSubmittingPlan ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <span>
                      {selectedPlanCode === 'FREE'
                        ? 'Turunkan ke Gratis'
                        : 'Aktifkan Akun Pro'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
