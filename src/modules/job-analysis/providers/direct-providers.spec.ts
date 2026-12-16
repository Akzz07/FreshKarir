import { assertAllowedHttpsUrl, isShortenerHost, safeEncodeSegment } from './radar-provider.utils';
import { JobStreetDirectProvider } from './jobstreet-direct.provider';
import { GlintsDirectProvider } from './glints-direct.provider';
import { KalibrrDirectProvider } from './kalibrr-direct.provider';
import { TechInAsiaDirectProvider } from './techinasia-direct.provider';

describe('Radar Provider SSRF Helpers & 4 Direct Indonesia Providers', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('radar-provider.utils', () => {
    it('assertAllowedHttpsUrl enforces HTTPS, host allowlist, default port, and no credentials', () => {
      const allowed = new Set(['id.jobstreet.com', 'glints.com']);

      expect(assertAllowedHttpsUrl('https://id.jobstreet.com/api/v5/search?q=sql', allowed)).toBe(
        'https://id.jobstreet.com/api/v5/search?q=sql',
      );
      expect(() => assertAllowedHttpsUrl('http://id.jobstreet.com/api', allowed)).toThrow(
        /Disallowed URL protocol/,
      );
      expect(() =>
        assertAllowedHttpsUrl('https://user:pass@id.jobstreet.com/api', allowed),
      ).toThrow(/embedded credentials/);
      expect(() => assertAllowedHttpsUrl('https://id.jobstreet.com:8443/api', allowed)).toThrow(
        /Disallowed port/,
      );
      expect(() => assertAllowedHttpsUrl('https://evil.attacker.com/api', allowed)).toThrow(
        /Disallowed hostname/,
      );
      expect(() => assertAllowedHttpsUrl('not-a-valid-url', allowed)).toThrow(/SSRF policy/);
    });

    it('safeEncodeSegment blocks path traversal, query/hash chars, and lone surrogates', () => {
      expect(safeEncodeSegment('job-123_abc')).toBe('job-123_abc');
      expect(safeEncodeSegment(987654)).toBe('987654');
      expect(safeEncodeSegment('../etc/passwd')).toBeNull();
      expect(safeEncodeSegment('a/b')).toBeNull();
      expect(safeEncodeSegment('id?inject=1')).toBeNull();
      expect(safeEncodeSegment('id#frag')).toBeNull();
      expect(safeEncodeSegment('   ')).toBeNull();
      expect(safeEncodeSegment(null)).toBeNull();
      expect(safeEncodeSegment('\uD800')).toBeNull();
    });

    it('isShortenerHost detects shortener domains and unsafe protocols', () => {
      expect(isShortenerHost('https://bit.ly/3xyz')).toBe(true);
      expect(isShortenerHost('https://lnkd.in/abc')).toBe(true);
      expect(isShortenerHost('https://s.id/job')).toBe(true);
      expect(isShortenerHost('https://www.t.co/123')).toBe(true);
      expect(isShortenerHost('http://careers.arunika.co.id/job')).toBe(false);
      expect(isShortenerHost('https://careers.arunika.co.id/jobs/1')).toBe(false);
      expect(isShortenerHost('javascript:alert(1)')).toBe(true);
    });
  });

  describe('JobStreetDirectProvider', () => {
    it('normalizes SEEK v5 payload, falls back without where when city search returns 0, and rejects redirects', async () => {
      const provider = new JobStreetDirectProvider();
      const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('where=Bandung')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ data: [] }),
          } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              {
                id: '88123456',
                title: 'Junior Data Analyst',
                teaser: 'Mengolah laporan dengan Python, SQL, dan Tableau.',
                advertiser: { description: 'PT Analitika Mandiri' },
                locations: [{ label: 'Jakarta Selatan' }],
                workArrangements: { data: [{ label: { text: 'Hybrid' } }] },
                salaryLabel: 'Rp7.500.000 – Rp10.000.000 per month',
                workTypes: ['Full time'],
                listingDateDisplay: '1 hari lalu',
              },
              {
                id: '../bad-id',
                title: 'Should Be Skipped',
              },
            ],
          }),
        } as Response;
      });

      const jobs = await provider.fetchJobs('Data Analyst', 'Bandung');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect((fetchSpy.mock.calls[0]?.[1] as RequestInit)?.redirect).toBe('error');
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toEqual(
        expect.objectContaining({
          id: 'jobstreet-88123456',
          jobTitle: 'Junior Data Analyst',
          companyName: 'PT Analitika Mandiri',
          sourceProvider: 'JobStreet',
          sourceUrl: 'https://id.jobstreet.com/id/job/88123456',
          location: 'Jakarta Selatan · Hybrid',
          salaryRange: 'Rp7.500.000 – Rp10.000.000 per month',
          employmentType: 'Full time',
          postedAt: '1 hari lalu',
        }),
      );
      expect(jobs[0]?.requiredSkills).toEqual(expect.arrayContaining(['Python', 'SQL', 'Tableau']));
    });

    it('returns empty array without throwing on HTTP 403 or timeout', async () => {
      const provider = new JobStreetDirectProvider();
      jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 403,
      } as Response);

      await expect(provider.fetchJobs('Backend')).resolves.toEqual([]);
    });
  });

  describe('GlintsDirectProvider', () => {
    it('normalizes GraphQL searchJobsV3 response cleanly', async () => {
      const provider = new GlintsDirectProvider();
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            searchJobsV3: {
              jobsInPage: [
                {
                  id: 'gl-9988',
                  title: 'Backend Engineer',
                  type: 'FULL_TIME',
                  workArrangementOption: 'REMOTE',
                  updatedAt: '2026-12-13T10:00:00Z',
                  company: { name: 'PT Karya Digital ID' },
                  city: { name: 'Jakarta' },
                  country: { name: 'Indonesia' },
                  category: { name: 'Software Engineering' },
                  salaries: [{ minAmount: 10000000, maxAmount: 15000000, CurrencyCode: 'IDR' }],
                  skills: [{ skill: { name: 'NestJS' } }, { skill: { name: 'PostgreSQL' } }],
                },
              ],
            },
          },
        }),
      } as Response);

      const jobs = await provider.fetchJobs('Backend Engineer', 'Jakarta');

      expect((fetchSpy.mock.calls[0]?.[1] as RequestInit)?.redirect).toBe('error');
      expect((fetchSpy.mock.calls[0]?.[1] as RequestInit)?.method).toBe('POST');
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toEqual(
        expect.objectContaining({
          id: 'glints-gl-9988',
          jobTitle: 'Backend Engineer',
          companyName: 'PT Karya Digital ID',
          sourceProvider: 'Glints',
          sourceUrl: 'https://glints.com/id/opportunities/jobs/gl-9988',
          location: 'Jakarta, Indonesia · Remote',
        }),
      );
      expect(jobs[0]?.salaryRange).toContain('Rp10.000.000');
      expect(jobs[0]?.requiredSkills).toEqual(expect.arrayContaining(['NestJS', 'PostgreSQL']));
    });

    it('gracefully handles Cloudflare HTTP 403 challenge by returning empty array', async () => {
      const provider = new GlintsDirectProvider();
      jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 403,
      } as Response);

      await expect(provider.fetchJobs('Data Analyst')).resolves.toEqual([]);
    });
  });

  describe('KalibrrDirectProvider', () => {
    it('normalizes public JSON search, skips unsafe redirect links, and omits empty slug', async () => {
      const provider = new KalibrrDirectProvider();
      jest.spyOn(global, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          jobs: [
            {
              id: 55101,
              name: 'Fullstack TypeScript Engineer',
              slug: '',
              company: { name: 'Sinar FinTech' },
              google_location: {
                address_components: { city: 'Jakarta Selatan', country: 'Indonesia' },
              },
              is_work_from_home: true,
              tenure: 'Full-time',
              base_salary: 9000000,
              maximum_salary: 14000000,
              salary_currency: 'IDR',
              description: '<p>Mengembangkan aplikasi web dengan <b>React</b> & Next.js.</p>',
              qualifications: '<ul><li>Menguasai TypeScript & Docker</li></ul>',
              apply_redirect_url: 'https://bit.ly/suspicious-shortener',
              created_at: '2026-12-10T04:00:00Z',
            },
            {
              id: '../traversal',
              name: 'Bad Row',
            },
          ],
        }),
      } as Response);

      const jobs = await provider.fetchJobs('TypeScript');

      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toEqual(
        expect.objectContaining({
          id: 'kalibrr-55101',
          jobTitle: 'Fullstack TypeScript Engineer',
          companyName: 'Sinar FinTech',
          sourceProvider: 'Kalibrr',
          sourceUrl: 'https://www.kalibrr.com/c/-/jobs/55101',
          location: 'Jakarta Selatan, Indonesia · Remote',
        }),
      );
      expect(jobs[0]?.requiredSkills).toEqual(
        expect.arrayContaining(['TypeScript', 'React', 'Next.js', 'Docker']),
      );
    });
  });

  describe('TechInAsiaDirectProvider', () => {
    it('discovers Algolia credentials cleanly, parses stringified company JSON, and ignores shared/shortener external links', async () => {
      const provider = new TechInAsiaDirectProvider();
      const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
        const url = String(input);

        if (url === 'https://www.techinasia.com/jobs/search') {
          return {
            ok: true,
            status: 200,
            text: async () =>
              '<html><script src="https://static.techinasia.com/assets/v5/app.a1b2c3d4.js"></script></html>',
          } as Response;
        }

        if (url === 'https://static.techinasia.com/assets/v5/app.a1b2c3d4.js') {
          return {
            ok: true,
            status: 200,
            text: async () =>
              'var cfg={algoliaApplicationId:"ABCD1234EF",algoliaApiKey:"1234567890abcdef1234567890abcdef"};',
          } as Response;
        }

        if (url.includes('abcd1234ef-dsn.algolia.net')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  hits: [
                    {
                      id: 'tia-1',
                      position_name: 'Product Data Analyst',
                      company: '{"name":"Startup Analitik Nusantara"}',
                      city: { name: 'Jakarta' },
                      country: { name: 'Indonesia' },
                      external_link: 'https://careers.startup.co.id/unique-job-1',
                      description: 'SQL, Python, dan BigQuery untuk pertumbuhan pengguna.',
                      published_at: '2026-12-13',
                    },
                    {
                      id: 'tia-2',
                      position_name: 'Backend Engineer Go',
                      company: { name: 'Shared ATS Co' },
                      external_link: 'https://ats.shared.example/portal',
                      description: 'Golang & PostgreSQL.',
                    },
                    {
                      id: 'tia-3',
                      position_name: 'Frontend Engineer',
                      company: { name: 'Shared ATS Co' },
                      external_link: 'https://ats.shared.example/portal',
                      description: 'React & Tailwind CSS.',
                    },
                    {
                      id: 'tia-4',
                      position_name: 'QA Engineer',
                      company_name: 'Shortener Corp',
                      external_link: 'https://bit.ly/bad-short-link',
                      description: 'Playwright automation.',
                    },
                  ],
                },
              ],
            }),
          } as Response;
        }

        return { ok: false, status: 404 } as Response;
      });

      const jobs = await provider.fetchJobs('Data');

      expect(jobs).toHaveLength(4);
      expect(jobs[0]).toEqual(
        expect.objectContaining({
          id: 'tia-tia-1',
          jobTitle: 'Product Data Analyst',
          companyName: 'Startup Analitik Nusantara',
          sourceProvider: 'Tech in Asia',
          sourceUrl: 'https://careers.startup.co.id/unique-job-1',
          location: 'Jakarta, Indonesia',
        }),
      );
      // Shared external link used by both tia-2 and tia-3 must fall back to Tech in Asia URL
      expect(jobs[1]?.sourceUrl).toBe('https://www.techinasia.com/jobs/tia-2');
      expect(jobs[2]?.sourceUrl).toBe('https://www.techinasia.com/jobs/tia-3');
      // Shortener link on tia-4 must fall back to Tech in Asia URL
      expect(jobs[3]?.sourceUrl).toBe('https://www.techinasia.com/jobs/tia-4');

      // Second call uses cached Algolia credentials (no extra HTML/JS fetches, only 1 Algolia POST)
      await provider.fetchJobs('Backend');
      const htmlCalls = fetchSpy.mock.calls.filter(([u]) => String(u).includes('/jobs/search'));
      expect(htmlCalls).toHaveLength(1);
    });

    it('prefers adjacent Algolia {apiKey, appId} object pair over unrelated earlier apiKey in minified bundles and ignores boolean salary flags', async () => {
      const provider = new TechInAsiaDirectProvider();
      jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url === 'https://www.techinasia.com/jobs/search') {
          return {
            ok: true,
            status: 200,
            text: async () =>
              '<script src="https://static.techinasia.com/assets/v5/app.deadbeef.js"></script>',
          } as Response;
        }
        if (url === 'https://static.techinasia.com/assets/v5/app.deadbeef.js') {
          return {
            ok: true,
            status: 200,
            text: async () =>
              'const otherSdk={apiKey:"UNRELATED_EARLIER_KEY_1234567890"};const searchCfg={apiKey:"REAL_ALGOLIA_KEY_9876543210abcdef",appId:"TIA99APP"};',
          } as Response;
        }
        if (url.includes('tia99app-dsn.algolia.net')) {
          expect(url).toContain('x-algolia-api-key=REAL_ALGOLIA_KEY_9876543210abcdef');
          return {
            ok: true,
            status: 200,
            json: async () => ({
              results: [
                {
                  hits: [
                    {
                      id: 'tia-flag-1',
                      title: 'Data Engineer',
                      company: { name: 'Kumparan' },
                      city: { name: 'Jakarta', country_name: 'Indonesia' },
                      job_type: { id: 'jt-1', name: 'Full-time' },
                      work_arrangement: 'on-site',
                      is_remote: 0,
                      salary_min: 1,
                      salary_max: 1,
                      description: 'SQL & Python data pipelines.',
                    },
                  ],
                },
              ],
            }),
          } as Response;
        }
        return { ok: false, status: 404 } as Response;
      });

      const jobs = await provider.fetchJobs('Data Engineer');
      expect(jobs).toHaveLength(1);
      expect(jobs[0]?.location).toBe('Jakarta, Indonesia');
      expect(jobs[0]?.salaryRange).toBe('Kompetitif (Tech in Asia)');
    });

    it('returns empty array gracefully on network failure', async () => {
      const provider = new TechInAsiaDirectProvider();
      jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Network down'));

      await expect(provider.fetchJobs('Data')).resolves.toEqual([]);
    });
  });
});
