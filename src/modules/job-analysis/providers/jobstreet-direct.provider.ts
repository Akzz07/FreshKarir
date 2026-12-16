import { Injectable, Logger } from '@nestjs/common';
import {
  assertAllowedHttpsUrl,
  DEFAULT_BROWSER_USER_AGENT,
  extractSkillsFromText,
  fetchWithTimeout,
  RadarSourceJob,
  safeEncodeSegment,
  stripHtmlToText,
} from './radar-provider.utils';

interface SeekV5JobItem {
  readonly id?: string | number;
  readonly title?: string;
  readonly teaser?: string;
  readonly companyName?: string;
  readonly advertiser?: { readonly description?: string };
  readonly locations?: ReadonlyArray<{ readonly label?: string }>;
  readonly workArrangements?: {
    readonly data?: ReadonlyArray<{ readonly label?: { readonly text?: string } }>;
  };
  readonly salaryLabel?: string;
  readonly workTypes?: ReadonlyArray<string>;
  readonly listingDateDisplay?: string;
  readonly listingDate?: string;
  readonly bulletPoints?: ReadonlyArray<string>;
}

const JOBSTREET_ALLOWED_HOSTS: ReadonlySet<string> = new Set(['id.jobstreet.com']);

@Injectable()
export class JobStreetDirectProvider {
  private readonly logger = new Logger(JobStreetDirectProvider.name);

  async fetchJobs(query: string, location?: string): Promise<RadarSourceJob[]> {
    try {
      const cleanedLocation = location?.trim() || '';
      const useWhere = cleanedLocation.length > 0 && cleanedLocation.toLowerCase() !== 'indonesia';

      let rows = await this.executeSearch(query, useWhere ? cleanedLocation : undefined);

      // Fallback tanpa where bila filter kota menghasilkan 0 lowongan
      if (rows.length === 0 && useWhere) {
        rows = await this.executeSearch(query, undefined);
      }

      const fallbackLocation = cleanedLocation || 'Indonesia';
      const normalized: RadarSourceJob[] = [];

      for (const item of rows.slice(0, 15)) {
        const safeId = safeEncodeSegment(item.id);
        const title = item.title?.trim();
        if (!safeId || !title) continue;

        const company =
          item.advertiser?.description?.trim() ||
          item.companyName?.trim() ||
          'Perusahaan di JobStreet';
        const baseLocation = item.locations?.[0]?.label?.trim() || fallbackLocation;
        const arrangement = item.workArrangements?.data?.[0]?.label?.text?.trim();
        const finalLocation =
          arrangement &&
          /(remote|hybrid|wfh)/i.test(arrangement) &&
          !baseLocation.toLowerCase().includes(arrangement.toLowerCase())
            ? `${baseLocation} · ${arrangement}`
            : baseLocation;

        const workType = Array.isArray(item.workTypes)
          ? item.workTypes.filter((w) => typeof w === 'string' && w.trim()).join(', ')
          : '';
        const bulletSummary = Array.isArray(item.bulletPoints)
          ? item.bulletPoints.filter((b) => typeof b === 'string' && b.trim()).join(' ')
          : '';
        const rawDescription = stripHtmlToText(
          [
            item.teaser || '',
            bulletSummary,
            workType ? `Tipe: ${workType}.` : '',
            `Lokasi: ${finalLocation}.`,
          ]
            .filter(Boolean)
            .join(' '),
        ).slice(0, 2000);

        normalized.push({
          id: `jobstreet-${safeId}`,
          jobTitle: title,
          companyName: company,
          sourceProvider: 'JobStreet',
          sourceTag: 'LIVE_AGGREGATOR',
          livenessStatus: 'ACTIVE',
          sourceUrl: `https://id.jobstreet.com/id/job/${safeId}`,
          location: finalLocation,
          salaryRange: item.salaryLabel?.trim() || 'Kompetitif (JobStreet)',
          employmentType: workType || 'Full-time',
          requiredSkills: extractSkillsFromText(`${title} ${rawDescription}`),
          postedAt: item.listingDateDisplay?.trim() || item.listingDate?.slice(0, 10) || 'Terbaru',
          rawDescription: rawDescription || `${title} di ${company}`,
        });
      }

      return normalized;
    } catch (err) {
      this.logger.warn(`Failed to fetch JobStreet Direct jobs: ${(err as Error).message}`);
      return [];
    }
  }

  private async executeSearch(query: string, where?: string): Promise<SeekV5JobItem[]> {
    const params = new URLSearchParams({
      siteKey: 'ID-Main',
      pageSize: '15',
      page: '1',
    });
    if (query.trim()) {
      params.set('keywords', query.trim());
    }
    if (where && where.trim()) {
      params.set('where', where.trim());
    }

    const url = assertAllowedHttpsUrl(
      `https://id.jobstreet.com/api/jobsearch/v5/search?${params.toString()}`,
      JOBSTREET_ALLOWED_HOSTS,
    );

    const response = await fetchWithTimeout(url, 6000, {
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'User-Agent': DEFAULT_BROWSER_USER_AGENT,
        Origin: 'https://id.jobstreet.com',
        Referer: 'https://id.jobstreet.com/',
      },
    });

    if (!response.ok) {
      this.logger.warn(`JobStreet Direct returned HTTP ${response.status}`);
      return [];
    }

    const payload = (await response.json()) as { data?: SeekV5JobItem[] };
    return Array.isArray(payload?.data) ? payload.data : [];
  }
}
