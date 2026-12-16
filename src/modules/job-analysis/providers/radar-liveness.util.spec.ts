import {
  assertSafePublicPostingUrl,
  clearLivenessCache,
  detectExpiredReasonFromText,
  isBlockedHostname,
  isPrivateOrReservedIp,
  isStalePostedAt,
  verifyPostingLiveness,
} from './radar-liveness.util';

describe('Radar Liveness Checker & Freshness Guard', () => {
  const publicLookup = async (): Promise<string[]> => ['93.184.216.34'];

  beforeEach(() => {
    clearLivenessCache();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('isStalePostedAt', () => {
    it('flags old multi-week/month/year postings as stale while keeping recent ones fresh', () => {
      const now = Date.parse('2026-12-14T12:00:00Z');

      expect(isStalePostedAt('2 bulan yang lalu', now)).toBe(true);
      expect(isStalePostedAt('1 month ago', now)).toBe(true);
      expect(isStalePostedAt('30+ hari yang lalu', now)).toBe(true);
      expect(isStalePostedAt('over a month ago', now)).toBe(true);
      expect(isStalePostedAt('25 days ago', now)).toBe(true);
      expect(isStalePostedAt('2026-10-01', now)).toBe(true);

      expect(isStalePostedAt('2 jam yang lalu', now)).toBe(false);
      expect(isStalePostedAt('5 hari yang lalu', now)).toBe(false);
      expect(isStalePostedAt('14 days ago', now)).toBe(false);
      expect(isStalePostedAt('2026-12-10', now)).toBe(false);
      expect(isStalePostedAt(undefined, now)).toBe(false);
    });
  });

  describe('detectExpiredReasonFromText', () => {
    it('detects Indonesian (Glints) and English (Glassdoor) closed job banners accurately', () => {
      expect(
        detectExpiredReasonFromText(
          '<div><h1>IT Data Analyst</h1><p>Lowongan ini telah ditutup</p></div>',
        ),
      ).toMatch(/Glints|ditutup/i);

      expect(
        detectExpiredReasonFromText(
          '<div>Unfortunately, this job has recently been taken offline.</div>',
        ),
      ).toMatch(/Glassdoor|offline/i);

      expect(detectExpiredReasonFromText('<p>This job is no longer available</p>')).not.toBeNull();
      expect(detectExpiredReasonFromText('<p>This role is closed.</p>')).not.toBeNull();
      expect(
        detectExpiredReasonFromText('<p>Pendaftaran lowongan telah ditutup</p>'),
      ).not.toBeNull();

      // Guard false positive: compound-adjective & open copy
      expect(
        detectExpiredReasonFromText(
          '<p>This role is closed-loop control engineering for robotics systems.</p>',
        ),
      ).toBeNull();
      expect(
        detectExpiredReasonFromText('<p>Apply now for Junior Data Analyst at Jakarta.</p>'),
      ).toBeNull();
    });
  });

  describe('SSRF Guard (assertSafePublicPostingUrl / isPrivateOrReservedIp)', () => {
    it('blocks private IPv4/IPv6, loopback, metadata, internal hostnames, and DNS rebinding', async () => {
      expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('10.12.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('172.16.5.1')).toBe(true);
      expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
      expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
      expect(isPrivateOrReservedIp('::1')).toBe(true);
      expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
      expect(isPrivateOrReservedIp('::ffff:7f00:1')).toBe(true);
      expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
      expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

      expect(isBlockedHostname('localhost')).toBe(true);
      expect(isBlockedHostname('postgres')).toBe(true);
      expect(isBlockedHostname('metadata.google.internal')).toBe(true);
      expect(isBlockedHostname('www.kalibrr.com')).toBe(false);

      await expect(
        assertSafePublicPostingUrl('http://127.0.0.1/admin', publicLookup),
      ).rejects.toThrow();
      await expect(
        assertSafePublicPostingUrl('http://169.254.169.254/latest/meta-data', publicLookup),
      ).rejects.toThrow();
      await expect(
        assertSafePublicPostingUrl('https://[::ffff:127.0.0.1]/jobs', publicLookup),
      ).rejects.toThrow();
      await expect(
        assertSafePublicPostingUrl('https://rebind.attacker.example/job', async () => ['10.0.0.8']),
      ).rejects.toThrow(/IP privat/);

      await expect(
        assertSafePublicPostingUrl('https://www.kalibrr.com/jobs/123', publicLookup),
      ).resolves.toBe('https://www.kalibrr.com/jobs/123');
    });
  });

  describe('verifyPostingLiveness', () => {
    it('returns EXPIRED on HTTP 404/410 and on Glints/Glassdoor closed page copy', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce({
          ok: false,
          status: 404,
          headers: new Headers(),
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers(),
          text: async () => '<html><body>Lowongan ini telah ditutup</body></html>',
        } as Response)
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          headers: new Headers(),
          text: async () =>
            '<html><body>Unfortunately, this job has recently been taken offline.</body></html>',
        } as Response);

      const res404 = await verifyPostingLiveness('https://www.kalibrr.com/jobs/gone', {
        skipCache: true,
        lookupFn: publicLookup,
      });
      expect(res404.status).toBe('EXPIRED');

      const resGlints = await verifyPostingLiveness(
        'https://glints.com/id/opportunities/jobs/closed-1',
        {
          skipCache: true,
          lookupFn: publicLookup,
        },
      );
      expect(resGlints.status).toBe('EXPIRED');
      expect(resGlints.reason).toMatch(/Glints/i);

      const resGlassdoor = await verifyPostingLiveness(
        'https://www.glassdoor.com/job-listing/closed-2',
        { skipCache: true, lookupFn: publicLookup },
      );
      expect(resGlassdoor.status).toBe('EXPIRED');
      expect(resGlassdoor.reason).toMatch(/Glassdoor|offline/i);
    });

    it('returns UNVERIFIED on Cloudflare HTTP 403 challenge and blocks unsafe redirect to loopback', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          headers: new Headers({ 'cf-mitigated': 'challenge' }),
        } as Response)
        .mockResolvedValueOnce({
          ok: false,
          status: 302,
          headers: new Headers({ location: 'http://127.0.0.1:3000/internal' }),
        } as Response);

      const cfRes = await verifyPostingLiveness('https://glints.com/id/opportunities/jobs/cf-1', {
        skipCache: true,
        lookupFn: publicLookup,
      });
      expect(cfRes.status).toBe('UNVERIFIED');

      const redirRes = await verifyPostingLiveness('https://evil.redirect.example/job/1', {
        skipCache: true,
        lookupFn: publicLookup,
      });
      expect(redirRes.status).toBe('UNVERIFIED');
      expect(redirRes.reason).toMatch(/Port URL tidak diizinkan|terlarang|privat|internal/i);
    });

    it('returns ACTIVE for valid live posting and caches result for repeated checks', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () =>
          '<html><body><h1>Data Analyst</h1><button>Lamar Sekarang</button></body></html>',
      } as Response);

      const first = await verifyPostingLiveness('https://www.techinasia.com/jobs/live-123', {
        lookupFn: publicLookup,
      });
      const second = await verifyPostingLiveness('https://www.techinasia.com/jobs/live-123', {
        lookupFn: publicLookup,
      });

      expect(first.status).toBe('ACTIVE');
      expect(second.status).toBe('ACTIVE');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });
});
