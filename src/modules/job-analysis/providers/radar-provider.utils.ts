export type RadarSourceTag = 'LIVE_AGGREGATOR' | 'DB_HISTORY';
export type PostingLivenessStatus = 'ACTIVE' | 'EXPIRED' | 'UNVERIFIED';

export interface PostingLivenessResult {
  readonly status: PostingLivenessStatus;
  readonly reason?: string;
  readonly httpStatus?: number;
  readonly checkedAt: string;
}

export interface RadarSourceJob {
  readonly id: string;
  readonly jobTitle: string;
  readonly companyName: string;
  readonly sourceProvider: string;
  readonly sourceUrl: string;
  readonly location: string;
  readonly salaryRange: string;
  readonly employmentType: string;
  readonly requiredSkills: string[];
  readonly postedAt: string;
  readonly rawDescription: string;
  readonly sourceTag: RadarSourceTag;
  readonly livenessStatus?: PostingLivenessStatus;
  readonly livenessReason?: string;
  readonly isGhostSuspect?: boolean;
  readonly ghostSignalReason?: string;
}

export const DEFAULT_BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SHORTENER_HOSTS: ReadonlySet<string> = new Set([
  'bit.ly',
  'cutt.ly',
  'goo.gl',
  'is.gd',
  'lnkd.in',
  'rb.gy',
  'rebrand.ly',
  's.id',
  'shorturl.at',
  't.co',
  'tinyurl.com',
]);

const KNOWN_SKILL_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'SQL', regex: /\b(sql|mysql|mariadb|t-sql)\b/i },
  { label: 'PostgreSQL', regex: /\b(postgres|postgresql)\b/i },
  { label: 'Python', regex: /\bpython\b/i },
  { label: 'Pandas', regex: /\bpandas\b/i },
  { label: 'Tableau', regex: /\btableau\b/i },
  { label: 'PowerBI', regex: /\b(powerbi|power\s*bi)\b/i },
  { label: 'Looker Studio', regex: /\b(looker|looker\s*studio)\b/i },
  { label: 'Excel Pivot', regex: /\b(excel|spreadsheet|pivot)\b/i },
  { label: 'Statistika', regex: /\b(statistika|statistics|regression|forecasting)\b/i },
  { label: 'BigQuery', regex: /\bbigquery\b/i },
  { label: 'dbt', regex: /\bdbt\b/i },
  { label: 'Airflow', regex: /\bairflow\b/i },
  { label: 'TypeScript', regex: /\btypescript\b/i },
  { label: 'JavaScript', regex: /\bjavascript\b/i },
  { label: 'NestJS', regex: /\bnestjs\b/i },
  { label: 'Node.js', regex: /\bnode\.?js\b/i },
  { label: 'React', regex: /\breact(\.js)?\b/i },
  { label: 'Next.js', regex: /\bnext\.?js\b/i },
  { label: 'Tailwind CSS', regex: /\btailwind\b/i },
  { label: 'Redis', regex: /\bredis\b/i },
  { label: 'Docker', regex: /\bdocker\b/i },
  { label: 'Kubernetes', regex: /\b(kubernetes|k8s)\b/i },
  { label: 'AWS', regex: /\b(aws|amazon web services)\b/i },
  { label: 'GCP', regex: /\b(gcp|google cloud)\b/i },
  { label: 'CI/CD', regex: /\b(ci\/cd|github actions|gitlab ci)\b/i },
  { label: 'Go', regex: /\b(golang|\bgo\b)\b/i },
  { label: 'Java', regex: /\bjava\b/i },
  { label: 'Spring Boot', regex: /\bspring\s*boot\b/i },
  { label: 'Figma', regex: /\bfigma\b/i },
  { label: 'User Research', regex: /\b(user research|usability testing|ux research)\b/i },
  { label: 'Product Management', regex: /\b(product management|product roadmap|prd|backlog)\b/i },
  { label: 'Agile/Scrum', regex: /\b(agile|scrum)\b/i },
  { label: 'Playwright', regex: /\bplaywright\b/i },
  { label: 'QA Automation', regex: /\b(qa automation|selenium|cypress|test automation)\b/i },
  { label: 'Jest', regex: /\bjest\b/i },
  { label: 'REST API', regex: /\b(rest\s*api|restful|openapi)\b/i },
  { label: 'Git', regex: /\bgit\b/i },
];

export function extractSkillsFromText(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  for (const item of KNOWN_SKILL_PATTERNS) {
    if (item.regex.test(text)) {
      found.push(item.label);
    }
  }
  return Array.from(new Set(found)).slice(0, 12);
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function assertAllowedHttpsUrl(rawUrl: string, allowedHosts: ReadonlySet<string>): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL blocked by SSRF policy: ${rawUrl}`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Disallowed URL protocol "${parsed.protocol}"`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    throw new Error(`Disallowed port "${parsed.port}"`);
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!allowedHosts.has(hostname)) {
    throw new Error(`Disallowed hostname "${hostname}"`);
  }

  return parsed.toString();
}

export function safeEncodeSegment(val: unknown): string | null {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return null;
  }
  const raw = String(val).trim();
  if (!raw) {
    return null;
  }
  if (
    raw === '.' ||
    raw === '..' ||
    raw.includes('..') ||
    raw.includes('/') ||
    raw.includes('\\') ||
    raw.includes('?') ||
    raw.includes('#')
  ) {
    return null;
  }
  try {
    return encodeURIComponent(raw);
  } catch {
    return null;
  }
}

export function isShortenerHost(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return true;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return true;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return true;
  }
  const host = parsed.hostname.toLowerCase();
  if (SHORTENER_HOSTS.has(host)) {
    return true;
  }
  for (const shortener of SHORTENER_HOSTS) {
    if (host.endsWith(`.${shortener}`)) {
      return true;
    }
  }
  return false;
}

export async function fetchWithTimeout(
  url: string,
  timeoutMs = 6000,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const { headers: customHeaders, redirect, ...restInit } = init ?? {};

  try {
    return await fetch(url, {
      ...restInit,
      redirect: redirect ?? 'error',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'FreshCareer-JobRadar/1.0',
        ...(customHeaders as Record<string, string> | undefined),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export function formatNumericSalaryRange(
  minSalary?: number | null,
  maxSalary?: number | null,
  currency?: string | null,
  fallbackLabel = 'Kompetitif',
): string {
  const hasMin = typeof minSalary === 'number' && Number.isFinite(minSalary) && minSalary > 0;
  const hasMax = typeof maxSalary === 'number' && Number.isFinite(maxSalary) && maxSalary > 0;
  if (!hasMin && !hasMax) {
    return fallbackLabel;
  }

  const curr = (currency || 'IDR').toUpperCase();
  const formatNum = (val: number): string =>
    curr === 'IDR'
      ? `Rp${Math.round(val).toLocaleString('id-ID')}`
      : `${curr} ${Math.round(val).toLocaleString('en-US')}`;

  if (hasMin && hasMax) {
    return `${formatNum(minSalary)} – ${formatNum(maxSalary)}`;
  }
  if (hasMin) {
    return `Mulai ${formatNum(minSalary)}`;
  }
  return `Hingga ${formatNum(maxSalary as number)}`;
}
