import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  extractSkillsFromText,
  fetchWithTimeout,
  formatNumericSalaryRange,
  PostingLivenessStatus,
  RadarSourceJob,
  RadarSourceTag,
  stripHtmlToText,
} from './providers/radar-provider.utils';
import {
  DnsLookupFn,
  isStalePostedAt,
  verifyPostingLivenessBatch,
} from './providers/radar-liveness.util';
import { JobStreetDirectProvider } from './providers/jobstreet-direct.provider';
import { GlintsDirectProvider } from './providers/glints-direct.provider';
import { KalibrrDirectProvider } from './providers/kalibrr-direct.provider';
import { TechInAsiaDirectProvider } from './providers/techinasia-direct.provider';

export { extractSkillsFromText, stripHtmlToText };
export type { PostingLivenessStatus, RadarSourceJob, RadarSourceTag };

export interface RadarFetchOptions {
  readonly forceRefresh?: boolean;
  readonly queryHint?: string;
  readonly locationHint?: string;
}

export interface RadarAdapterResult {
  readonly jobs: RadarSourceJob[];
  readonly liveSourcesActive: boolean;
  readonly activeLiveProviders: string[];
  readonly cached: boolean;
  readonly fetchedAt: string;
  readonly expiredFilteredCount?: number;
  readonly staleFilteredCount?: number;
}

const MAX_CACHE_ENTRIES = 50;

@Injectable()
export class JobRadarFeedAdapter {
  private readonly logger = new Logger(JobRadarFeedAdapter.name);
  private readonly jobstreetProvider: JobStreetDirectProvider;
  private readonly glintsProvider: GlintsDirectProvider;
  private readonly kalibrrProvider: KalibrrDirectProvider;
  private readonly techInAsiaProvider: TechInAsiaDirectProvider;

  private readonly cache = new Map<
    string,
    {
      jobs: RadarSourceJob[];
      liveSourcesActive: boolean;
      activeLiveProviders: string[];
      fetchedAt: string;
      expiresAt: number;
      expiredFilteredCount: number;
      staleFilteredCount: number;
    }
  >();

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() jobstreetProvider?: JobStreetDirectProvider,
    @Optional() glintsProvider?: GlintsDirectProvider,
    @Optional() kalibrrProvider?: KalibrrDirectProvider,
    @Optional() techInAsiaProvider?: TechInAsiaDirectProvider,
  ) {
    this.jobstreetProvider = jobstreetProvider ?? new JobStreetDirectProvider();
    this.glintsProvider = glintsProvider ?? new GlintsDirectProvider();
    this.kalibrrProvider = kalibrrProvider ?? new KalibrrDirectProvider();
    this.techInAsiaProvider = techInAsiaProvider ?? new TechInAsiaDirectProvider();
  }

  async fetchFeed(options?: boolean | RadarFetchOptions): Promise<RadarAdapterResult> {
    const forceRefresh = typeof options === 'boolean' ? options : Boolean(options?.forceRefresh);
    const rawQueryHint = typeof options === 'object' ? options?.queryHint?.trim() : undefined;
    const rawLocationHint = typeof options === 'object' ? options?.locationHint?.trim() : undefined;

    const defaultCountry = this.getDefaultCountry();
    const defaultLocation = this.getDefaultLocation();
    const effectiveLocation = rawLocationHint || defaultLocation;
    const effectiveQuery = rawQueryHint || 'Data Analyst Software Engineer';

    const cacheKey = `${(rawQueryHint || 'default').toLowerCase().replace(/\s+/g, ' ')}::${effectiveLocation.toLowerCase().replace(/\s+/g, ' ')}`;
    const now = Date.now();
    this.pruneCache(now);

    const cachedEntry = this.cache.get(cacheKey);
    if (!forceRefresh && cachedEntry && cachedEntry.expiresAt > now) {
      return {
        jobs: cachedEntry.jobs,
        liveSourcesActive: cachedEntry.liveSourcesActive,
        activeLiveProviders: cachedEntry.activeLiveProviders,
        cached: true,
        fetchedAt: cachedEntry.fetchedAt,
        expiredFilteredCount: cachedEntry.expiredFilteredCount,
        staleFilteredCount: cachedEntry.staleFilteredCount,
      };
    }

    const ttlSeconds = this.getCacheTtlSeconds();
    const liveEnabled = this.isLiveAggregatorEnabled();
    const directSourcesEnabled = this.isDirectSourcesEnabled();
    const directIndonesiaJobs: RadarSourceJob[] = [];
    const googleJobsRaw: Array<{ providerLabel: string; jobs: RadarSourceJob[] }> = [];
    const remoteLiveJobs: RadarSourceJob[] = [];
    const activeLiveProviders: string[] = [];
    let expiredFilteredCount = 0;
    let staleFilteredCount = 0;

    if (liveEnabled) {
      const jsearchKey = this.getJSearchApiKey();
      const serpapiKey = this.getSerpApiKey();

      type ProviderTask = Promise<{
        providerLabel: string;
        bucket: 'direct_id' | 'google_id' | 'remote';
        jobs: RadarSourceJob[];
      }>;

      const tasks: ProviderTask[] = [];

      // 1. Direct No-Auth Indonesia Job Providers (career-ops pattern)
      if (directSourcesEnabled) {
        tasks.push(
          this.jobstreetProvider.fetchJobs(effectiveQuery, effectiveLocation).then((jobs) => ({
            providerLabel: 'JobStreet (Direct)',
            bucket: 'direct_id',
            jobs,
          })),
          this.glintsProvider.fetchJobs(effectiveQuery, effectiveLocation).then((jobs) => ({
            providerLabel: 'Glints (Direct)',
            bucket: 'direct_id',
            jobs,
          })),
          this.kalibrrProvider.fetchJobs(effectiveQuery, effectiveLocation).then((jobs) => ({
            providerLabel: 'Kalibrr (Direct)',
            bucket: 'direct_id',
            jobs,
          })),
          this.techInAsiaProvider.fetchJobs(effectiveQuery, effectiveLocation).then((jobs) => ({
            providerLabel: 'Tech in Asia (Direct)',
            bucket: 'direct_id',
            jobs,
          })),
        );
      }

      // 2. Optional Google Jobs Official APIs (JSearch / SerpApi)
      if (!this.isPlaceholderKey(jsearchKey) && jsearchKey) {
        const jsearchQuery = `${effectiveQuery} in ${effectiveLocation}`;
        tasks.push(
          this.fetchJSearchJobs(jsearchQuery, defaultCountry, effectiveLocation, jsearchKey).then(
            (jobs) => ({
              providerLabel: 'JSearch (Google Jobs ID)',
              bucket: 'google_id',
              jobs,
            }),
          ),
        );
      }

      if (!this.isPlaceholderKey(serpapiKey) && serpapiKey) {
        tasks.push(
          this.fetchSerpApiJobs(effectiveQuery, effectiveLocation, defaultCountry, serpapiKey).then(
            (jobs) => ({
              providerLabel: 'SerpApi (Google Jobs ID)',
              bucket: 'google_id',
              jobs,
            }),
          ),
        );
      }

      // 3. Global Remote Providers
      tasks.push(
        this.fetchRemotiveJobs().then((jobs) => ({
          providerLabel: 'Remotive',
          bucket: 'remote',
          jobs,
        })),
        this.fetchArbeitnowJobs().then((jobs) => ({
          providerLabel: 'Arbeitnow',
          bucket: 'remote',
          jobs,
        })),
      );

      const results = await Promise.allSettled(tasks);
      for (const result of results) {
        if (result.status !== 'fulfilled' || result.value.jobs.length === 0) continue;
        if (result.value.bucket === 'direct_id') {
          activeLiveProviders.push(result.value.providerLabel);
          directIndonesiaJobs.push(...result.value.jobs);
        } else if (result.value.bucket === 'google_id') {
          googleJobsRaw.push({
            providerLabel: result.value.providerLabel,
            jobs: result.value.jobs,
          });
        } else {
          activeLiveProviders.push(result.value.providerLabel);
          remoteLiveJobs.push(...result.value.jobs);
        }
      }
    }

    // Saring & verifikasi liveness khusus Google Jobs (SerpApi/JSearch) untuk mencegah lowongan basi/tutup
    const googleJobsVerified: RadarSourceJob[] = [];
    if (googleJobsRaw.length > 0) {
      const checkLiveness = this.isLivenessCheckEnabled();
      const nonStaleGroups = googleJobsRaw.map((group) => {
        const fresh = group.jobs.filter((job) => {
          if (isStalePostedAt(job.postedAt)) {
            staleFilteredCount += 1;
            return false;
          }
          return true;
        });
        return { providerLabel: group.providerLabel, jobs: fresh };
      });

      const urlsToCheck = checkLiveness
        ? nonStaleGroups.flatMap((g) => g.jobs.map((j) => j.sourceUrl)).slice(0, 12)
        : [];
      const allowLivenessInTest =
        this.configService?.get<boolean>('app.jobRadar.allowLivenessInUnitTest') === true;
      const customLookup = this.configService?.get<DnsLookupFn>('app.jobRadar.livenessLookupFn');
      const livenessMap =
        urlsToCheck.length > 0
          ? await verifyPostingLivenessBatch(urlsToCheck, 6, {
              timeoutMs: 3000,
              skipCache: allowLivenessInTest,
              ...(customLookup ? { lookupFn: customLookup } : {}),
            })
          : new Map();

      for (const group of nonStaleGroups) {
        const survived: RadarSourceJob[] = [];
        for (const job of group.jobs) {
          const checkRes = livenessMap.get(job.sourceUrl.trim());
          if (checkRes?.status === 'EXPIRED') {
            expiredFilteredCount += 1;
            continue;
          }
          survived.push({
            ...job,
            livenessStatus: checkRes?.status ?? job.livenessStatus ?? 'UNVERIFIED',
            livenessReason: checkRes?.reason ?? job.livenessReason,
          });
        }
        if (survived.length > 0) {
          activeLiveProviders.push(group.providerLabel);
          googleJobsVerified.push(...survived);
        }
      }
    }

    const indonesiaJobs = [...directIndonesiaJobs, ...googleJobsVerified];
    const liveSourcesActive = activeLiveProviders.length > 0;
    // Prioritas: Indonesia Jobs (Direct ID -> Google Jobs ID) -> Global Remote, deduplikasi per companyName::jobTitle
    const combined: RadarSourceJob[] = [];
    const dedupKeys = new Set<string>();
    for (const item of [...indonesiaJobs, ...remoteLiveJobs]) {
      const key = `${item.companyName}::${item.jobTitle}`.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!dedupKeys.has(key)) {
        dedupKeys.add(key);
        combined.push(item);
      }
    }

    const fetchedAt = new Date().toISOString();

    if (!this.cache.has(cacheKey) && this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(cacheKey, {
      jobs: combined,
      liveSourcesActive,
      activeLiveProviders,
      fetchedAt,
      expiresAt: now + ttlSeconds * 1000,
      expiredFilteredCount,
      staleFilteredCount,
    });

    return {
      jobs: combined,
      liveSourcesActive,
      activeLiveProviders,
      cached: false,
      fetchedAt,
      expiredFilteredCount,
      staleFilteredCount,
    };
  }

  isPlaceholderKey(key?: string): boolean {
    if (!key) return true;
    const trimmed = key.trim();
    if (!trimmed) return true;
    const lower = trimmed.toLowerCase();
    return (
      lower.startsWith('your_') ||
      lower.startsWith('replace_') ||
      lower.startsWith('example') ||
      lower.startsWith('placeholder') ||
      lower.startsWith('dummy') ||
      lower.startsWith('<')
    );
  }

  normalizePublisherName(raw?: string): string {
    const cleaned = (raw || '').replace(/^via\s+/i, '').trim();
    if (!cleaned) return 'Google Jobs';
    const lower = cleaned.toLowerCase();
    if (lower.includes('jobstreet')) return 'JobStreet';
    if (lower.includes('glints')) return 'Glints';
    if (lower.includes('linkedin')) return 'LinkedIn';
    if (lower.includes('kalibrr')) return 'Kalibrr';
    if (lower.includes('tech in asia') || lower.includes('techinasia')) return 'Tech in Asia';
    if (lower.includes('glassdoor')) return 'Glassdoor';
    if (lower.includes('indeed')) return 'Indeed';
    return cleaned;
  }

  private pruneCache(now: number): void {
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
  }

  private isLiveAggregatorEnabled(): boolean {
    const nodeEnv = (process.env.NODE_ENV ?? '').trim().toLowerCase();
    const allowLiveInUnitTest =
      this.configService?.get<boolean>('app.jobRadar.allowLiveInUnitTest') === true;
    if (nodeEnv === 'test' && !allowLiveInUnitTest) {
      return false;
    }
    const fromConfig = this.configService?.get<boolean>('app.jobRadar.liveEnabled');
    if (typeof fromConfig === 'boolean') {
      return fromConfig;
    }
    return (process.env.JOB_RADAR_LIVE_ENABLED ?? 'false').trim().toLowerCase() === 'true';
  }

  private isDirectSourcesEnabled(): boolean {
    const fromConfig = this.configService?.get<boolean>('app.jobRadar.directSourcesEnabled');
    if (typeof fromConfig === 'boolean') {
      return fromConfig;
    }
    const raw = (process.env.JOB_RADAR_DIRECT_SOURCES_ENABLED ?? 'true').trim().toLowerCase();
    return raw !== 'false' && raw !== '0';
  }

  private isLivenessCheckEnabled(): boolean {
    const nodeEnv = (process.env.NODE_ENV ?? '').trim().toLowerCase();
    if (nodeEnv === 'test') {
      return this.configService?.get<boolean>('app.jobRadar.allowLivenessInUnitTest') === true;
    }
    const raw = (process.env.JOB_RADAR_LIVENESS_CHECK_ENABLED ?? 'true').trim().toLowerCase();
    return raw !== 'false' && raw !== '0';
  }

  private getCacheTtlSeconds(): number {
    const fromConfig = this.configService?.get<number>('app.jobRadar.cacheTtlSeconds');
    if (typeof fromConfig === 'number' && Number.isFinite(fromConfig) && fromConfig >= 10) {
      return fromConfig;
    }
    return 900;
  }

  private getJSearchApiKey(): string | undefined {
    const raw =
      this.configService?.get<string>('app.jobRadar.jsearchApiKey') ??
      process.env.JSEARCH_RAPIDAPI_KEY;
    const trimmed = raw?.trim();
    return trimmed || undefined;
  }

  private getSerpApiKey(): string | undefined {
    const raw =
      this.configService?.get<string>('app.jobRadar.serpapiApiKey') ?? process.env.SERPAPI_API_KEY;
    const trimmed = raw?.trim();
    return trimmed || undefined;
  }

  private getDefaultCountry(): string {
    return (
      this.configService?.get<string>('app.jobRadar.defaultCountry') ||
      process.env.JOB_RADAR_DEFAULT_COUNTRY ||
      'id'
    ).trim();
  }

  private getDefaultLocation(): string {
    return (
      this.configService?.get<string>('app.jobRadar.defaultLocation') ||
      process.env.JOB_RADAR_DEFAULT_LOCATION ||
      'Indonesia'
    ).trim();
  }

  private async fetchJSearchJobs(
    query: string,
    country: string,
    fallbackLocation: string,
    apiKey: string,
  ): Promise<RadarSourceJob[]> {
    try {
      const params = new URLSearchParams({
        query,
        page: '1',
        num_pages: '1',
        country,
        date_posted: 'week',
      });
      const url = `https://jsearch.p.rapidapi.com/search?${params.toString()}`;
      const response = await fetchWithTimeout(url, 6000, {
        redirect: 'follow',
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': 'jsearch.p.rapidapi.com',
        },
      });

      if (!response.ok) {
        this.logger.warn(`JSearch API returned HTTP ${response.status}`);
        return [];
      }

      const payload = (await response.json()) as {
        data?: Array<{
          job_id?: string;
          job_title?: string;
          employer_name?: string;
          job_publisher?: string;
          job_apply_link?: string;
          job_google_link?: string;
          apply_options?: Array<{ publisher?: string; apply_link?: string }>;
          job_city?: string;
          job_state?: string;
          job_country?: string;
          job_is_remote?: boolean;
          job_min_salary?: number | null;
          job_max_salary?: number | null;
          job_salary_currency?: string | null;
          job_employment_type?: string;
          job_required_skills?: string[] | null;
          job_posted_at_datetime_utc?: string;
          job_description?: string;
        }>;
      };

      const rows = Array.isArray(payload?.data) ? payload.data.slice(0, 15) : [];
      return rows
        .filter((item) => Boolean(item.job_title?.trim() && item.employer_name?.trim()))
        .map((item, idx) => {
          const title = String(item.job_title).trim();
          const company = String(item.employer_name).trim();
          const cleanDesc = stripHtmlToText(item.job_description || '');
          const publisher = this.normalizePublisherName(
            item.job_publisher || item.apply_options?.[0]?.publisher || 'Google Jobs',
          );
          const sourceUrl =
            item.job_apply_link ||
            item.apply_options?.[0]?.apply_link ||
            item.job_google_link ||
            `https://www.google.com/search?q=${encodeURIComponent(`${title} ${company}`)}`;

          const locParts = [item.job_city, item.job_state, item.job_country]
            .map((p) => (typeof p === 'string' ? p.trim() : ''))
            .filter(Boolean);
          const baseLoc = locParts.length > 0 ? locParts.join(', ') : fallbackLocation;
          const location = item.job_is_remote ? `${baseLoc} · Remote` : baseLoc;

          const explicitSkills = Array.isArray(item.job_required_skills)
            ? item.job_required_skills
                .map((s) => (typeof s === 'string' ? s.trim() : ''))
                .filter(Boolean)
            : [];
          const extractedSkills = extractSkillsFromText(`${title} ${cleanDesc}`);
          const requiredSkills = Array.from(new Set([...explicitSkills, ...extractedSkills])).slice(
            0,
            12,
          );

          return {
            id: `jsearch-${item.job_id || idx}`,
            jobTitle: title,
            companyName: company,
            sourceProvider: publisher,
            sourceUrl,
            location,
            salaryRange: formatNumericSalaryRange(
              item.job_min_salary,
              item.job_max_salary,
              item.job_salary_currency,
              'Kompetitif (Google Jobs)',
            ),
            employmentType: item.job_employment_type?.trim() || 'Full-time',
            requiredSkills,
            postedAt: item.job_posted_at_datetime_utc
              ? item.job_posted_at_datetime_utc.slice(0, 10)
              : 'Terbaru',
            sourceTag: 'LIVE_AGGREGATOR' as const,
            rawDescription: cleanDesc.slice(0, 2000) || `${title} di ${company}`,
          };
        });
    } catch (err) {
      this.logger.warn(`Failed to fetch JSearch Google Jobs ID: ${(err as Error).message}`);
      return [];
    }
  }

  private async fetchSerpApiJobs(
    query: string,
    location: string,
    country: string,
    apiKey: string,
  ): Promise<RadarSourceJob[]> {
    try {
      const params = new URLSearchParams({
        engine: 'google_jobs',
        q: query,
        location,
        gl: country,
        hl: 'id',
        api_key: apiKey,
      });
      const url = `https://serpapi.com/search.json?${params.toString()}`;
      const response = await fetchWithTimeout(url, 6000, { redirect: 'follow' });

      if (!response.ok) {
        this.logger.warn(`SerpApi Google Jobs returned HTTP ${response.status}`);
        return [];
      }

      const payload = (await response.json()) as {
        jobs_results?: Array<{
          job_id?: string;
          title?: string;
          company_name?: string;
          location?: string;
          via?: string;
          share_link?: string;
          description?: string;
          apply_options?: Array<{ title?: string; link?: string }>;
          detected_extensions?: {
            posted_at?: string;
            schedule_type?: string;
            salary?: string;
          };
        }>;
      };

      const rows = Array.isArray(payload?.jobs_results) ? payload.jobs_results.slice(0, 15) : [];
      return rows
        .filter((item) => Boolean(item.title?.trim() && item.company_name?.trim()))
        .map((item, idx) => {
          const title = String(item.title).trim();
          const company = String(item.company_name).trim();
          const cleanDesc = stripHtmlToText(item.description || '');
          const publisher = this.normalizePublisherName(
            item.via || item.apply_options?.[0]?.title || 'Google Jobs',
          );
          const sourceUrl =
            item.apply_options?.[0]?.link ||
            item.share_link ||
            `https://www.google.com/search?q=${encodeURIComponent(`${title} ${company}`)}`;

          return {
            id: `serpapi-${item.job_id || idx}`,
            jobTitle: title,
            companyName: company,
            sourceProvider: publisher,
            sourceUrl,
            location: item.location?.trim() || location,
            salaryRange: item.detected_extensions?.salary?.trim() || 'Kompetitif (Google Jobs)',
            employmentType: item.detected_extensions?.schedule_type?.trim() || 'Full-time',
            requiredSkills: extractSkillsFromText(`${title} ${cleanDesc}`),
            postedAt: item.detected_extensions?.posted_at?.trim() || 'Terbaru',
            sourceTag: 'LIVE_AGGREGATOR' as const,
            rawDescription: cleanDesc.slice(0, 2000) || `${title} di ${company}`,
          };
        });
    } catch (err) {
      this.logger.warn(`Failed to fetch SerpApi Google Jobs ID: ${(err as Error).message}`);
      return [];
    }
  }

  private async fetchRemotiveJobs(): Promise<RadarSourceJob[]> {
    try {
      const response = await fetchWithTimeout(
        'https://remotive.com/api/remote-jobs?limit=15',
        4000,
        {
          redirect: 'follow',
        },
      );
      if (!response.ok) {
        this.logger.warn(`Remotive API returned status HTTP ${response.status}`);
        return [];
      }
      const payload = (await response.json()) as {
        jobs?: Array<{
          id?: number | string;
          title?: string;
          company_name?: string;
          url?: string;
          candidate_required_location?: string;
          salary?: string;
          job_type?: string;
          publication_date?: string;
          description?: string;
          tags?: string[];
        }>;
      };

      const rows = Array.isArray(payload?.jobs) ? payload.jobs.slice(0, 10) : [];
      return rows
        .filter((j) => Boolean(j.title && j.company_name))
        .map((j, idx) => {
          const cleanDesc = stripHtmlToText(j.description || '');
          const detectedSkills = extractSkillsFromText(
            `${j.title || ''} ${(j.tags || []).join(' ')} ${cleanDesc}`,
          );
          return {
            id: `remotive-${j.id ?? idx}`,
            jobTitle: String(j.title).trim(),
            companyName: String(j.company_name).trim(),
            sourceProvider: 'Remotive',
            sourceUrl: j.url || 'https://remotive.com',
            location: j.candidate_required_location
              ? `${j.candidate_required_location} · Remote`
              : 'Remote Global',
            salaryRange: j.salary?.trim() || 'Kompetitif (Global Remote)',
            employmentType: j.job_type?.trim() || 'Full-time Remote',
            requiredSkills: detectedSkills.length > 0 ? detectedSkills : ['Remote Collaboration'],
            postedAt: j.publication_date ? j.publication_date.slice(0, 10) : 'Terbaru',
            sourceTag: 'LIVE_AGGREGATOR' as const,
            livenessStatus: 'ACTIVE' as const,
            rawDescription: cleanDesc.slice(0, 2000) || `${j.title} at ${j.company_name}`,
          };
        });
    } catch (err) {
      this.logger.warn(`Failed to fetch Remotive live jobs: ${(err as Error).message}`);
      return [];
    }
  }

  private async fetchArbeitnowJobs(): Promise<RadarSourceJob[]> {
    try {
      const response = await fetchWithTimeout('https://www.arbeitnow.com/api/job-board-api', 4000, {
        redirect: 'follow',
      });
      if (!response.ok) {
        this.logger.warn(`Arbeitnow API returned status HTTP ${response.status}`);
        return [];
      }
      const payload = (await response.json()) as {
        data?: Array<{
          slug?: string;
          title?: string;
          company_name?: string;
          url?: string;
          location?: string;
          remote?: boolean;
          tags?: string[];
          job_types?: string[];
          description?: string;
        }>;
      };

      const rows = Array.isArray(payload?.data) ? payload.data.slice(0, 10) : [];
      return rows
        .filter((j) => Boolean(j.title && j.company_name))
        .map((j, idx) => {
          const cleanDesc = stripHtmlToText(j.description || '');
          const detectedSkills = extractSkillsFromText(
            `${j.title || ''} ${(j.tags || []).join(' ')} ${cleanDesc}`,
          );
          return {
            id: `arbeitnow-${j.slug ?? idx}`,
            jobTitle: String(j.title).trim(),
            companyName: String(j.company_name).trim(),
            sourceProvider: 'Arbeitnow',
            sourceUrl: j.url || 'https://www.arbeitnow.com',
            location: j.remote ? `${j.location || 'Global'} · Remote` : j.location || 'Remote',
            salaryRange: 'Sesuai Penawaran Global',
            employmentType: j.job_types?.[0] || 'Full-time',
            requiredSkills: detectedSkills.length > 0 ? detectedSkills : ['Digital Engineering'],
            postedAt: 'Terbaru (Live)',
            sourceTag: 'LIVE_AGGREGATOR' as const,
            livenessStatus: 'ACTIVE' as const,
            rawDescription: cleanDesc.slice(0, 2000) || `${j.title} at ${j.company_name}`,
          };
        });
    } catch (err) {
      this.logger.warn(`Failed to fetch Arbeitnow live jobs: ${(err as Error).message}`);
      return [];
    }
  }
}
