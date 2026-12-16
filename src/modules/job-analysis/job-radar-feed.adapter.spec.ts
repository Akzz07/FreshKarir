import { ConfigService } from '@nestjs/config';
import { JobRadarFeedAdapter } from './job-radar-feed.adapter';

describe('JobRadarFeedAdapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function createConfigServiceMock(overrides: Record<string, unknown>): ConfigService {
    return {
      get: jest.fn((key: string, defaultVal?: unknown) =>
        key in overrides ? overrides[key] : defaultVal,
      ),
    } as unknown as ConfigService;
  }

  it('never calls external network when NODE_ENV=test and test override is absent', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.jsearchApiKey': 'real_test_key_ignored_under_node_env_test',
      }),
    );

    const res = await adapter.fetchFeed({ forceRefresh: true, queryHint: 'Backend' });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.liveSourcesActive).toBe(false);
    expect(res.activeLiveProviders).toEqual([]);
    expect(res.jobs).toEqual([]);
  });

  it('recognizes placeholder keys and normalizes Indonesian job board publisher names', () => {
    const adapter = new JobRadarFeedAdapter();

    expect(adapter.isPlaceholderKey(undefined)).toBe(true);
    expect(adapter.isPlaceholderKey('   ')).toBe(true);
    expect(adapter.isPlaceholderKey('your_jsearch_rapidapi_key_here')).toBe(true);
    expect(adapter.isPlaceholderKey('actual-rapidapi-key-123')).toBe(false);

    expect(adapter.normalizePublisherName('via JobStreet Indonesia')).toBe('JobStreet');
    expect(adapter.normalizePublisherName('Jobstreet.co.id')).toBe('JobStreet');
    expect(adapter.normalizePublisherName('via Glints')).toBe('Glints');
    expect(adapter.normalizePublisherName('via LinkedIn Indonesia')).toBe('LinkedIn');
    expect(adapter.normalizePublisherName('Kalibrr')).toBe('Kalibrr');
    expect(adapter.normalizePublisherName('')).toBe('Google Jobs');
  });

  it('normalizes JSearch RapidAPI payload and prioritizes Google Jobs ID ahead of curated & remote feeds', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('jsearch.p.rapidapi.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                job_id: 'js-id-001',
                job_title: 'Junior Data Analyst',
                employer_name: 'Bank Nusantara Mandiri',
                job_publisher: 'via JobStreet Indonesia',
                job_apply_link: 'https://www.jobstreet.co.id/job/bank-nusantara-001',
                job_city: 'Jakarta Selatan',
                job_state: 'DKI Jakarta',
                job_country: 'ID',
                job_is_remote: false,
                job_min_salary: 8000000,
                job_max_salary: 12000000,
                job_salary_currency: 'IDR',
                job_employment_type: 'FULLTIME',
                job_required_skills: ['SQL', 'Tableau'],
                job_posted_at_datetime_utc: '2026-12-12T08:00:00.000Z',
                job_description:
                  '<p>Menganalisis data transaksi kredit dengan <strong>Python</strong> dan PostgreSQL.</p>',
              },
              {
                job_id: 'js-id-002',
                job_title: 'BI Specialist',
                employer_name: 'Fintek Maju ID',
                job_publisher: 'Glints',
                job_apply_link: 'https://glints.com/id/opportunities/jobs/bi-fintek-maju',
                job_city: 'Bandung',
                job_country: 'ID',
                job_is_remote: true,
                job_description: 'Membuat dashboard KPI mingguan dengan PowerBI.',
              },
            ],
          }),
        } as Response;
      }

      if (url.includes('remotive.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs: [
              {
                id: 'rem-99',
                title: 'Remote SQL Developer',
                company_name: 'Global Remote Co',
                url: 'https://remotive.com/jobs/99',
                description: '<p>Remote role using SQL and Python.</p>',
              },
            ],
          }),
        } as Response;
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [] }),
      } as Response;
    });

    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.directSourcesEnabled': false,
        'app.jobRadar.allowLiveInUnitTest': true,
        'app.jobRadar.jsearchApiKey': '  valid_jsearch_test_key  ',
        'app.jobRadar.defaultCountry': 'id',
        'app.jobRadar.defaultLocation': 'Indonesia',
      }),
    );

    const result = await adapter.fetchFeed({
      queryHint: 'Junior Data Analyst',
      locationHint: 'Jakarta',
    });

    expect(result.cached).toBe(false);
    expect(result.liveSourcesActive).toBe(true);
    expect(result.activeLiveProviders).toEqual(
      expect.arrayContaining(['JSearch (Google Jobs ID)', 'Remotive']),
    );

    // Check JSearch request params & headers
    const jsearchCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).includes('jsearch.p.rapidapi.com/search'),
    );
    expect(jsearchCall).toBeDefined();
    expect(String(jsearchCall?.[0])).toContain('country=id');
    expect(String(jsearchCall?.[0])).toContain('date_posted=week');
    expect(String(jsearchCall?.[0])).toContain('Junior+Data+Analyst+in+Jakarta');
    expect((jsearchCall?.[1] as RequestInit | undefined)?.headers).toEqual(
      expect.objectContaining({
        'x-rapidapi-key': 'valid_jsearch_test_key',
        'x-rapidapi-host': 'jsearch.p.rapidapi.com',
      }),
    );

    // First two entries are JSearch Google Jobs ID postings
    expect(result.jobs[0]?.id).toBe('jsearch-js-id-001');
    expect(result.jobs[0]?.sourceProvider).toBe('JobStreet');
    expect(result.jobs[0]?.location).toBe('Jakarta Selatan, DKI Jakarta, ID');
    expect(result.jobs[0]?.salaryRange).toContain('Rp');
    expect(result.jobs[0]?.salaryRange).toContain('8.000.000');
    expect(result.jobs[0]?.requiredSkills).toEqual(
      expect.arrayContaining(['SQL', 'Tableau', 'Python', 'PostgreSQL']),
    );

    expect(result.jobs[1]?.id).toBe('jsearch-js-id-002');
    expect(result.jobs[1]?.sourceProvider).toBe('Glints');
    expect(result.jobs[1]?.location).toContain('Remote');
    expect(result.jobs[1]?.salaryRange).toBe('Kompetitif (Google Jobs)');

    // Only live aggregator jobs are returned (JSearch Google Jobs ID ahead of Remotive global remote, zero curated dummies)
    const remotiveIdx = result.jobs.findIndex((j) => j.id === 'remotive-rem-99');
    expect(remotiveIdx).toBe(2);
    expect(result.jobs.every((j) => j.sourceTag === 'LIVE_AGGREGATOR')).toBe(true);
  });

  it('normalizes SerpApi Google Jobs payload accurately', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('serpapi.com/search.json')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs_results: [
              {
                job_id: 'serp-glints-1',
                title: 'Backend Engineer NestJS',
                company_name: 'PT Dompet Digital Karya',
                location: 'Jakarta Pusat, Indonesia',
                via: 'via Glints',
                description: 'Bangun REST API dengan TypeScript, NestJS, Redis, dan Docker.',
                apply_options: [
                  {
                    title: 'Glints',
                    link: 'https://glints.com/id/opportunities/jobs/dompet-digital-backend',
                  },
                ],
                detected_extensions: {
                  posted_at: '1 hari yang lalu',
                  schedule_type: 'Purnawaktu',
                  salary: 'Rp12.000.000 - Rp18.000.000',
                },
              },
            ],
          }),
        } as Response;
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({ jobs: [], data: [] }),
      } as Response;
    });

    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.directSourcesEnabled': false,
        'app.jobRadar.allowLiveInUnitTest': true,
        'app.jobRadar.serpapiApiKey': 'valid_serpapi_test_key',
        'app.jobRadar.defaultCountry': 'id',
        'app.jobRadar.defaultLocation': 'Indonesia',
      }),
    );

    const res = await adapter.fetchFeed({ queryHint: 'Backend Engineer' });

    const serpCall = fetchSpy.mock.calls.find(([u]) => String(u).includes('serpapi.com'));
    expect(String(serpCall?.[0])).toContain('engine=google_jobs');
    expect(String(serpCall?.[0])).toContain('gl=id');
    expect(String(serpCall?.[0])).toContain('hl=id');

    expect(res.activeLiveProviders).toContain('SerpApi (Google Jobs ID)');
    expect(res.jobs[0]).toEqual(
      expect.objectContaining({
        id: 'serpapi-serp-glints-1',
        jobTitle: 'Backend Engineer NestJS',
        companyName: 'PT Dompet Digital Karya',
        sourceProvider: 'Glints',
        sourceUrl: 'https://glints.com/id/opportunities/jobs/dompet-digital-backend',
        salaryRange: 'Rp12.000.000 - Rp18.000.000',
        employmentType: 'Purnawaktu',
        postedAt: '1 hari yang lalu',
        sourceTag: 'LIVE_AGGREGATOR',
      }),
    );
    expect(res.jobs[0]?.requiredSkills).toEqual(
      expect.arrayContaining(['TypeScript', 'NestJS', 'Redis', 'Docker', 'REST API']),
    );
  });

  it('caches per query+location hit cleanly and re-fetches only when forceRefresh=true', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('jsearch.p.rapidapi.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                job_id: 'cache-job-1',
                job_title: 'Data Analyst',
                employer_name: 'PT Data Cemerlang',
                job_publisher: 'LinkedIn',
                job_apply_link: 'https://linkedin.com/jobs/1',
                job_description: 'SQL and Python role.',
              },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ jobs: [], data: [] }),
      } as Response;
    });

    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.directSourcesEnabled': false,
        'app.jobRadar.allowLiveInUnitTest': true,
        'app.jobRadar.cacheTtlSeconds': 900,
        'app.jobRadar.jsearchApiKey': 'valid_jsearch_cache_key',
      }),
    );

    const first = await adapter.fetchFeed({
      queryHint: 'Data Analyst',
      locationHint: 'Jakarta',
    });
    expect(first.cached).toBe(false);
    const callCountAfterFirst = fetchSpy.mock.calls.length;
    expect(callCountAfterFirst).toBe(3); // JSearch + Remotive + Arbeitnow

    // Second call with same queryHint + locationHint uses cache (0 new fetch calls)
    const second = await adapter.fetchFeed({
      queryHint: 'data analyst',
      locationHint: 'jakarta',
    });
    expect(second.cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(callCountAfterFirst);

    // Explicit forceRefresh=true bypasses cache and fetches again
    const third = await adapter.fetchFeed({
      forceRefresh: true,
      queryHint: 'Data Analyst',
      locationHint: 'Jakarta',
    });
    expect(third.cached).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(callCountAfterFirst * 2);
  });

  it('runs all 4 direct Indonesia providers with 0 API keys, deduplicates cross-provider duplicates, and tolerates partial 403/timeout failures', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);

      if (url.includes('id.jobstreet.com/api/jobsearch/v5/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: 'js-1',
                title: 'Junior Data Analyst',
                advertiser: { description: 'Bank Arunika ID' },
                locations: [{ label: 'Jakarta' }],
                teaser: 'SQL and Python analytics.',
              },
            ],
          }),
        } as Response;
      }

      // Simulasikan Glints terkena Cloudflare challenge HTTP 403
      if (url.includes('glints.com/api/v2-alc/graphql')) {
        return { ok: false, status: 403 } as Response;
      }

      if (url.includes('kalibrr.com/kjs/job_board/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs: [
              {
                // Duplikat companyName::jobTitle yang sama dengan JobStreet di atas (harus dideduplikasi)
                id: 'kal-dup',
                name: 'Junior Data Analyst',
                company: { name: 'Bank Arunika ID' },
                description: 'Duplicate listing from Kalibrr.',
              },
              {
                id: 'kal-2',
                name: 'Data Engineer',
                company: { name: 'PT Logistik Nusantara' },
                description: 'Python ETL & PostgreSQL.',
              },
            ],
          }),
        } as Response;
      }

      if (url === 'https://www.techinasia.com/jobs/search') {
        return {
          ok: true,
          status: 200,
          text: async () =>
            '<script src="https://static.techinasia.com/assets/v5/app.1234abcd.js"></script>',
        } as Response;
      }

      if (url === 'https://static.techinasia.com/assets/v5/app.1234abcd.js') {
        return {
          ok: true,
          status: 200,
          text: async () => 'appId:"TIAID1234",apiKey:"abcdef1234567890abcdef1234567890"',
        } as Response;
      }

      if (url.includes('tiaid1234-dsn.algolia.net')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              {
                hits: [
                  {
                    id: 'tia-9',
                    position_name: 'BI Engineer',
                    company: '{"name":"Startup Fintech ID"}',
                    description: 'Tableau and SQL.',
                  },
                ],
              },
            ],
          }),
        } as Response;
      }

      if (url.includes('remotive.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs: [
              {
                id: 'rem-1',
                title: 'Global Remote Engineer',
                company_name: 'Remote World Inc',
                description: 'TypeScript',
              },
            ],
          }),
        } as Response;
      }

      return { ok: true, status: 200, json: async () => ({ data: [] }) } as Response;
    });

    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.directSourcesEnabled': true,
        'app.jobRadar.allowLiveInUnitTest': true,
        'app.jobRadar.jsearchApiKey': '   ',
        'app.jobRadar.serpapiApiKey': 'your_serpapi_api_key_here',
      }),
    );

    const res = await adapter.fetchFeed({ queryHint: 'Data Analyst', locationHint: 'Jakarta' });

    expect(res.liveSourcesActive).toBe(true);
    expect(res.activeLiveProviders).toEqual(
      expect.arrayContaining([
        'JobStreet (Direct)',
        'Kalibrr (Direct)',
        'Tech in Asia (Direct)',
        'Remotive',
      ]),
    );
    expect(res.activeLiveProviders).not.toContain('Glints (Direct)');

    // 4 unique jobs: JobStreet js-1, Kalibrr kal-2 (kal-dup deduplicated), TIA tia-9, Remotive rem-1
    expect(res.jobs).toHaveLength(4);
    expect(res.jobs.map((j) => j.id)).toEqual([
      'jobstreet-js-1',
      'kalibrr-kal-2',
      'tia-tia-9',
      'remotive-rem-1',
    ]);
  });

  it('filters out stale and expired Google Jobs entries via liveness check while retaining active and Cloudflare-unverified postings', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('serpapi.com/search.json')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jobs_results: [
              {
                job_id: 'serp-stale',
                title: 'Old Analyst',
                company_name: 'PT Lama',
                via: 'via Glints',
                apply_options: [
                  { title: 'Glints', link: 'https://glints.com/id/opportunities/jobs/old' },
                ],
                detected_extensions: { posted_at: '2 bulan yang lalu' },
                description: 'Old SQL role.',
              },
              {
                job_id: 'serp-closed',
                title: 'IT Data Analyst',
                company_name: 'Entrust Digital',
                via: 'via Glints',
                apply_options: [
                  { title: 'Glints', link: 'https://glints.com/id/opportunities/jobs/closed' },
                ],
                detected_extensions: { posted_at: '3 hari yang lalu' },
                description: 'Data analyst role.',
              },
              {
                job_id: 'serp-active',
                title: 'Product Data Analyst',
                company_name: 'PT Terbuka Maju',
                via: 'via LinkedIn',
                apply_options: [
                  { title: 'LinkedIn', link: 'https://www.linkedin.com/jobs/view/open-1' },
                ],
                detected_extensions: { posted_at: '2 hari yang lalu' },
                description: 'Open SQL Python Tableau role.',
              },
              {
                job_id: 'serp-cf',
                title: 'BI Analyst',
                company_name: 'PT Cloudflare Portal',
                via: 'via Glassdoor',
                apply_options: [
                  { title: 'Glassdoor', link: 'https://www.glassdoor.com/job-listing/cf-1' },
                ],
                detected_extensions: { posted_at: '1 hari yang lalu' },
                description: 'BI role with Tableau.',
              },
            ],
          }),
        } as Response;
      }

      if (url === 'https://glints.com/id/opportunities/jobs/closed') {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          text: async () => '<html><body>Lowongan ini telah ditutup</body></html>',
        } as Response;
      }

      if (url === 'https://www.linkedin.com/jobs/view/open-1') {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          text: async () => '<html><body><h1>Product Data Analyst</h1>Apply now</body></html>',
        } as Response;
      }

      if (url === 'https://www.glassdoor.com/job-listing/cf-1') {
        return {
          ok: false,
          status: 403,
          headers: new Headers({ 'cf-mitigated': 'challenge' }),
        } as Response;
      }

      return { ok: true, status: 200, json: async () => ({ jobs: [], data: [] }) } as Response;
    });

    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.directSourcesEnabled': false,
        'app.jobRadar.allowLiveInUnitTest': true,
        'app.jobRadar.allowLivenessInUnitTest': true,
        'app.jobRadar.livenessLookupFn': async () => ['93.184.216.34'],
        'app.jobRadar.serpapiApiKey': 'valid_serpapi_liveness_key',
      }),
    );

    const res = await adapter.fetchFeed({ queryHint: 'Data Analyst', locationHint: 'Jakarta' });

    expect(res.staleFilteredCount).toBe(1);
    expect(res.expiredFilteredCount).toBe(1);
    expect(res.jobs.map((j) => j.id)).toEqual(['serpapi-serp-active', 'serpapi-serp-cf']);
    expect(res.jobs[0]?.livenessStatus).toBe('ACTIVE');
    expect(res.jobs[1]?.livenessStatus).toBe('UNVERIFIED');
  });

  it('falls back gracefully to empty list without throwing on HTTP 429 or timeout', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('jsearch.p.rapidapi.com')) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ message: 'Too many requests' }),
        } as Response;
      }
      throw new Error('Request timed out');
    });

    const adapter = new JobRadarFeedAdapter(
      createConfigServiceMock({
        'app.jobRadar.liveEnabled': true,
        'app.jobRadar.allowLiveInUnitTest': true,
        'app.jobRadar.jsearchApiKey': 'valid_jsearch_rate_limited',
        'app.jobRadar.serpapiApiKey': 'valid_serpapi_timeout',
      }),
    );

    const res = await adapter.fetchFeed({ queryHint: 'Frontend' });

    expect(res.liveSourcesActive).toBe(false);
    expect(res.activeLiveProviders).toEqual([]);
    expect(res.jobs).toEqual([]);
  });
});
