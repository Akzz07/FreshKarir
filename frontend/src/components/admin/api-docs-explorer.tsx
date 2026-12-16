'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Copy,
  Download,
  Info,
  KeyRound,
  Search,
  Server,
  ShieldCheck,
} from 'lucide-react';
import {
  AI_CREDIT_COST_TABLE,
  API_ENDPOINTS,
  API_GLOBAL_ENVELOPES,
  API_MODULES,
} from '@/data/admin-api-catalog';
import { ApiAuthScope, ApiHttpMethod, ApiModuleId } from '@/types/api-docs';
import { useAuthStore } from '@/store/use-auth-store';
import { ApiEndpointCard } from './api-endpoint-card';

const DEFAULT_API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api/v1';

export function ApiDocsExplorer() {
  const searchParams = useSearchParams();
  const { accessToken, user } = useAuthStore();

  const initialModuleParam = searchParams.get('module') as ApiModuleId | null;
  const isValidInitialModule =
    initialModuleParam !== null && API_MODULES.some((m) => m.id === initialModuleParam);

  const [selectedModule, setSelectedModule] = useState<'ALL' | ApiModuleId>(
    isValidInitialModule ? initialModuleParam : 'ALL',
  );
  const [selectedMethod, setSelectedMethod] = useState<'ALL' | ApiHttpMethod>('ALL');
  const [selectedAuth, setSelectedAuth] = useState<'ALL' | ApiAuthScope>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [baseUrl, setBaseUrl] = useState(DEFAULT_API_BASE);
  const [expandSignal, setExpandSignal] = useState<
    { expanded: boolean; version: number } | undefined
  >(undefined);
  const [showGlobalContracts, setShowGlobalContracts] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    const paramModule = searchParams.get('module') as ApiModuleId | null;
    if (paramModule && API_MODULES.some((m) => m.id === paramModule)) {
      setSelectedModule(paramModule);
    }
  }, [searchParams]);

  const moduleCounts = useMemo(() => {
    const map = new Map<ApiModuleId, number>();
    for (const ep of API_ENDPOINTS) {
      map.set(ep.module, (map.get(ep.module) ?? 0) + 1);
    }
    return map;
  }, []);

  const filteredEndpoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return API_ENDPOINTS.filter((ep) => {
      if (selectedModule !== 'ALL' && ep.module !== selectedModule) return false;
      if (selectedMethod !== 'ALL' && ep.method !== selectedMethod) return false;
      if (selectedAuth !== 'ALL' && ep.auth !== selectedAuth) return false;
      if (!q) return true;

      const inFields = (ep.fields ?? []).some(
        (f) =>
          f.name.toLowerCase().includes(q) || f.description.toLowerCase().includes(q),
      );
      return (
        ep.path.toLowerCase().includes(q) ||
        ep.summary.toLowerCase().includes(q) ||
        ep.description.toLowerCase().includes(q) ||
        ep.module.toLowerCase().includes(q) ||
        inFields
      );
    });
  }, [selectedModule, selectedMethod, selectedAuth, searchQuery]);

  const activeModuleMeta = useMemo(
    () =>
      selectedModule === 'ALL'
        ? null
        : API_MODULES.find((m) => m.id === selectedModule) ?? null,
    [selectedModule],
  );

  const authSummary = useMemo(() => {
    return {
      total: API_ENDPOINTS.length,
      admin: API_ENDPOINTS.filter((e) => e.auth === 'ADMIN').length,
      jwt: API_ENDPOINTS.filter((e) => e.auth === 'JWT').length,
      publicOrWebhook: API_ENDPOINTS.filter(
        (e) => e.auth === 'PUBLIC' || e.auth === 'HMAC_WEBHOOK',
      ).length,
    };
  }, []);

  const handleCopyToken = async () => {
    if (!accessToken) return;
    try {
      await navigator.clipboard.writeText(accessToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      // Abaikan bila clipboard ditolak
    }
  };

  const handleDownloadCatalogJson = () => {
    const payload = {
      service: 'FreshCareer Enterprise Backend API',
      version: '1.0.0',
      baseUrl,
      exportedAt: new Date().toISOString(),
      modules: API_MODULES,
      aiCreditCosts: AI_CREDIT_COST_TABLE,
      endpoints: filteredEndpoints,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `freshcareer_api_docs_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header API Docs */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl p-6 text-white shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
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
              <BookOpen className="w-3.5 h-3.5" />
              <span>REST API Reference · v1</span>
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            Dokumentasi API Platform FreshCareer
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Referensi lengkap {authSummary.total} endpoint di {API_MODULES.length} modul backend
            NestJS (Auth, Career Profile, Resumes, CV Analysis, Jobs Radar, Billing, AI Gateway &amp;
            Admin Back Office).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {accessToken && (
            <button
              type="button"
              onClick={handleCopyToken}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors"
              title="Salin JWT Access Token sesi admin untuk pengujian API"
            >
              {copiedToken ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>JWT Disalin</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                  <span>Salin JWT Sesi ({user?.role || 'ADMIN'})</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadCatalogJson}
            className="px-3.5 py-2 rounded-xl bg-teal-primary hover:bg-teal-dark text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Spec JSON</span>
          </button>
        </div>
      </div>

      {/* 4 Summary Cards + Base URL Config */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#E3EAE8] shadow-card space-y-1">
          <span className="text-xs font-semibold text-slate-500">Total Endpoint</span>
          <div className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
            {authSummary.total}
          </div>
          <span className="text-[11px] text-slate-500 block">
            Tersebar di {API_MODULES.length} controller NestJS
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#E3EAE8] shadow-card space-y-1">
          <span className="text-xs font-semibold text-slate-500">Endpoint User (JWT)</span>
          <div className="text-2xl font-extrabold font-mono text-teal-primary tabular-nums">
            {authSummary.jwt}
          </div>
          <span className="text-[11px] text-slate-500 block">
            Dilindungi JwtAuthGuard + ownership check
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#E3EAE8] shadow-card space-y-1">
          <span className="text-xs font-semibold text-slate-500">Endpoint Admin RBAC</span>
          <div className="text-2xl font-extrabold font-mono text-purple-700 tabular-nums">
            {authSummary.admin}
          </div>
          <span className="text-[11px] text-slate-500 block">
            Wajib RolesGuard (ADMIN / SUPER_ADMIN)
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-[#E3EAE8] shadow-card space-y-1">
          <span className="text-xs font-semibold text-slate-500">Public &amp; Webhook HMAC</span>
          <div className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
            {authSummary.publicOrWebhook}
          </div>
          <span className="text-[11px] text-slate-500 block">
            Auth login/register, health probe, webhook HMAC
          </span>
        </div>
      </div>

      {/* Base URL & Global Envelope Accordion */}
      <div className="bg-white rounded-2xl border border-[#E3EAE8] shadow-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 shrink-0">
              <Server className="w-4 h-4 text-teal-primary" />
              <span>Base URL API:</span>
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs font-mono rounded-xl border border-[#DCE4E2] focus:outline-none focus:border-teal-primary text-slate-900"
              aria-label="Base URL API"
            />
            {baseUrl !== DEFAULT_API_BASE && (
              <button
                type="button"
                onClick={() => setBaseUrl(DEFAULT_API_BASE)}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0"
              >
                Reset
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowGlobalContracts((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-[#DCE4E2] text-xs font-bold text-slate-800 shrink-0 self-start lg:self-auto"
          >
            {showGlobalContracts ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
            )}
            <Info className="w-3.5 h-3.5 text-teal-primary" />
            <span>Kontrak Envelope Global &amp; Tarif Kredit AI</span>
          </button>
        </div>

        {accessToken?.startsWith('mock-') && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Sesi login saat ini memakai token pratinjau lokal (`mock-*`). Untuk mencoba Live GET
            Tester ke backend nyata, login dengan akun admin terautentikasi di server.
          </div>
        )}

        {showGlobalContracts && (
          <div className="pt-3 border-t border-slate-100 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 overflow-hidden">
                <div className="px-3.5 py-2 border-b border-emerald-200 bg-emerald-50 text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Response Envelope Sukses (`TransformInterceptor`, kecuali 204)</span>
                </div>
                <pre className="p-3 text-[11px] font-mono text-slate-800 overflow-x-auto">
                  {API_GLOBAL_ENVELOPES.successEnvelope}
                </pre>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/40 overflow-hidden">
                <div className="px-3.5 py-2 border-b border-rose-200 bg-rose-50 text-[11px] font-bold text-rose-900">
                  Error Envelope Standar (`HttpExceptionFilter`)
                </div>
                <pre className="p-3 text-[11px] font-mono text-slate-800 overflow-x-auto">
                  {API_GLOBAL_ENVELOPES.errorEnvelope}
                </pre>
              </div>
            </div>

            <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-amber-600" />
                <span>Tarif Kredit 2-Phase Hold per AI Task Type (`AiRouterService`)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10.5px] uppercase text-slate-500">
                      <th className="py-2 px-3">Task Type</th>
                      <th className="py-2 px-3">Biaya Kredit</th>
                      <th className="py-2 px-3">Default Model Route</th>
                      <th className="py-2 px-3">Endpoint Pengguna</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {AI_CREDIT_COST_TABLE.map((row) => (
                      <tr key={row.taskType}>
                        <td className="py-2 px-3 font-mono font-bold text-slate-900">
                          {row.taskType}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-amber-700">
                          {row.credits} Kredit
                        </td>
                        <td className="py-2 px-3 text-slate-600">{row.defaultRoute}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-700">
                          {row.endpoints}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-[#E3EAE8] shadow-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari path endpoint, DTO field, atau deskripsi..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-[#DCE4E2] focus:outline-none focus:border-teal-primary text-slate-900"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Filter HTTP Method */}
            <div className="inline-flex items-center rounded-xl border border-[#DCE4E2] p-0.5 bg-slate-50">
              {(['ALL', 'GET', 'POST', 'PATCH', 'DELETE'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMethod(m)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono transition-colors ${
                    selectedMethod === m
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Filter Auth Scope */}
            <div className="inline-flex items-center rounded-xl border border-[#DCE4E2] p-0.5 bg-slate-50">
              {(
                [
                  { id: 'ALL', label: 'Semua Auth' },
                  { id: 'ADMIN', label: 'Admin' },
                  { id: 'JWT', label: 'JWT' },
                  { id: 'PUBLIC', label: 'Public' },
                  { id: 'HMAC_WEBHOOK', label: 'HMAC' },
                ] as const
              ).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAuth(a.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    selectedAuth === a.id
                      ? 'bg-purple-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                setExpandSignal((prev) => ({
                  expanded: !(prev?.expanded ?? false),
                  version: (prev?.version ?? 0) + 1,
                }))
              }
              className="px-3 py-1.5 rounded-xl border border-[#DCE4E2] bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700"
            >
              {expandSignal?.expanded ? 'Tutup Semua' : 'Buka Semua'}
            </button>
          </div>
        </div>

        {/* Module Pills */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSelectedModule('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              selectedModule === 'ALL'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            Semua Modul ({API_ENDPOINTS.length})
          </button>

          {API_MODULES.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedModule(mod.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                selectedModule === mod.id
                  ? 'bg-teal-primary text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {mod.label} ({moduleCounts.get(mod.id) ?? 0})
            </button>
          ))}
        </div>
      </div>

      {/* Selected Module Banner */}
      {activeModuleMeta && (
        <div className="px-4 py-3 rounded-xl bg-teal-softest border border-teal-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold text-slate-900">{activeModuleMeta.label}</span>{' '}
            <code className="font-mono text-teal-dark bg-white px-1.5 py-0.5 rounded border border-teal-primary/20">
              {activeModuleMeta.basePath}
            </code>
            <p className="text-slate-600 mt-0.5">{activeModuleMeta.description}</p>
          </div>
          <span className="font-mono text-[11px] text-slate-500 shrink-0">
            {filteredEndpoints.length} endpoint ditampilkan
          </span>
        </div>
      )}

      {/* Endpoints List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1 text-xs text-slate-500">
          <span>
            Menampilkan <strong className="text-slate-900">{filteredEndpoints.length}</strong> dari{' '}
            {API_ENDPOINTS.length} endpoint
          </span>
          {(selectedModule !== 'ALL' ||
            selectedMethod !== 'ALL' ||
            selectedAuth !== 'ALL' ||
            searchQuery.trim() !== '') && (
            <button
              type="button"
              onClick={() => {
                setSelectedModule('ALL');
                setSelectedMethod('ALL');
                setSelectedAuth('ALL');
                setSearchQuery('');
              }}
              className="text-teal-primary hover:underline font-semibold"
            >
              Reset semua filter
            </button>
          )}
        </div>

        {filteredEndpoints.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E3EAE8] p-10 text-center text-xs text-slate-500 space-y-2">
            <p className="font-semibold text-slate-700">
              Tidak ada endpoint yang cocok dengan filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedModule('ALL');
                setSelectedMethod('ALL');
                setSelectedAuth('ALL');
                setSearchQuery('');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-semibold"
            >
              Tampilkan Semua Endpoint
            </button>
          </div>
        ) : (
          filteredEndpoints.map((endpoint) => (
            <ApiEndpointCard
              key={endpoint.id}
              endpoint={endpoint}
              baseUrl={baseUrl}
              accessToken={accessToken}
              expandSignal={expandSignal}
            />
          ))
        )}
      </div>
    </div>
  );
}
