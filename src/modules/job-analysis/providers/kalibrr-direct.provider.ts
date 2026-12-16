import { Injectable, Logger } from '@nestjs/common';
import {
  assertAllowedHttpsUrl,
  DEFAULT_BROWSER_USER_AGENT,
  extractSkillsFromText,
  fetchWithTimeout,
  formatNumericSalaryRange,
  RadarSourceJob,
  safeEncodeSegment,
  stripHtmlToText,
} from './radar-provider.utils';

interface KalibrrJobItem {
  readonly id?: string | number;
  readonly name?: string;
  readonly slug?: string;
  readonly company_name?: string;
  readonly company?: {
    readonly code?: string;
    readonly name?: string;
  };
  readonly google_location?: {
    readonly address_components?: {
      readonly city?: string;
      readonly region?: string;
      readonly country?: string;
    };
  };
  readonly is_work_from_home?: boolean;
  readonly tenure?: string;
  readonly base_salary?: number | null;
  readonly maximum_salary?: number | null;
  readonly salary_currency?: string | null;
  readonly description?: string;
  readonly qualifications?: string;
  readonly created_at?: string;
  readonly apply_redirect_url?: string;
}

const KALIBRR_ALLOWED_HOSTS: ReadonlySet<string> = new Set(['www.kalibrr.com']);

@Injectable()
export class KalibrrDirectProvider {
  private readonly logger = new Logger(KalibrrDirectProvider.name);

  async fetchJobs(query: string, location?: string): Promise<RadarSourceJob[]> {
    try {
      const params = new URLSearchParams({
        limit: '15',
        offset: '0',
        text: query.trim() || 'Data Analyst Software Engineer',
      });
      const url = assertAllowedHttpsUrl(
        `https://www.kalibrr.com/kjs/job_board/search?${params.toString()}`,
        KALIBRR_ALLOWED_HOSTS,
      );

      const response = await fetchWithTimeout(url, 6000, {
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'User-Agent': DEFAULT_BROWSER_USER_AGENT,
          Referer: 'https://www.kalibrr.com/job-board/te/Indonesia/1',
        },
      });

      if (!response.ok) {
        this.logger.warn(`Kalibrr Direct returned HTTP ${response.status}`);
        return [];
      }

      const payload = (await response.json()) as { jobs?: KalibrrJobItem[] };
      const rows = Array.isArray(payload?.jobs) ? payload.jobs.slice(0, 15) : [];

      const fallbackLocation = location?.trim() || 'Indonesia';
      const normalized: RadarSourceJob[] = [];

      for (const row of rows) {
        const safeId = safeEncodeSegment(row.id);
        const title = row.name?.trim();
        if (!safeId || !title) continue;

        const company =
          row.company?.name?.trim() || row.company_name?.trim() || 'Perusahaan di Kalibrr';
        const safeCompanyCode = safeEncodeSegment(row.company?.code || '-') ?? '-';
        const safeSlug = row.slug ? safeEncodeSegment(row.slug) : null;
        const sourceUrl = safeSlug
          ? `https://www.kalibrr.com/c/${safeCompanyCode}/jobs/${safeId}/${safeSlug}`
          : `https://www.kalibrr.com/c/${safeCompanyCode}/jobs/${safeId}`;

        const addr = row.google_location?.address_components;
        const locParts = [addr?.city, addr?.region, addr?.country]
          .map((part) => (typeof part === 'string' ? part.trim() : ''))
          .filter(Boolean);
        let finalLocation = locParts.length > 0 ? locParts.join(', ') : fallbackLocation;
        if (row.is_work_from_home === true) {
          finalLocation = `${finalLocation} · Remote`;
        }

        const rawDescription = stripHtmlToText(
          [row.description, row.qualifications].filter(Boolean).join(' '),
        ).slice(0, 2000);

        normalized.push({
          id: `kalibrr-${safeId}`,
          jobTitle: title,
          companyName: company,
          sourceProvider: 'Kalibrr',
          sourceTag: 'LIVE_AGGREGATOR',
          livenessStatus: 'ACTIVE',
          sourceUrl,
          location: finalLocation,
          salaryRange: formatNumericSalaryRange(
            row.base_salary,
            row.maximum_salary,
            row.salary_currency,
            'Kompetitif (Kalibrr)',
          ),
          employmentType: row.tenure?.trim() || 'Full-time',
          requiredSkills: extractSkillsFromText(`${title} ${rawDescription}`),
          postedAt: row.created_at ? String(row.created_at).slice(0, 10) : 'Terbaru',
          rawDescription: rawDescription || `${title} di ${company}`,
        });
      }

      return normalized;
    } catch (err) {
      this.logger.warn(`Failed to fetch Kalibrr Direct jobs: ${(err as Error).message}`);
      return [];
    }
  }
}
