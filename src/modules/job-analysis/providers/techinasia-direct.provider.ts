import { Injectable, Logger } from '@nestjs/common';
import {
  assertAllowedHttpsUrl,
  DEFAULT_BROWSER_USER_AGENT,
  extractSkillsFromText,
  fetchWithTimeout,
  formatNumericSalaryRange,
  isShortenerHost,
  RadarSourceJob,
  safeEncodeSegment,
  stripHtmlToText,
} from './radar-provider.utils';

interface TiaAlgoliaHit {
  readonly id?: string | number;
  readonly objectID?: string;
  readonly position_name?: string;
  readonly title?: string;
  readonly company?: string | { readonly name?: string; readonly company_name?: string };
  readonly company_name?: string;
  readonly city?: string | { readonly name?: string; readonly country_name?: string };
  readonly country?: string | { readonly name?: string };
  readonly location?: string;
  readonly is_remote?: boolean | number;
  readonly work_arrangement?: string | { readonly name?: string };
  readonly job_type?: string | { readonly name?: string };
  readonly salary_min?: number | null;
  readonly salary_max?: number | null;
  readonly currency?: { readonly currency_code?: string } | string | null;
  readonly external_link?: string;
  readonly description?: string;
  readonly job_description?: string;
  readonly published_at?: string;
  readonly created_at?: string;
  readonly skills?: ReadonlyArray<string | { readonly name?: string }>;
  readonly job_skills?: ReadonlyArray<string | { readonly name?: string }>;
}

const TIA_WEB_HOSTS: ReadonlySet<string> = new Set(['www.techinasia.com']);
const TIA_STATIC_HOSTS: ReadonlySet<string> = new Set(['static.techinasia.com']);
const CREDENTIALS_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class TechInAsiaDirectProvider {
  private readonly logger = new Logger(TechInAsiaDirectProvider.name);
  private cachedCreds: { appId: string; apiKey: string; expiresAt: number } | null = null;

  async fetchJobs(query: string, location?: string): Promise<RadarSourceJob[]> {
    try {
      const creds = await this.resolveAlgoliaCredentials();
      if (!creds) {
        return [];
      }

      const algoliaHost = `${creds.appId.toLowerCase()}-dsn.algolia.net`;
      const algoliaAllowedHosts = new Set([algoliaHost]);
      const params = new URLSearchParams({
        'x-algolia-agent': 'Algolia for JavaScript (4.0.0); Browser',
        'x-algolia-application-id': creds.appId,
        'x-algolia-api-key': creds.apiKey,
      });

      const algoliaUrl = assertAllowedHttpsUrl(
        `https://${algoliaHost}/1/indexes/*/queries?${params.toString()}`,
        algoliaAllowedHosts,
      );

      const response = await fetchWithTimeout(algoliaUrl, 6000, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          Referer: 'https://www.techinasia.com/',
          'User-Agent': DEFAULT_BROWSER_USER_AGENT,
        },
        body: JSON.stringify({
          requests: [
            {
              indexName: 'job_postings',
              params: `query=${encodeURIComponent(query.trim() || 'Data Analyst Software Engineer')}&hitsPerPage=15&page=0`,
            },
          ],
        }),
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          this.cachedCreds = null;
        }
        this.logger.warn(`Tech in Asia Algolia returned HTTP ${response.status}`);
        return [];
      }

      const payload = (await response.json()) as {
        results?: ReadonlyArray<{ hits?: TiaAlgoliaHit[] }>;
      };
      const hits = Array.isArray(payload?.results?.[0]?.hits)
        ? payload.results[0].hits.slice(0, 15)
        : [];

      // Hitung frekuensi external_link agar link eksternal yang dipakai bersama >1 lowongan diabaikan
      const externalLinkCounts = new Map<string, number>();
      for (const hit of hits) {
        const normalizedLink = this.normalizeSafeExternalLink(hit.external_link);
        if (normalizedLink) {
          externalLinkCounts.set(normalizedLink, (externalLinkCounts.get(normalizedLink) ?? 0) + 1);
        }
      }

      const fallbackLocation = location?.trim() || 'Indonesia';
      const normalized: RadarSourceJob[] = [];

      for (const hit of hits) {
        const safeId = safeEncodeSegment(hit.id ?? hit.objectID);
        const title = (hit.position_name || hit.title || '').trim();
        if (!safeId || !title) continue;

        const company = this.extractCompanyName(hit);
        const fallbackUrl = `https://www.techinasia.com/jobs/${safeId}`;
        const candidateExtLink = this.normalizeSafeExternalLink(hit.external_link);
        const sourceUrl =
          candidateExtLink && externalLinkCounts.get(candidateExtLink) === 1
            ? candidateExtLink
            : fallbackUrl;

        const cityStr = typeof hit.city === 'string' ? hit.city : hit.city?.name;
        const countryStr =
          (typeof hit.country === 'string' ? hit.country : hit.country?.name) ||
          (typeof hit.city === 'object' ? hit.city?.country_name : undefined);
        const locParts = [cityStr, countryStr]
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter(Boolean);
        let finalLocation =
          locParts.length > 0
            ? locParts.join(', ')
            : (typeof hit.location === 'string' ? hit.location.trim() : '') || fallbackLocation;
        const arrangementStr =
          typeof hit.work_arrangement === 'string'
            ? hit.work_arrangement.trim()
            : hit.work_arrangement?.name?.trim() || '';
        if (hit.is_remote === true || hit.is_remote === 1 || /remote/i.test(arrangementStr)) {
          if (!finalLocation.toLowerCase().includes('remote')) {
            finalLocation = `${finalLocation} · Remote`;
          }
        } else if (/hybrid/i.test(arrangementStr)) {
          if (!finalLocation.toLowerCase().includes('hybrid')) {
            finalLocation = `${finalLocation} · Hybrid`;
          }
        }

        const currencyCode =
          typeof hit.currency === 'string' ? hit.currency : hit.currency?.currency_code;
        const safeMinSalary =
          typeof hit.salary_min === 'number' && hit.salary_min > 100 ? hit.salary_min : null;
        const safeMaxSalary =
          typeof hit.salary_max === 'number' && hit.salary_max > 100 ? hit.salary_max : null;
        const salaryRange = formatNumericSalaryRange(
          safeMinSalary,
          safeMaxSalary,
          currencyCode || 'IDR',
          'Kompetitif (Tech in Asia)',
        );

        const rawDescription = stripHtmlToText(
          hit.description || hit.job_description || `${title} di ${company}`,
        ).slice(0, 2000);

        const explicitSkills = [...(hit.skills ?? []), ...(hit.job_skills ?? [])]
          .map((sk) => (typeof sk === 'string' ? sk.trim() : sk?.name?.trim() || ''))
          .filter(Boolean);
        const extractedSkills = extractSkillsFromText(`${title} ${rawDescription}`);
        const requiredSkills = Array.from(new Set([...explicitSkills, ...extractedSkills])).slice(
          0,
          12,
        );

        const employmentType =
          (typeof hit.job_type === 'string' ? hit.job_type.trim() : hit.job_type?.name?.trim()) ||
          'Full-time';
        const rawDate = hit.published_at || hit.created_at;
        normalized.push({
          id: `tia-${safeId}`,
          jobTitle: title,
          companyName: company,
          sourceProvider: 'Tech in Asia',
          sourceTag: 'LIVE_AGGREGATOR',
          livenessStatus: 'ACTIVE',
          sourceUrl,
          location: finalLocation,
          salaryRange,
          employmentType,
          requiredSkills,
          postedAt: rawDate ? String(rawDate).slice(0, 10) : 'Terbaru',
          rawDescription,
        });
      }

      return normalized;
    } catch (err) {
      this.logger.warn(`Failed to fetch Tech in Asia Direct jobs: ${(err as Error).message}`);
      return [];
    }
  }

  private async resolveAlgoliaCredentials(): Promise<{ appId: string; apiKey: string } | null> {
    const now = Date.now();
    if (this.cachedCreds && this.cachedCreds.expiresAt > now) {
      return { appId: this.cachedCreds.appId, apiKey: this.cachedCreds.apiKey };
    }

    const searchPageUrl = assertAllowedHttpsUrl(
      'https://www.techinasia.com/jobs/search',
      TIA_WEB_HOSTS,
    );
    const pageRes = await fetchWithTimeout(searchPageUrl, 6000, {
      redirect: 'error',
      headers: {
        Accept: 'text/html',
        'User-Agent': DEFAULT_BROWSER_USER_AGENT,
      },
    });
    if (!pageRes.ok) {
      this.logger.warn(`Tech in Asia search page returned HTTP ${pageRes.status}`);
      return null;
    }

    const html = await pageRes.text();
    const bundleMatch = /\/assets\/v5\/app\.([a-f0-9]{6,16})\.js/i.exec(html);
    if (!bundleMatch || !bundleMatch[1]) {
      this.logger.warn('Tech in Asia app JS bundle path not found in search page HTML');
      return null;
    }

    const bundleUrl = assertAllowedHttpsUrl(
      `https://static.techinasia.com/assets/v5/app.${bundleMatch[1]}.js`,
      TIA_STATIC_HOSTS,
    );
    const bundleRes = await fetchWithTimeout(bundleUrl, 6000, {
      redirect: 'error',
      headers: {
        Accept: 'application/javascript,text/javascript,*/*',
        'User-Agent': DEFAULT_BROWSER_USER_AGENT,
        Referer: 'https://www.techinasia.com/',
      },
    });
    if (!bundleRes.ok) {
      this.logger.warn(`Tech in Asia bundle returned HTTP ${bundleRes.status}`);
      return null;
    }

    const jsText = await bundleRes.text();
    const creds = this.extractAlgoliaCredentialsFromBundle(jsText);
    if (!creds) {
      this.logger.warn('Failed to parse Tech in Asia Algolia public credentials from JS bundle');
      return null;
    }

    this.cachedCreds = {
      ...creds,
      expiresAt: now + CREDENTIALS_TTL_MS,
    };
    return creds;
  }

  private extractAlgoliaCredentialsFromBundle(
    jsText: string,
  ): { appId: string; apiKey: string } | null {
    // 1. Prioritaskan pasangan objek berdekatan { apiKey, appId } atau { appId, apiKey }
    //    agar tidak tertukar dengan apiKey SDK lain di dalam bundle minified
    const adjacentKeyFirst =
      /apiKey\s*:\s*["']([A-Za-z0-9_-]{16,64})["']\s*,\s*appId\s*:\s*["']([A-Za-z0-9]{6,16})["']/.exec(
        jsText,
      );
    if (adjacentKeyFirst?.[1] && adjacentKeyFirst?.[2]) {
      return { appId: adjacentKeyFirst[2].trim(), apiKey: adjacentKeyFirst[1].trim() };
    }

    const adjacentIdFirst =
      /appId\s*:\s*["']([A-Za-z0-9]{6,16})["']\s*,\s*apiKey\s*:\s*["']([A-Za-z0-9_-]{16,64})["']/.exec(
        jsText,
      );
    if (adjacentIdFirst?.[1] && adjacentIdFirst?.[2]) {
      return { appId: adjacentIdFirst[1].trim(), apiKey: adjacentIdFirst[2].trim() };
    }

    // 2. Fallback ke pasangan eksplisit algoliaAppId / pemanggilan algoliasearch()
    const appIdMatch =
      /(?:algolia[A-Za-z]*App(?:lication)?Id|app(?:lication)?Id)\s*[:=]\s*["']([A-Za-z0-9]{6,16})["']/i.exec(
        jsText,
      ) || /algoliasearch\s*\(\s*["']([A-Za-z0-9]{6,16})["']\s*,/i.exec(jsText);

    const apiKeyMatch =
      /(?:algolia[A-Za-z]*(?:Api|Search)Key|apiKey|searchKey)\s*[:=]\s*["']([A-Za-z0-9_-]{16,64})["']/i.exec(
        jsText,
      ) ||
      /algoliasearch\s*\(\s*["'][A-Za-z0-9]{6,16}["']\s*,\s*["']([A-Za-z0-9_-]{16,64})["']/i.exec(
        jsText,
      );

    const appId = appIdMatch?.[1]?.trim();
    const apiKey = apiKeyMatch?.[1]?.trim();

    if (
      appId &&
      apiKey &&
      /^[A-Za-z0-9]{6,16}$/.test(appId) &&
      /^[A-Za-z0-9_-]{16,64}$/.test(apiKey)
    ) {
      return { appId, apiKey };
    }

    return null;
  }

  private extractCompanyName(hit: TiaAlgoliaHit): string {
    if (hit.company_name?.trim()) {
      return hit.company_name.trim();
    }
    if (typeof hit.company === 'string') {
      const trimmed = hit.company.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as { name?: string; company_name?: string };
          if (parsed?.name?.trim()) return parsed.name.trim();
          if (parsed?.company_name?.trim()) return parsed.company_name.trim();
        } catch {
          // Abaikan JSON malformed
        }
      } else if (trimmed) {
        return trimmed;
      }
    } else if (hit.company && typeof hit.company === 'object') {
      if (hit.company.name?.trim()) return hit.company.name.trim();
      if (hit.company.company_name?.trim()) return hit.company.company_name.trim();
    }
    return 'Startup di Tech in Asia';
  }

  private normalizeSafeExternalLink(rawLink?: string): string | null {
    if (!rawLink || typeof rawLink !== 'string') return null;
    const trimmed = rawLink.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        return null;
      }
      if (isShortenerHost(trimmed)) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }
}
