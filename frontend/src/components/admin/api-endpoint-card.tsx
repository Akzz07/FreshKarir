'use client';

import React, { useEffect, useMemo, useState } from 'react';
import axios, { AxiosError } from 'axios';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Coins,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Play,
  ShieldAlert,
  Terminal,
  Unlock,
} from 'lucide-react';
import { ApiAuthScope, ApiEndpointDoc, ApiHttpMethod } from '@/types/api-docs';

interface ApiEndpointCardProps {
  endpoint: ApiEndpointDoc;
  baseUrl: string;
  accessToken: string | null;
  expandSignal?: { expanded: boolean; version: number };
}

const METHOD_STYLES: Record<ApiHttpMethod, string> = {
  GET: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  POST: 'bg-sky-50 text-sky-700 border-sky-200',
  PATCH: 'bg-amber-50 text-amber-800 border-amber-200',
  DELETE: 'bg-rose-50 text-rose-700 border-rose-200',
};

const AUTH_LABELS: Record<
  ApiAuthScope,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  PUBLIC: {
    label: 'Public',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Unlock,
  },
  JWT: {
    label: 'Bearer JWT',
    badgeClass: 'bg-teal-soft text-teal-dark border-teal-primary/20',
    Icon: Lock,
  },
  ADMIN: {
    label: 'ADMIN / SUPER_ADMIN',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
    Icon: ShieldAlert,
  },
  HMAC_WEBHOOK: {
    label: 'HMAC SHA-256',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Icon: KeyRound,
  },
};

function buildCurlCommand(endpoint: ApiEndpointDoc, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const queryFields = (endpoint.fields ?? []).filter((f) => f.location === 'query');
  const querySuffix =
    queryFields.length > 0 && endpoint.method === 'GET'
      ? `?${queryFields
          .slice(0, 2)
          .map((q) => `${q.name}=`)
          .join('&')}`
      : '';

  const fullUrl = `${cleanBase}${endpoint.path}${querySuffix}`;
  const lines: string[] = [`curl -X ${endpoint.method} "${fullUrl}"`];

  if (endpoint.auth === 'JWT' || endpoint.auth === 'ADMIN') {
    lines.push('  -H "Authorization: Bearer $ACCESS_TOKEN"');
  } else if (endpoint.auth === 'HMAC_WEBHOOK') {
    lines.push('  -H "x-webhook-signature: <hmac_sha256_hex>"');
  }

  const hasMultipart = (endpoint.fields ?? []).some((f) => f.location === 'multipart');
  if (hasMultipart) {
    lines.push('  -F "file=@/path/to/cv.pdf"');
  } else if (endpoint.sampleRequest && typeof endpoint.sampleRequest === 'object') {
    lines.push('  -H "Content-Type: application/json"');
    lines.push(`  -d '${JSON.stringify(endpoint.sampleRequest, null, 2)}'`);
  }

  return lines.join(' \\\n');
}

export function ApiEndpointCard({
  endpoint,
  baseUrl,
  accessToken,
  expandSignal,
}: ApiEndpointCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (expandSignal) {
      setIsExpanded(expandSignal.expanded);
    }
  }, [expandSignal]);

  const [codeTab, setCodeTab] = useState<'curl' | 'request' | 'response'>('curl');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live GET Tester state
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [isTesting, setIsTesting] = useState(false);
  const [liveResult, setLiveResult] = useState<{
    status: number;
    latencyMs: number;
    ok: boolean;
    body: unknown;
  } | null>(null);

  const authInfo = AUTH_LABELS[endpoint.auth];
  const AuthIcon = authInfo.Icon;

  const pathAndQueryFields = useMemo(
    () => (endpoint.fields ?? []).filter((f) => f.location === 'path' || f.location === 'query'),
    [endpoint.fields],
  );

  const curlText = useMemo(() => buildCurlCommand(endpoint, baseUrl), [endpoint, baseUrl]);

  const activeSnippetText = useMemo(() => {
    if (codeTab === 'curl') return curlText;
    if (codeTab === 'request') {
      return endpoint.sampleRequest
        ? JSON.stringify(endpoint.sampleRequest, null, 2)
        : '// Endpoint ini tidak memerlukan JSON request body';
    }
    return endpoint.sampleResponse
      ? JSON.stringify(endpoint.sampleResponse, null, 2)
      : JSON.stringify(
          {
            success: true,
            statusCode: endpoint.statusCode,
            message:
              endpoint.statusCode === 204 ? 'No Content (body kosong)' : 'Operation successful',
            data: endpoint.statusCode === 204 ? null : {},
          },
          null,
          2,
        );
  }, [codeTab, curlText, endpoint]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Abaikan bila browser memblokir clipboard
    }
  };

  const handleTryGet = async () => {
    if (endpoint.method !== 'GET') return;

    let resolvedPath = endpoint.path;
    const querySearch = new URLSearchParams();

    for (const field of pathAndQueryFields) {
      const val = paramValues[field.name]?.trim();
      if (field.location === 'path') {
        resolvedPath = resolvedPath.replace(
          `:${field.name}`,
          encodeURIComponent(val || `:${field.name}`),
        );
      } else if (field.location === 'query' && val) {
        querySearch.set(field.name, val);
      }
    }

    const qs = querySearch.toString();
    const targetUrl = `${baseUrl.replace(/\/$/, '')}${resolvedPath}${qs ? `?${qs}` : ''}`;

    setIsTesting(true);
    const started = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (accessToken && endpoint.auth !== 'PUBLIC') {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }
      const res = await axios.get(targetUrl, { headers, timeout: 15000 });
      setLiveResult({
        status: res.status,
        latencyMs: Math.round(performance.now() - started),
        ok: true,
        body: res.data,
      });
    } catch (err) {
      const axErr = err as AxiosError;
      setLiveResult({
        status: axErr.response?.status ?? 0,
        latencyMs: Math.round(performance.now() - started),
        ok: false,
        body: axErr.response?.data ?? { error: axErr.message },
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <article className="bg-white rounded-2xl border border-[#E3EAE8] shadow-card overflow-hidden transition-colors hover:border-slate-300">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="w-full px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-left hover:bg-slate-50/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-primary"
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-wrap sm:flex-nowrap">
          {isExpanded ? (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" />
          )}

          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold font-mono border shrink-0 w-16 text-center ${
              METHOD_STYLES[endpoint.method]
            }`}
          >
            {endpoint.method}
          </span>

          <code className="text-xs sm:text-[13px] font-mono font-bold text-slate-900 break-all">
            {endpoint.path}
          </code>

          <span className="text-xs text-slate-500 truncate hidden xl:inline">
            — {endpoint.summary}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap pl-6 lg:pl-0 shrink-0">
          <span className="text-xs text-slate-600 font-medium xl:hidden">{endpoint.summary}</span>

          {endpoint.creditCost && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200 font-mono">
              <Coins className="w-3 h-3 text-amber-600" />
              <span>{endpoint.creditCost}</span>
            </span>
          )}

          {endpoint.rateLimit && (
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 font-mono">
              {endpoint.rateLimit}
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${authInfo.badgeClass}`}
          >
            <AuthIcon className="w-3 h-3" />
            <span>{authInfo.label}</span>
          </span>

          <span className="px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold bg-slate-50 text-slate-500 border border-slate-200 tabular-nums">
            {endpoint.statusCode}
          </span>
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-[#E3EAE8] bg-slate-50/40 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div className="space-y-1">
              <p className="text-xs font-bold text-slate-900">{endpoint.summary}</p>
              <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                {endpoint.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopy('path', `${baseUrl.replace(/\/$/, '')}${endpoint.path}`)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 shrink-0 self-start"
            >
              {copiedKey === 'path' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>URL Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Salin URL Lengkap</span>
                </>
              )}
            </button>
          </div>

          {endpoint.notes && endpoint.notes.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1">
              {endpoint.notes.map((note, idx) => (
                <p key={idx} className="leading-relaxed">
                  • {note}
                </p>
              ))}
            </div>
          )}

          {/* Tabel Parameter & DTO Fields */}
          {endpoint.fields && endpoint.fields.length > 0 && (
            <div className="bg-white rounded-xl border border-[#E3EAE8] overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-[#E3EAE8] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Parameter &amp; Skema DTO ({endpoint.fields.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-[10.5px] uppercase text-slate-400 font-semibold">
                      <th className="py-2 px-3">Field</th>
                      <th className="py-2 px-3">Lokasi</th>
                      <th className="py-2 px-3">Tipe</th>
                      <th className="py-2 px-3">Wajib</th>
                      <th className="py-2 px-3">Keterangan &amp; Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {endpoint.fields.map((field) => (
                      <tr key={`${field.location}-${field.name}`} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {field.name}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10.5px]">
                            {field.location}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] text-purple-700 whitespace-nowrap">
                          {field.type}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {field.required ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              Required
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Optional</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600">
                          <span>{field.description}</span>
                          {field.validation && (
                            <span className="block text-[10.5px] font-mono text-slate-400 mt-0.5">
                              Rule: {field.validation}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Safe GET Live Tester */}
          {endpoint.method === 'GET' && (
            <div className="bg-white rounded-xl border border-[#E3EAE8] p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Live GET Endpoint Tester
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Menjalankan request read-only langsung ke {baseUrl.replace(/\/$/, '')}
                    {endpoint.path}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleTryGet}
                  disabled={isTesting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-teal-primary hover:bg-teal-dark text-white text-xs font-bold transition-colors disabled:opacity-50 self-start sm:self-auto"
                >
                  {isTesting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Mengirim...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Uji Endpoint (GET)</span>
                    </>
                  )}
                </button>
              </div>

              {pathAndQueryFields.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {pathAndQueryFields.map((field) => (
                    <label key={`${field.location}-${field.name}`} className="block space-y-1">
                      <span className="text-[10.5px] font-mono font-semibold text-slate-600 block">
                        {field.location === 'path' ? `:${field.name}` : `?${field.name}`}{' '}
                        {field.required ? '*' : ''}
                      </span>
                      <input
                        type="text"
                        value={paramValues[field.name] ?? ''}
                        onChange={(e) =>
                          setParamValues((prev) => ({
                            ...prev,
                            [field.name]: e.target.value,
                          }))
                        }
                        placeholder={field.description}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[#DCE4E2] focus:outline-none focus:border-teal-primary"
                      />
                    </label>
                  ))}
                </div>
              )}

              {liveResult && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div
                    className={`px-3 py-1.5 text-[11px] font-mono font-bold flex items-center justify-between ${
                      liveResult.ok
                        ? 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-b border-rose-200'
                    }`}
                  >
                    <span>HTTP Status: {liveResult.status || 'Network Error'}</span>
                    <span className="tabular-nums">{liveResult.latencyMs} ms</span>
                  </div>
                  <pre className="p-3 bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-64">
                    {JSON.stringify(liveResult.body, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Code & Sample Viewer */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-teal-400 mr-1" />
                {(
                  [
                    { id: 'curl', label: 'cURL' },
                    { id: 'request', label: 'Sample Request' },
                    { id: 'response', label: 'Sample Response' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCodeTab(t.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      codeTab === t.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleCopy('snippet', activeSnippetText)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200"
              >
                {copiedKey === 'snippet' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-slate-400" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 text-[11.5px] font-mono text-slate-100 overflow-x-auto max-h-72 leading-relaxed">
              {activeSnippetText}
            </pre>
          </div>
        </div>
      )}
    </article>
  );
}
