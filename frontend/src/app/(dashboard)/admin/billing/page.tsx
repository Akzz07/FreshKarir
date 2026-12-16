'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Coins,
  CreditCard,
  Loader2,
  Receipt,
  RefreshCw,
  Shield,
  Users,
  Wallet,
  Webhook,
  WifiOff,
} from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/store/use-auth-store';

interface BillingSummaryKpis {
  paidRevenueIdr: number;
  paidInvoicesCount: number;
  pendingInvoicesCount: number;
  failedOrExpiredInvoicesCount: number;
  activeSubscriptionsCount: number;
  activeHoldsCount: number;
  totalCreditsHeld: number;
  failedWebhooksCount: number;
}

interface BillingInvoiceItem {
  id: string;
  invoiceNumber: string;
  userName: string;
  userEmail: string;
  planName: string;
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'EXPIRED' | string;
  paymentMethod: string;
  paidAt?: string | null;
  expiresAt: string;
  createdAt: string;
}

interface BillingSummaryResponse {
  kpis: BillingSummaryKpis;
  recentInvoices: BillingInvoiceItem[];
}

function formatCurrencyIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '-';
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

function getInvoiceBadgeStyle(status: string): string {
  switch (status.toUpperCase()) {
    case 'PAID':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'PENDING':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'FAILED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'EXPIRED':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export default function AdminBillingPage() {
  const { user: currentUser } = useAuthStore();
  const [summary, setSummary] = useState<BillingSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOfflineError, setIsOfflineError] = useState<string | null>(null);

  const loadBillingSummary = useCallback(async () => {
    setIsLoading(true);
    setIsOfflineError(null);
    try {
      const res = await apiClient.get<unknown, BillingSummaryResponse>('/admin/billing-summary');
      const data = (res as { kpis?: BillingSummaryKpis })?.kpis
        ? (res as BillingSummaryResponse)
        : ((res as { data?: BillingSummaryResponse })?.data ?? null);

      if (data?.kpis) {
        setSummary(data);
      } else {
        setIsOfflineError('Respons ringkasan billing dari server tidak lengkap.');
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Backend Admin Billing tidak terjangkau atau gagal merespons.';
      setIsOfflineError(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBillingSummary();
  }, [loadBillingSummary]);

  const kpis = summary?.kpis;
  const recentInvoices = summary?.recentInvoices ?? [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header Back Office Billing */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl p-6 text-white shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Konsol Admin</span>
            </Link>
            <span className="text-slate-600">/</span>
            <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-purple-300">
              <Wallet className="w-3.5 h-3.5" />
              <span>Platform Billing &amp; Credit Reserve Monitor</span>
            </span>
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">
            Ringkasan Billing, Langganan &amp; Hold Kredit Platform
          </h1>
          <p className="text-xs text-slate-300">
            Pemantauan pendapatan invoice tervalidasi, langganan aktif, hold 2-phase kredit AI, serta
            status webhook pembayaran ({currentUser?.role || 'ADMIN'}).
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => loadBillingSummary()}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Data</span>
          </button>

          <Link
            href="/audit?category=BILLING"
            className="px-3.5 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-xs font-bold text-white flex items-center gap-1.5 transition-colors shadow-xs"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Log Audit Billing</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Warning Banner jika Backend Tidak Terjangkau / Error */}
      {isOfflineError && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 flex items-start gap-3 text-xs shadow-xs">
          <WifiOff className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <strong className="font-bold block">
              Tidak Dapat Memuat Data Billing Real dari Backend
            </strong>
            <span className="text-amber-800 block">
              Detail error: {isOfflineError}. Data yang tampil tidak merepresentasikan transaksi
              produksi sebelum koneksi ke `/api/v1/admin/billing-summary` pulih.
            </span>
          </div>
        </div>
      )}

      {/* Quick Cross-Navigation Pills */}
      <div className="flex items-center gap-2.5 flex-wrap">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-app-border hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs transition-colors"
        >
          <Users className="w-3.5 h-3.5 text-purple-600" />
          <span>Kelola Pengguna &amp; Kredit Manual di Konsol Admin</span>
        </Link>
        <Link
          href="/audit?category=BILLING"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-app-border hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-xs transition-colors"
        >
          <Receipt className="w-3.5 h-3.5 text-teal-primary" />
          <span>Telusuri Jejak Webhook &amp; Invoice (SOC2)</span>
        </Link>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Total Revenue */}
        <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-emerald-600" />
            <span>Total Revenue (PAID)</span>
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono">
            {isLoading && !kpis ? '...' : formatCurrencyIdr(kpis?.paidRevenueIdr ?? 0)}
          </div>
          <span className="text-[11px] text-emerald-700 font-semibold block">
            {kpis?.paidInvoicesCount ?? 0} invoice lunas terverifikasi
          </span>
        </div>

        {/* KPI 2: Status Invoice */}
        <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-amber-600" />
            <span>Status Invoice (P / W / F)</span>
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono">
            {kpis?.paidInvoicesCount ?? 0}{' '}
            <span className="text-slate-300 font-normal">/</span>{' '}
            <span className="text-amber-600">{kpis?.pendingInvoicesCount ?? 0}</span>{' '}
            <span className="text-slate-300 font-normal">/</span>{' '}
            <span className="text-rose-600">{kpis?.failedOrExpiredInvoicesCount ?? 0}</span>
          </div>
          <span className="text-[11px] text-slate-500 block">
            PAID · PENDING · FAILED / EXPIRED
          </span>
        </div>

        {/* KPI 3: Langganan Aktif & Kredit Ditahan */}
        <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-teal-primary" />
            <span>Langganan Aktif &amp; Hold</span>
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono">
            {kpis?.activeSubscriptionsCount ?? 0}{' '}
            <span className="text-sm font-semibold text-slate-500">Aktif</span>
          </div>
          <span className="text-[11px] text-slate-600 font-medium block">
            {kpis?.totalCreditsHeld ?? 0} kredit ditahan ({kpis?.activeHoldsCount ?? 0} hold ACTIVE)
          </span>
        </div>

        {/* KPI 4: Webhook Error */}
        <div className="bg-white p-5 rounded-2xl border border-app-border shadow-card space-y-2">
          <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
            <Webhook className="w-3.5 h-3.5 text-purple-600" />
            <span>Webhook Error</span>
          </span>
          <div
            className={`text-2xl sm:text-3xl font-extrabold font-mono ${
              (kpis?.failedWebhooksCount ?? 0) === 0 ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {kpis?.failedWebhooksCount ?? 0}
          </div>
          <span className="text-[11px] flex items-center gap-1 font-semibold">
            {(kpis?.failedWebhooksCount ?? 0) === 0 ? (
              <span className="text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Idempotent Gateway Sehat
              </span>
            ) : (
              <span className="text-rose-700 inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Cek Event Gagal di Database
              </span>
            )}
          </span>
        </div>
      </div>

      {/* Tabel Invoice Platform Terbaru */}
      <section className="bg-white rounded-2xl border border-app-border shadow-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Invoice Pembayaran Platform Terbaru (Maks. 20 Rekaman)
            </h2>
            <p className="text-xs text-slate-500">
              Histori invoice checkout langganan seluruh pengguna dari `payment_invoices`
            </p>
          </div>

          <span className="text-[11px] font-mono text-slate-400">
            Menampilkan {recentInvoices.length} transaksi terbaru
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                <th className="pb-3 px-2">No. Invoice</th>
                <th className="pb-3 px-2">Pengguna</th>
                <th className="pb-3 px-2">Paket</th>
                <th className="pb-3 px-2">Channel</th>
                <th className="pb-3 px-2">Nominal</th>
                <th className="pb-3 px-2">Status</th>
                <th className="pb-3 px-2 text-right">Waktu Bayar / Dibuat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memuat data billing platform...</span>
                    </span>
                  </td>
                </tr>
              ) : recentInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Belum ada transaksi invoice pembayaran platform.
                  </td>
                </tr>
              ) : (
                recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{inv.userName}</div>
                      <div className="text-[10.5px] text-slate-400">{inv.userEmail}</div>
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap font-semibold text-slate-800">
                      {inv.planName}
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap font-mono text-[11px] text-slate-600">
                      {inv.paymentMethod || '-'}
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap font-mono font-bold text-slate-900">
                      {formatCurrencyIdr(inv.amount)}
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${getInvoiceBadgeStyle(
                          inv.status,
                        )}`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 px-2 whitespace-nowrap text-right font-mono text-[11px] text-slate-500">
                      {inv.paidAt ? (
                        <span className="text-emerald-700 font-semibold">
                          Bayar: {formatDateTime(inv.paidAt)}
                        </span>
                      ) : (
                        <span>Buat: {formatDateTime(inv.createdAt)}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
