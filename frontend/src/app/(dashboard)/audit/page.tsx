'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  Download,
  Lock,
  AlertOctagon,
  CheckCircle2,
  RefreshCw,
  Loader2,
  Eye,
  X,
  WifiOff,
  ArrowLeft,
  AlertTriangle,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';

type AuditCategory = 'ALL' | 'ADMIN' | 'AUTH' | 'CREDIT' | 'BILLING';

const VALID_CATEGORIES: readonly AuditCategory[] = ['ALL', 'ADMIN', 'AUTH', 'CREDIT', 'BILLING'];

interface AuditLogRecord {
  id: string;
  createdAt: string;
  actorName: string;
  actorEmail?: string | null;
  actorRole: string;
  action: string;
  targetEntity: string;
  targetId?: string | null;
  ipAddress: string;
  userAgent: string;
  oldState: unknown;
  newState: unknown;
}

interface AuditLogsResponse {
  kpis: {
    ledgerDiscrepancy: number;
    totalAccountsChecked: number;
    adminAdjustmentsLast30Days: number;
    tokenReuseBlockedCount: number;
    totalLogs: number;
  };
  items: AuditLogRecord[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

interface LedgerReconciliationResult {
  totalAccountsChecked: number;
  discrepancyCount: number;
  reconciledAt: string;
  anomalies: Array<{
    accountId: string;
    userId: string;
    accountBalance: number;
    reservedBalance: number;
    expectedBalanceFromLatestLedger: number | null;
    issue: string;
  }>;
}

const AUDIT_LOGS_SAMPLE: AuditLogRecord[] = [
  {
    id: 'aud-sample-1',
    createdAt: '2026-11-21T09:02:00.000Z',
    actorName: 'Super Administrator FreshCareer',
    actorEmail: 'admin@freshcareer.id',
    actorRole: 'SUPER_ADMIN',
    action: 'ADMIN.CREDIT_ADJUSTMENT',
    targetEntity: 'credit_accounts',
    targetId: 'acc-aulia-01',
    ipAddress: '127.0.0.1',
    userAgent: 'FreshCareer Admin Console',
    oldState: { balanceAfterBeforeAdjust: 38 },
    newState: { amount: 10, balanceAfter: 48, reason: 'Kompensasi uji sistem' },
  },
  {
    id: 'aud-sample-2',
    createdAt: '2026-11-21T08:15:00.000Z',
    actorName: 'Aulia Rahma',
    actorEmail: 'aulia.rahma@mail.com',
    actorRole: 'CANDIDATE',
    action: 'BILLING.SUBSCRIPTION_ACTIVATED',
    targetEntity: 'PaymentInvoice',
    targetId: 'inv-aulia-01',
    ipAddress: '127.0.0.1',
    userAgent: 'Webhook',
    oldState: { invoiceStatus: 'PENDING' },
    newState: { invoiceStatus: 'PAID', amount: 49000 },
  },
  {
    id: 'aud-sample-3',
    createdAt: '2026-11-20T22:10:00.000Z',
    actorName: 'SYSTEM',
    actorEmail: null,
    actorRole: 'SYSTEM',
    action: 'AUTH.TOKEN_REUSE_REVOKED',
    targetEntity: 'auth_refresh_tokens',
    targetId: 'fam-01',
    ipAddress: '-',
    userAgent: 'Security Guard',
    oldState: { familyActive: true },
    newState: { familyRevoked: true },
  },
];

/**
 * Sanitasi sel CSV untuk mencegah CSV Formula Injection (=, +, -, @) dan escape tanda kutip ganda.
 */
function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = typeof value === 'string' ? value : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

function getActionBadgeStyle(action: string): string {
  const upper = action.toUpperCase();
  if (upper.includes('REUSE') || upper.includes('REVOKED') || upper.includes('SUSPEND')) {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (upper.startsWith('ADMIN') || upper.includes('ADJUST')) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (upper.startsWith('CREDIT')) {
    return 'bg-teal-soft text-teal-dark border-teal-primary/20';
  }
  if (upper.startsWith('BILLING')) {
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  if (upper.startsWith('AUTH')) {
    return 'bg-purple-50 text-purple-700 border-purple-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function summarizeDiff(oldState: unknown, newState: unknown): string {
  if (!oldState && !newState) return '-';
  try {
    if (newState && typeof newState === 'object') {
      const n = newState as Record<string, unknown>;
      if (n.amount !== undefined && n.balanceAfter !== undefined) {
        return `nominal ${Number(n.amount) > 0 ? `+${n.amount}` : n.amount} → saldo ${n.balanceAfter}`;
      }
      if (n.balance !== undefined && oldState && typeof oldState === 'object') {
        const o = oldState as Record<string, unknown>;
        return `saldo ${o.balance ?? '?'} → ${n.balance}`;
      }
      if (n.status !== undefined && oldState && typeof oldState === 'object') {
        const o = oldState as Record<string, unknown>;
        return `status ${o.status ?? '?'} → ${n.status}`;
      }
      const compact = JSON.stringify(n);
      return compact.length > 48 ? `${compact.slice(0, 48)}…` : compact;
    }
    return String(newState ?? '-');
  } catch {
    return 'Lihat detail JSON';
  }
}

function formatAuditTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function AuditConsoleContent() {
  const searchParams = useSearchParams();
  const initialCategoryParam = searchParams.get('category')?.toUpperCase() as
    | AuditCategory
    | undefined;
  const initialCategory: AuditCategory =
    initialCategoryParam && VALID_CATEGORIES.includes(initialCategoryParam)
      ? initialCategoryParam
      : 'ALL';

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState<AuditCategory>(initialCategory);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 1,
  });

  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [kpis, setKpis] = useState({
    ledgerDiscrepancy: 0,
    totalAccountsChecked: 0,
    adminAdjustmentsLast30Days: 0,
    tokenReuseBlockedCount: 0,
    totalLogs: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [isOfflinePreview, setIsOfflinePreview] = useState(false);

  // Only include reconciliation on initial load or after explicit manual verification
  const shouldIncludeReconciliationRef = useRef(true);

  // Ledger reconciliation trigger state
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconciliationResult, setReconciliationResult] =
    useState<LedgerReconciliationResult | null>(null);

  // Diff Inspector modal state
  const [selectedLogForDiff, setSelectedLogForDiff] = useState<AuditLogRecord | null>(null);

  useEffect(() => {
    const paramCat = searchParams.get('category')?.toUpperCase() as AuditCategory | undefined;
    if (paramCat && VALID_CATEGORIES.includes(paramCat)) {
      setFilterCategory(paramCat);
      setPage(1);
    }
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const normalized = searchQuery.trim();
      setDebouncedSearch((prev) => {
        if (prev !== normalized) {
          setPage(1);
        }
        return normalized;
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadAuditLogs = useCallback(
    async (forceReconcile = false) => {
      setIsLoading(true);
      const includeReconciliation =
        forceReconcile || shouldIncludeReconciliationRef.current;
      shouldIncludeReconciliationRef.current = false;

      try {
        const params = new URLSearchParams({
          category: filterCategory,
          page: String(page),
          limit: '25',
          includeReconciliation: includeReconciliation ? 'true' : 'false',
        });
        if (debouncedSearch) {
          params.set('search', debouncedSearch);
        }

        const res = await apiClient.get<any, AuditLogsResponse>(
          `/admin/audit-logs?${params.toString()}`,
        );
        const data: AuditLogsResponse = (res as any)?.items ? res : (res as any)?.data;

        if (data && Array.isArray(data.items)) {
          setLogs(data.items);
          if (data.kpis) {
            setKpis(data.kpis);
          }
          if (data.pagination) {
            setPagination(data.pagination);
          }
          setIsOfflinePreview(false);
        }
      } catch {
        setIsOfflinePreview(true);
        const filteredFallback = AUDIT_LOGS_SAMPLE.filter((item) => {
          if (
            filterCategory === 'ADMIN' &&
            !item.action.startsWith('ADMIN') &&
            item.action !== 'CREDIT_ADMIN_ADJUSTMENT'
          ) {
            return false;
          }
          if (filterCategory === 'AUTH' && !item.action.startsWith('AUTH')) return false;
          if (
            filterCategory === 'CREDIT' &&
            !item.action.startsWith('CREDIT') &&
            item.action !== 'ADMIN.CREDIT_ADJUSTMENT'
          ) {
            return false;
          }
          if (filterCategory === 'BILLING' && !item.action.startsWith('BILLING')) return false;
          if (!debouncedSearch) return true;
          const q = debouncedSearch.toLowerCase();
          return (
            item.actorName.toLowerCase().includes(q) ||
            item.action.toLowerCase().includes(q) ||
            item.targetEntity.toLowerCase().includes(q)
          );
        });
        setLogs(filteredFallback);
        setPagination({
          total: filteredFallback.length,
          page: 1,
          limit: 25,
          totalPages: 1,
        });
        setKpis({
          ledgerDiscrepancy: 0,
          totalAccountsChecked: 3,
          adminAdjustmentsLast30Days: 1,
          tokenReuseBlockedCount: 1,
          totalLogs: filteredFallback.length,
        });
      } finally {
        setIsLoading(false);
      }
    },
    [filterCategory, debouncedSearch, page],
  );

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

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
      shouldIncludeReconciliationRef.current = true;
      await loadAuditLogs(true);
    } catch {
      // Tetap tangani aman
    } finally {
      setIsReconciling(false);
    }
  };

  const handleExportCsv = async () => {
    setIsExportingCsv(true);
    let exportRows = logs;

    try {
      const params = new URLSearchParams({
        category: filterCategory,
        page: '1',
        limit: '100',
        includeReconciliation: 'false',
      });
      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }
      const res = await apiClient.get<any, AuditLogsResponse>(
        `/admin/audit-logs?${params.toString()}`,
      );
      const data: AuditLogsResponse = (res as any)?.items ? res : (res as any)?.data;
      if (data && Array.isArray(data.items) && data.items.length > 0) {
        exportRows = data.items;
      }
    } catch {
      // Fallback ke data `logs` saat offline
    }

    const headers = [
      'Waktu',
      'Aktor',
      'Email Aktor',
      'Aktor Role',
      'Aksi',
      'Target Entity',
      'Target ID',
      'IP Address',
      'User Agent',
      'Old State',
      'New State',
    ];
    const rows = exportRows.map((item) => [
      sanitizeCsvCell(formatAuditTimestamp(item.createdAt)),
      sanitizeCsvCell(item.actorName),
      sanitizeCsvCell(item.actorEmail || '-'),
      sanitizeCsvCell(item.actorRole),
      sanitizeCsvCell(item.action),
      sanitizeCsvCell(item.targetEntity),
      sanitizeCsvCell(item.targetId || '-'),
      sanitizeCsvCell(item.ipAddress),
      sanitizeCsvCell(item.userAgent),
      sanitizeCsvCell(item.oldState),
      sanitizeCsvCell(item.newState),
    ]);

    const csvContent = [
      headers.map((h) => sanitizeCsvCell(h)).join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `freshcareer_soc2_audit_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setIsExportingCsv(false);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Konsol Admin</span>
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-xs text-rose-700 font-bold font-mono tracking-wide px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200">
              BACK OFFICE · SOC2 COMPLIANT
            </span>
            {isOfflinePreview && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300">
                <WifiOff className="w-3 h-3" />
                <span>Mode Pratinjau Offline (Data Sampel W09)</span>
              </span>
            )}
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mt-1">
            Audit Log &amp; Tata Kelola Keamanan
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleRunReconciliation}
            disabled={isReconciling || isOfflinePreview}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs sm:text-sm font-semibold transition-all shadow-xs disabled:opacity-50"
          >
            {isReconciling ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Memverifikasi...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Verifikasi Ledger Sekarang</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0 || isExportingCsv}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#DCE4E2] hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-all shadow-xs disabled:opacity-50"
          >
            {isExportingCsv ? (
              <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
            ) : (
              <Download className="w-4 h-4 text-slate-500" />
            )}
            <span>{isExportingCsv ? 'Menyiapkan CSV...' : 'Ekspor CSV'}</span>
          </button>
        </div>
      </div>

      {/* Live Reconciliation Notification */}
      {reconciliationResult && (
        <div
          className={`p-4 rounded-xl border text-xs flex flex-col gap-1.5 ${
            reconciliationResult.discrepancyCount === 0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="font-bold flex items-center gap-1.5">
              {reconciliationResult.discrepancyCount === 0 ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              )}
              <span>
                {reconciliationResult.discrepancyCount === 0
                  ? `Verifikasi Ledger Selesai: 0 selisih pada ${reconciliationResult.totalAccountsChecked} akun kredit.`
                  : `Peringatan Anomali: ${reconciliationResult.discrepancyCount} selisih terdeteksi pada ${reconciliationResult.totalAccountsChecked} akun!`}
              </span>
            </span>
            <span className="font-mono text-[11px]">
              {formatAuditTimestamp(reconciliationResult.reconciledAt)}
            </span>
          </div>

          {reconciliationResult.anomalies.length > 0 && (
            <ul className="list-disc pl-5 font-mono text-[11px]">
              {reconciliationResult.anomalies.map((a) => (
                <li key={a.accountId}>
                  Account {a.accountId}: {a.issue}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* 1. Ringkasan Metrik Keamanan & Kepatuhan SOC2 (4-Grid Metrics W09) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metrik 1: Selisih Ledger */}
        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Selisih ledger</span>
          <div className="my-2 flex items-baseline gap-2">
            <span
              className={`text-3xl font-extrabold font-mono ${
                kpis.ledgerDiscrepancy === 0 ? 'text-slate-900' : 'text-rose-600'
              }`}
            >
              {kpis.ledgerDiscrepancy}
            </span>
            {kpis.ledgerDiscrepancy === 0 ? (
              <span className="text-xs text-emerald-600 font-semibold inline-flex items-center gap-0.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Cocok 100%
              </span>
            ) : (
              <span className="text-xs text-rose-600 font-semibold inline-flex items-center gap-0.5">
                <AlertOctagon className="w-3.5 h-3.5" /> Alert Anomali
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            {kpis.totalAccountsChecked} akun diaudit terhadap agregat transaksi
          </span>
        </div>

        {/* Metrik 2: Penyesuaian Admin */}
        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Penyesuaian admin</span>
          <div className="my-2">
            <span className="text-3xl font-extrabold text-slate-900 font-mono">
              {kpis.adminAdjustmentsLast30Days}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            30 hari terakhir dengan otorisasi role admin
          </span>
        </div>

        {/* Metrik 3: Token Reuse Terblokir */}
        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Token reuse terblokir</span>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-rose-600 font-mono">
              {kpis.tokenReuseBlockedCount}
            </span>
            <span className="text-xs text-rose-600 font-medium inline-flex items-center gap-0.5">
              <AlertOctagon className="w-3 h-3" /> Fraud Guard
            </span>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            deteksi fraud token family - sesi dicabut
          </span>
        </div>

        {/* Metrik 4: Retensi Log */}
        <div className="p-4 rounded-xl bg-white border border-[#E3EAE8] shadow-card flex flex-col justify-between">
          <span className="text-xs text-slate-500 font-medium">Retensi log</span>
          <div className="my-2">
            <span className="text-3xl font-extrabold text-teal-primary font-mono">2 tahun</span>
          </div>
          <span className="text-[11px] text-slate-500 leading-tight">
            immutable append-only trail · {kpis.totalLogs} rekaman tercatat
          </span>
        </div>
      </div>

      {/* 2. Filter & Action Bar + Tabel Jejak Audit */}
      <section className="bg-white rounded-2xl border border-[#E3EAE8] p-5 md:p-6 shadow-card space-y-4">
        {/* Filter bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E3EAE8]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari aksi, aktor, atau ID entitas..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-[#DCE4E2] focus:border-teal-primary focus:ring-2 focus:ring-teal-primary/20 text-slate-900 placeholder:text-slate-400 outline-none transition-all"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { id: 'ALL', label: 'Semua aksi', activeClass: 'bg-slate-900 text-white' },
                { id: 'ADMIN', label: 'Admin', activeClass: 'bg-amber-600 text-white' },
                { id: 'AUTH', label: 'Auth security', activeClass: 'bg-rose-600 text-white' },
                { id: 'CREDIT', label: 'Credit ledger', activeClass: 'bg-teal-primary text-white' },
                { id: 'BILLING', label: 'Billing & Webhook', activeClass: 'bg-indigo-600 text-white' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setFilterCategory(cat.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterCategory === cat.id
                    ? `${cat.activeClass} shadow-xs`
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Tabel Jejak Audit */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3EAE8] text-slate-400 font-semibold uppercase tracking-wider text-[10.5px]">
                <th className="pb-3 pr-3 font-semibold">Waktu</th>
                <th className="pb-3 px-3 font-semibold">Aktor</th>
                <th className="pb-3 px-3 font-semibold">Aksi</th>
                <th className="pb-3 px-3 font-semibold">Target</th>
                <th className="pb-3 px-3 font-semibold">IP Address</th>
                <th className="pb-3 px-3 font-semibold">Ringkasan Perubahan</th>
                <th className="pb-3 pl-3 text-right font-semibold">Diff Inspector</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3EAE8] text-slate-700">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memuat jejak audit SOC2...</span>
                    </span>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Tidak ditemukan log audit yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                logs.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedLogForDiff(item)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 pr-3 font-medium text-slate-900 whitespace-nowrap">
                      {formatAuditTimestamp(item.createdAt)}
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{item.actorName}</span>
                        <span className="text-[10.5px] text-slate-400 font-mono">
                          · {item.actorRole}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold font-mono border ${getActionBadgeStyle(
                          item.action,
                        )}`}
                      >
                        {item.action}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {item.targetEntity}
                    </td>

                    <td className="py-3.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {item.ipAddress}
                    </td>

                    <td className="py-3.5 px-3 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {summarizeDiff(item.oldState, item.newState)}
                    </td>

                    <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLogForDiff(item);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] transition-colors"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Lihat Diff</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Audit Trail */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E3EAE8] text-xs text-slate-500">
          <span className="font-mono">
            Halaman {pagination.page} dari {pagination.totalPages} · Total {pagination.total} rekaman
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={isLoading || page <= 1}
              className="px-3 py-1.5 rounded-lg border border-[#DCE4E2] bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={isLoading || page >= pagination.totalPages}
              className="px-3 py-1.5 rounded-lg border border-[#DCE4E2] bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>

      {/* 4. Catatan Kepatuhan Regulasi (Bottom Callout Note) */}
      <div className="p-4 rounded-xl bg-[#F1FAF8] border border-[#BFE6DD] flex items-start gap-3 text-xs text-[#0B5F52]">
        <Lock className="w-4 h-4 text-teal-primary shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>Tata Kelola Regulasi &amp; Kepatuhan SOC2 (REQ-SAA-001):</strong> Setiap penyesuaian
          kredit manual wajib beralasan, diautentikasi dengan peran admin, dan tercatat bersama snapshot
          keadaan sebelum dan sesudah (immutable audit trail).
        </div>
      </div>

      {/* MODAL DIFF INSPECTOR (oldState vs newState) */}
      {selectedLogForDiff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-floating border border-[#E3EAE8] w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E3EAE8] bg-slate-50/70">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold font-mono border ${getActionBadgeStyle(
                      selectedLogForDiff.action,
                    )}`}
                  >
                    {selectedLogForDiff.action}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    {formatAuditTimestamp(selectedLogForDiff.createdAt)}
                  </span>
                </div>
                <h3 className="font-bold text-slate-900 text-sm mt-1">
                  Diff Inspector State Audit SOC2
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLogForDiff(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                <div>
                  <span className="text-[10.5px] text-slate-400 font-semibold uppercase block">
                    Aktor &amp; Role
                  </span>
                  <span className="font-bold text-slate-900 block">
                    {selectedLogForDiff.actorName} ({selectedLogForDiff.actorRole})
                  </span>
                  {selectedLogForDiff.actorEmail && (
                    <span className="text-[11px] text-slate-500 font-mono">
                      {selectedLogForDiff.actorEmail}
                    </span>
                  )}
                </div>

                <div>
                  <span className="text-[10.5px] text-slate-400 font-semibold uppercase block">
                    Entitas Target
                  </span>
                  <span className="font-mono font-bold text-slate-900 block">
                    {selectedLogForDiff.targetEntity}
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono break-all">
                    ID: {selectedLogForDiff.targetId || '-'}
                  </span>
                </div>

                <div>
                  <span className="text-[10.5px] text-slate-400 font-semibold uppercase block">
                    IP Address
                  </span>
                  <span className="font-mono text-slate-800">{selectedLogForDiff.ipAddress}</span>
                </div>

                <div>
                  <span className="text-[10.5px] text-slate-400 font-semibold uppercase block">
                    User-Agent
                  </span>
                  <span className="font-mono text-[11px] text-slate-700 break-all">
                    {selectedLogForDiff.userAgent}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200 space-y-2">
                  <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wide block">
                    Before (oldState)
                  </span>
                  <pre className="text-[11px] font-mono text-rose-950 whitespace-pre-wrap break-words bg-white/80 p-2.5 rounded-lg border border-rose-100">
                    {JSON.stringify(selectedLogForDiff.oldState ?? null, null, 2)}
                  </pre>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                  <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide block">
                    After (newState)
                  </span>
                  <pre className="text-[11px] font-mono text-emerald-950 whitespace-pre-wrap break-words bg-white/80 p-2.5 rounded-lg border border-emerald-100">
                    {JSON.stringify(selectedLogForDiff.newState ?? null, null, 2)}
                  </pre>
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#E3EAE8] bg-slate-50/50 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedLogForDiff(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AuditPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px] text-xs font-semibold text-slate-500">
          Memuat konsol Audit Log SOC2...
        </div>
      }
    >
      <AuditConsoleContent />
    </Suspense>
  );
}
