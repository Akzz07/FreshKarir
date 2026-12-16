import * as dns from 'node:dns/promises';
import * as net from 'node:net';
import {
  DEFAULT_BROWSER_USER_AGENT,
  PostingLivenessResult,
  stripHtmlToText,
} from './radar-provider.utils';

export type DnsLookupFn = (hostname: string) => Promise<string[]>;

export interface VerifyLivenessOptions {
  readonly timeoutMs?: number;
  readonly skipCache?: boolean;
  readonly lookupFn?: DnsLookupFn;
}

const LIVENESS_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_LIVENESS_CACHE_ENTRIES = 500;
const MAX_REDIRECT_HOPS = 2;
const MAX_HTML_BYTES = 65536;

interface CachedLivenessEntry {
  readonly result: PostingLivenessResult;
  readonly expiresAt: number;
}

const livenessCache = new Map<string, CachedLivenessEntry>();

const EXPIRED_CLOSURE_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  {
    label: 'Lowongan telah ditutup di portal (Glints / Portal ID)',
    regex: /\blowongan\s+ini\s+(?:telah|sudah)\s+ditutup\b/i,
  },
  {
    label: 'Lowongan sudah berakhir atau tidak tersedia',
    regex:
      /\blowongan\s+(?:ini\s+)?(?:tidak\s+ditemukan|sudah\s+berakhir|telah\s+berakhir|sudah\s+ditutup|tidak\s+lagi\s+(?:tersedia|menerima\s+lamaran))\b/i,
  },
  {
    label: 'Posisi sudah terisi atau ditutup',
    regex: /\bposisi\s+ini\s+(?:sudah\s+terisi|telah\s+ditutup|tidak\s+lagi\s+tersedia)\b/i,
  },
  {
    label: 'Pendaftaran lowongan telah ditutup',
    regex: /\bpendaftaran\s+(?:lowongan\s+)?(?:telah|sudah)\s+ditutup\b/i,
  },
  {
    label: 'Lowongan sudah offline (Glassdoor / Google Jobs)',
    regex: /\brecently\s+been\s+taken\s+offline\b/i,
  },
  {
    label: 'Lowongan tidak lagi tersedia',
    regex: /\bjob\s+(?:is\s+)?no\s+longer\s+available\b/i,
  },
  {
    label: 'Lowongan sudah kedaluwarsa',
    regex: /\b(?:this\s+job(?:\s+posting)?|job\s+posting)\s+has\s+expired\b/i,
  },
  {
    label: 'Posisi sudah terisi',
    regex:
      /\b(?:job|position|role|posting|opening|vacancy)\b[\s\S]{0,40}?\bhas\s+been\s+filled\b(?!\s+out)/i,
  },
  {
    label: 'Lowongan sudah ditutup atau tidak menerima lamaran',
    regex:
      /\bthis\s+(?:job|role|position)(?:\s+listing)?\s+is\s+(?:now\s+)?(?:closed\b(?!-)|no\s+longer\s+(?:available|open|active|accepting\s+applications))\b/i,
  },
  {
    label: 'Lowongan tidak lagi menerima lamaran baru',
    regex:
      /\bno\s+longer\s+accepting\s+(?:new\s+)?applications?\b(?!\s+(?:via|through|by|using)\b)/i,
  },
  {
    label: 'Halaman lowongan tidak ditemukan',
    regex: /\bjob\s+(?:listing\s+)?not\s+found\b/i,
  },
];

const CHALLENGE_MARKERS: ReadonlyArray<RegExp> = [
  /<title>\s*just a moment/i,
  /cf-browser-verification/i,
  /challenge-platform/i,
  /enable javascript and cookies to continue/i,
];

export function clearLivenessCache(): void {
  livenessCache.clear();
}

export function isStalePostedAt(postedAt?: string, nowMs = Date.now()): boolean {
  if (!postedAt || typeof postedAt !== 'string') return false;
  const trimmed = postedAt.trim();
  if (!trimmed) return false;

  if (/\b(?:month|months|bulan|year|years|tahun)\s+(?:ago|yang lalu|lalu)\b/i.test(trimmed)) {
    return true;
  }
  if (
    /\bover\s+(?:a|one|1)\s+month\b/i.test(trimmed) ||
    /\b30\+\s*(?:days|hari)\b/i.test(trimmed)
  ) {
    return true;
  }

  const daysMatch = /\b(\d+)\s*(?:days?|hari)\s*(?:ago|yang lalu|lalu)\b/i.exec(trimmed);
  if (daysMatch && Number(daysMatch[1]) > 21) {
    return true;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = Date.parse(`${trimmed}T00:00:00Z`);
    if (!Number.isNaN(parsed) && nowMs - parsed > 30 * 24 * 60 * 60 * 1000) {
      return true;
    }
  }

  return false;
}

export function normalizeLivenessText(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  const withoutScripts = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  return stripHtmlToText(withoutScripts)
    .replace(/[‘’ʼ′´`]/g, "'")
    .replace(/[“”″]/g, '"')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectExpiredReasonFromText(rawHtmlOrText: string): string | null {
  const normalized = normalizeLivenessText(rawHtmlOrText);
  if (!normalized) return null;

  for (const pattern of EXPIRED_CLOSURE_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      return pattern.label;
    }
  }
  return null;
}

function stripIpv6Brackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const a = parts[0];
  const b = parts[1];
  if (a === undefined || b === undefined) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast/reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = stripIpv6Brackets(rawIp.trim().toLowerCase());
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local
    if (/^fe[89ab]/.test(ip)) return true; // Link-local fe80::/10

    const mappedDotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
    if (mappedDotted?.[1]) {
      return isPrivateIpv4(mappedDotted[1]);
    }

    const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
    if (mappedHex?.[1] && mappedHex[2]) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateIpv4(dotted);
    }
    return false;
  }
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = stripIpv6Brackets(hostname.trim().toLowerCase()).replace(/\.$/, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }
  if (net.isIP(lower) !== 0) {
    return isPrivateOrReservedIp(lower);
  }
  // Tolak single-label internal service names (mis. postgres, redis, backend)
  if (!lower.includes('.')) {
    return true;
  }
  return false;
}

const defaultDnsLookup: DnsLookupFn = async (hostname: string): Promise<string[]> => {
  const records = await dns.lookup(hostname, { all: true });
  return records.map((r) => r.address);
};

export async function assertSafePublicPostingUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL lowongan tidak valid');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Protokol URL tidak diizinkan: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL dengan kredensial tersemat tidak diizinkan');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error(`Port URL tidak diizinkan: ${parsed.port}`);
  }

  const host = stripIpv6Brackets(parsed.hostname.toLowerCase());
  if (isBlockedHostname(host)) {
    throw new Error(`Hostname internal/terlarang diblokir: ${host}`);
  }

  if (net.isIP(host) === 0) {
    const resolvedIps = await lookupFn(host);
    if (!Array.isArray(resolvedIps) || resolvedIps.length === 0) {
      throw new Error(`Resolusi DNS kosong untuk host ${host}`);
    }
    for (const ip of resolvedIps) {
      if (isPrivateOrReservedIp(ip)) {
        throw new Error(`Host mengarah ke IP privat/internal (${ip})`);
      }
    }
  }

  return parsed.toString();
}

async function readBoundedResponseText(response: Response): Promise<string> {
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: false });
    let bytesRead = 0;
    let output = '';
    try {
      while (bytesRead < MAX_HTML_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        const remaining = MAX_HTML_BYTES - bytesRead;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        output += decoder.decode(slice, { stream: true });
        bytesRead += slice.byteLength;
      }
      output += decoder.decode();
    } finally {
      reader.cancel().catch(() => undefined);
    }
    return output;
  }

  const fullText = await response.text();
  return fullText.slice(0, MAX_HTML_BYTES);
}

function pruneLivenessCache(now: number): void {
  for (const [k, entry] of livenessCache.entries()) {
    if (entry.expiresAt <= now) {
      livenessCache.delete(k);
    }
  }
}

export async function verifyPostingLiveness(
  rawUrl: string,
  options: VerifyLivenessOptions = {},
): Promise<PostingLivenessResult> {
  const checkedAt = new Date().toISOString();
  const timeoutMs = options.timeoutMs ?? 3500;
  const lookupFn = options.lookupFn ?? defaultDnsLookup;

  let currentUrl: string;
  try {
    currentUrl = await assertSafePublicPostingUrl(rawUrl, lookupFn);
  } catch (err) {
    return {
      status: 'UNVERIFIED',
      reason: (err as Error).message,
      checkedAt,
    };
  }

  const parsedInitial = new URL(currentUrl);
  if (parsedInitial.hostname.endsWith('google.com') && parsedInitial.pathname === '/search') {
    return {
      status: 'UNVERIFIED',
      reason: 'Tautan pencarian umum Google belum mengarah langsung ke portal lamaran',
      checkedAt,
    };
  }

  const now = Date.now();
  if (!options.skipCache) {
    pruneLivenessCache(now);
    const cached = livenessCache.get(currentUrl);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }
  }

  const saveAndReturn = (result: PostingLivenessResult): PostingLivenessResult => {
    if (!options.skipCache) {
      if (!livenessCache.has(currentUrl) && livenessCache.size >= MAX_LIVENESS_CACHE_ENTRIES) {
        const oldestKey = livenessCache.keys().next().value;
        if (oldestKey) livenessCache.delete(oldestKey);
      }
      livenessCache.set(currentUrl, {
        result,
        expiresAt: Date.now() + LIVENESS_CACHE_TTL_MS,
      });
    }
    return result;
  };

  let hopUrl = currentUrl;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(hopUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
          'User-Agent': DEFAULT_BROWSER_USER_AGENT,
        },
      });
    } catch {
      clearTimeout(timer);
      return saveAndReturn({
        status: 'UNVERIFIED',
        reason: 'Timeout atau gagal terhubung ke portal saat memeriksa status',
        checkedAt,
      });
    }

    try {
      if (response.status >= 300 && response.status < 400) {
        response.body?.cancel?.().catch(() => undefined);
        const locationHeader = response.headers.get('location');
        if (!locationHeader || hop >= MAX_REDIRECT_HOPS) {
          return saveAndReturn({
            status: 'UNVERIFIED',
            reason: 'Terlalu banyak pengalihan (redirect) saat memeriksa tautan portal',
            httpStatus: response.status,
            checkedAt,
          });
        }
        try {
          const resolvedRedirect = new URL(locationHeader, hopUrl).toString();
          hopUrl = await assertSafePublicPostingUrl(resolvedRedirect, lookupFn);
          continue;
        } catch (redirectErr) {
          return saveAndReturn({
            status: 'UNVERIFIED',
            reason: (redirectErr as Error).message,
            httpStatus: response.status,
            checkedAt,
          });
        }
      }

      if (response.status === 404 || response.status === 410) {
        response.body?.cancel?.().catch(() => undefined);
        return saveAndReturn({
          status: 'EXPIRED',
          reason: `Halaman lowongan tidak ditemukan atau sudah dihapus (HTTP ${response.status})`,
          httpStatus: response.status,
          checkedAt,
        });
      }

      if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 429 ||
        response.headers.get('cf-mitigated') === 'challenge'
      ) {
        response.body?.cancel?.().catch(() => undefined);
        return saveAndReturn({
          status: 'UNVERIFIED',
          reason: `Portal membatasi verifikasi server otomatis (HTTP ${response.status}) — cek langsung di tab browser`,
          httpStatus: response.status,
          checkedAt,
        });
      }

      if (!response.ok) {
        response.body?.cancel?.().catch(() => undefined);
        return saveAndReturn({
          status: 'UNVERIFIED',
          reason: `Portal merespons HTTP ${response.status}`,
          httpStatus: response.status,
          checkedAt,
        });
      }

      const body = await readBoundedResponseText(response);
      if (CHALLENGE_MARKERS.some((rx) => rx.test(body))) {
        return saveAndReturn({
          status: 'UNVERIFIED',
          reason: 'Portal menampilkan verifikasi browser (Cloudflare) — cek langsung di browser',
          httpStatus: response.status,
          checkedAt,
        });
      }

      const expiredReason = detectExpiredReasonFromText(body);
      if (expiredReason) {
        return saveAndReturn({
          status: 'EXPIRED',
          reason: expiredReason,
          httpStatus: response.status,
          checkedAt,
        });
      }

      return saveAndReturn({
        status: 'ACTIVE',
        reason: 'Lowongan aktif dan tidak ditemukan tanda penutupan',
        httpStatus: response.status,
        checkedAt,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  return saveAndReturn({
    status: 'UNVERIFIED',
    reason: 'Tidak dapat memverifikasi status lowongan',
    checkedAt,
  });
}

export async function verifyPostingLivenessBatch(
  urls: readonly string[],
  concurrency = 6,
  options: VerifyLivenessOptions = {},
): Promise<Map<string, PostingLivenessResult>> {
  const uniqueUrls = Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
  const results = new Map<string, PostingLivenessResult>();
  if (uniqueUrls.length === 0) return results;

  const limit = Math.max(1, concurrency);
  for (let i = 0; i < uniqueUrls.length; i += limit) {
    const chunk = uniqueUrls.slice(i, i + limit);
    const chunkResults = await Promise.all(
      chunk.map(async (u) => ({
        url: u,
        res: await verifyPostingLiveness(u, options),
      })),
    );
    for (const entry of chunkResults) {
      results.set(entry.url, entry.res);
    }
  }
  return results;
}
