import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { JobAnalysisService } from './job-analysis.service';
import { JobRadarFeedAdapter } from './job-radar-feed.adapter';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiOrchestratorService } from '../ai/services/ai-orchestrator.service';
import { CareerProfileService } from '../career-profile/career-profile.service';
import { MatchDecision, ConfidenceTier, LegitimacySignal } from '@prisma/client';

describe('JobAnalysisService', () => {
  let service: JobAnalysisService;
  let feedAdapter: JobRadarFeedAdapter;

  const mockPrismaService = {
    jobDescription: {
      upsert: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    jobAnalysisEvaluation: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const mockAiOrchestrator = {
    executeTask: jest.fn(),
  };

  const mockCareerProfileService = {
    getProfile: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JobAnalysisService,
        JobRadarFeedAdapter,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AiOrchestratorService, useValue: mockAiOrchestrator },
        { provide: CareerProfileService, useValue: mockCareerProfileService },
      ],
    }).compile();

    service = module.get<JobAnalysisService>(JobAnalysisService);
    feedAdapter = module.get<JobRadarFeedAdapter>(JobRadarFeedAdapter);
    jest.clearAllMocks();
    mockPrismaService.jobDescription.findMany.mockResolvedValue([]);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('analyzeJob (5D Evaluation & 3 Credits Consumption)', () => {
    it('should ingest job, gather candidate facts from Story Vault, and produce 5D match', async () => {
      mockPrismaService.jobDescription.upsert.mockResolvedValue({
        id: 'job-1',
        jobTitle: 'Senior Backend Engineer',
        companyName: 'Tech Titan',
      });

      mockCareerProfileService.getProfile.mockResolvedValue({
        headline: 'Senior Backend Engineer with 5 YoE',
        skills: [{ name: 'TypeScript' }, { name: 'PostgreSQL' }],
        workExperiences: [{ companyName: 'Company A', jobTitle: 'Backend Engineer' }],
        starStories: [
          {
            title: 'Scaled Payment Gateway',
            situation: 'High traffic',
            action: 'Optimized queries',
            result: 'Reduced latency by 40%',
            verifiedMetrics: [{ label: 'Latency', value: '-40%' }],
          },
        ],
      });

      mockAiOrchestrator.executeTask.mockResolvedValue({
        data: {
          cvMatchScore: 4.8,
          targetRoleScore: 4.5,
          marketCompensationScore: 4.2,
          cultureGrowthScore: 4.5,
          finalDecision: 'STRONG_APPLY',
          confidenceTier: 'HIGH',
          skillsMatchPercentage: 90.0,
          experienceMatchPercentage: 85.0,
          educationMatchPercentage: 85.0,
          legitimacySignal: 'ACTIVE',
          ghostJobRiskLevel: 'LOW',
          recommendations: 'Excellent fit for core backend systems',
        },
        latencyMs: 150,
      });

      mockPrismaService.jobAnalysisEvaluation.create.mockResolvedValue({
        id: 'eval-1',
        globalScore: 4.5,
        finalDecision: MatchDecision.STRONG_APPLY,
        confidence: ConfidenceTier.HIGH,
        postingLegitimacySignal: LegitimacySignal.ACTIVE,
      });

      const result = await service.analyzeJob('user-1', {
        jobTitle: 'Senior Backend Engineer',
        companyName: 'Tech Titan',
        rawDescription:
          'We are seeking a senior backend engineer proficient in NestJS and PostgreSQL.',
        idempotencyKey: 'idemp-job-1',
      });

      expect(result.id).toBe('eval-1');
      expect(result.finalDecision).toBe(MatchDecision.STRONG_APPLY);
      expect(mockAiOrchestrator.executeTask).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          taskType: 'JOB_ANALYSIS',
          idempotencyKey: 'idemp-job-1',
        }),
      );
    });
  });

  describe('getEvaluation', () => {
    it('should throw NotFoundException if evaluation not found', async () => {
      mockPrismaService.jobAnalysisEvaluation.findFirst.mockResolvedValue(null);

      await expect(service.getEvaluation('user-1', 'nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return evaluation when found', async () => {
      const mockEval = { id: 'eval-1', userId: 'user-1', globalScore: 4.2 };
      mockPrismaService.jobAnalysisEvaluation.findFirst.mockResolvedValue(mockEval);

      const result = await service.getEvaluation('user-1', 'eval-1');
      expect(result).toEqual(mockEval);
    });
  });

  describe('getJobRadarFeed (Dynamic Multi-Source Profile-Aware Radar)', () => {
    it('should rank Data Analyst roles first for Data Analyst profile and Backend roles first for Backend profile', async () => {
      mockPrismaService.jobDescription.findMany.mockResolvedValue([
        {
          id: 'jd-be-1',
          jobTitle: 'Backend Engineer (NestJS / TypeScript)',
          companyName: 'Karsa FinTech Indonesia',
          sourceUrl: 'https://glints.com/id/opportunities/jobs/karsa-fintech-backend',
          location: 'Jakarta Selatan',
          isRemote: false,
          salaryRawText: 'Rp11.000.000 - Rp16.000.000',
          employmentType: 'Full-time',
          rawDescription:
            'Merancang layanan backend ledger dengan TypeScript, NestJS, PostgreSQL, Redis, Docker, dan REST API.',
          createdAt: new Date('2026-12-12T08:00:00Z'),
        },
        {
          id: 'jd-data-1',
          jobTitle: 'Junior Data Analyst',
          companyName: 'Analitik Nusantara',
          sourceUrl: 'https://www.jobstreet.co.id/job/junior-data-analyst',
          location: 'Jakarta Selatan',
          isRemote: false,
          salaryRawText: 'Rp7.000.000 - Rp9.000.000',
          employmentType: 'Full-time',
          rawDescription:
            'Fokus pekerjaan meliputi otomasi laporan mingguan SQL, Python, Tableau, PostgreSQL, Excel Pivot, dan Statistika.',
          createdAt: new Date('2026-12-12T09:00:00Z'),
        },
      ]);

      mockCareerProfileService.getProfile.mockResolvedValueOnce({
        headline: 'Junior Data Analyst',
        locationCity: 'Jakarta',
        desiredRoles: ['Junior Data Analyst', 'Business Intelligence Analyst'],
        skills: [
          { name: 'SQL (PostgreSQL, MySQL)' },
          { name: 'Python (Pandas)' },
          { name: 'Tableau' },
          { name: 'Excel Pivot' },
          { name: 'Statistika' },
        ],
        workExperiences: [
          {
            companyName: 'PT Lintas Data Nusantara',
            jobTitle: 'Data Analyst Intern',
            description: 'Otomasi Python, SQL, Tableau',
            skillsUsed: ['Python', 'SQL', 'Tableau'],
          },
        ],
        starStories: [{ title: 'Otomasi laporan', action: 'Python', result: '40% lebih cepat' }],
      });

      const dataFeed = await service.getJobRadarFeed('user-data');
      expect(dataFeed.candidateAnchor.profileHasSkills).toBe(true);
      expect(dataFeed.radarMeta.totalAvailable).toBe(2);
      expect(dataFeed.jobs[0]?.jobTitle).toBe('Junior Data Analyst');
      expect(dataFeed.jobs[0]?.matchedSkills).toEqual(
        expect.arrayContaining(['SQL', 'Python', 'Tableau']),
      );

      mockCareerProfileService.getProfile.mockResolvedValueOnce({
        headline: 'Backend Engineer',
        locationCity: 'Jakarta',
        desiredRoles: ['Backend Engineer', 'Software Engineer'],
        skills: [
          { name: 'TypeScript' },
          { name: 'NestJS' },
          { name: 'PostgreSQL' },
          { name: 'Redis' },
          { name: 'Docker' },
          { name: 'REST API' },
        ],
        workExperiences: [
          {
            companyName: 'Tech Unicorn Indonesia',
            jobTitle: 'Backend Engineer',
            description: 'Scaled microservices with NestJS and PostgreSQL',
            skillsUsed: ['TypeScript', 'NestJS', 'PostgreSQL', 'Redis'],
          },
        ],
        starStories: [{ title: 'Payment Ledger', action: 'NestJS', result: 'Zero discrepancy' }],
      });

      const backendFeed = await service.getJobRadarFeed('user-backend');
      const backendTopJob = backendFeed.jobs[0];
      expect(backendTopJob?.jobTitle).toContain('Backend');
      expect(backendTopJob?.matchedSkills).toEqual(
        expect.arrayContaining(['TypeScript', 'NestJS', 'PostgreSQL', 'Redis']),
      );
      expect(backendFeed.jobs[0]?.jobTitle).not.toBe('Junior Data Analyst');
    });

    it('should filter radar feed by q and provider cleanly and stay safe offline', async () => {
      mockCareerProfileService.getProfile.mockResolvedValue({
        headline: null,
        locationCity: null,
        desiredRoles: [],
        skills: [],
        workExperiences: [],
        starStories: [],
      });

      jest.spyOn(feedAdapter, 'fetchFeed').mockResolvedValueOnce({
        jobs: [
          {
            id: 'serpapi-glints-1',
            jobTitle: 'Backend Engineer (NestJS / TypeScript)',
            companyName: 'PT Live Glints Karya',
            sourceProvider: 'Glints',
            sourceTag: 'LIVE_AGGREGATOR',
            sourceUrl: 'https://glints.com/id/opportunities/jobs/live-nestjs',
            location: 'Jakarta Selatan',
            salaryRange: 'Rp12.000.000 - Rp16.000.000',
            employmentType: 'Full-time',
            requiredSkills: ['TypeScript', 'NestJS', 'PostgreSQL'],
            postedAt: '1 hari yang lalu',
            rawDescription: 'Mengembangkan REST API NestJS dan TypeScript.',
          },
          {
            id: 'jsearch-linkedin-1',
            jobTitle: 'Frontend Developer React',
            companyName: 'PT Live LinkedIn Tech',
            sourceProvider: 'LinkedIn',
            sourceTag: 'LIVE_AGGREGATOR',
            sourceUrl: 'https://linkedin.com/jobs/view/live-react',
            location: 'Jakarta Pusat',
            salaryRange: 'Rp10.000.000 - Rp14.000.000',
            employmentType: 'Full-time',
            requiredSkills: ['React', 'TypeScript'],
            postedAt: '2 hari yang lalu',
            rawDescription: 'Frontend engineer React Next.js.',
          },
        ],
        liveSourcesActive: true,
        activeLiveProviders: ['SerpApi (Google Jobs ID)'],
        cached: false,
        fetchedAt: new Date().toISOString(),
      });

      const filtered = await service.getJobRadarFeed('user-empty', {
        q: 'NestJS',
        provider: 'Glints',
      });
      expect(filtered.candidateAnchor.profileHasSkills).toBe(false);
      expect(filtered.radarMeta.liveSourcesActive).toBe(true);
      expect(filtered.radarMeta.activeLiveProviders).toEqual(['SerpApi (Google Jobs ID)']);
      expect(filtered.jobs.length).toBe(1);
      expect(filtered.jobs[0]?.sourceProvider).toBe('Glints');

      // Ensure offline/test mode never throws and returns zero dummy/seeded curated jobs
      const adapterResult = await feedAdapter.fetchFeed(true);
      expect(adapterResult.jobs).toEqual([]);
      expect(adapterResult.liveSourcesActive).toBe(false);
      expect(adapterResult.activeLiveProviders).toEqual([]);
    });

    it('prioritizes Indonesia Live Jobs > DB History > Global Remote and deduplicates across JobStreet Direct and SerpApi', async () => {
      mockCareerProfileService.getProfile.mockResolvedValue({
        headline: 'Backend Engineer',
        locationCity: 'Jakarta',
        desiredRoles: ['Backend Engineer'],
        skills: [{ name: 'TypeScript' }, { name: 'PostgreSQL' }],
        workExperiences: [],
        starStories: [],
      });

      jest.spyOn(feedAdapter, 'fetchFeed').mockResolvedValueOnce({
        jobs: [
          {
            id: 'remotive-rem-1',
            jobTitle: 'Backend Engineer',
            companyName: 'Global Remote Corp',
            sourceProvider: 'Remotive',
            sourceTag: 'LIVE_AGGREGATOR',
            sourceUrl: 'https://remotive.com/jobs/1',
            location: 'Remote Global',
            salaryRange: 'USD 4000',
            employmentType: 'Full-time',
            requiredSkills: ['TypeScript', 'PostgreSQL'],
            postedAt: '2026-12-13',
            rawDescription:
              'Merancang dan memelihara API backend skala produksi menggunakan TypeScript serta database PostgreSQL untuk layanan remote global.',
          },
          {
            id: 'jobstreet-101',
            jobTitle: 'Backend Engineer',
            companyName: 'PT Fintech Garuda',
            sourceProvider: 'JobStreet',
            sourceTag: 'LIVE_AGGREGATOR',
            livenessStatus: 'ACTIVE',
            sourceUrl: 'https://id.jobstreet.com/id/job/101',
            location: 'Jakarta',
            salaryRange: 'Rp12.000.000',
            employmentType: 'Full-time',
            requiredSkills: ['TypeScript', 'PostgreSQL'],
            postedAt: '2026-12-13',
            rawDescription:
              'Mengembangkan microservice keuangan berstandar enterprise dengan TypeScript, PostgreSQL, serta arsitektur teruji di Jakarta.',
          },
          {
            id: 'serpapi-dup-101',
            jobTitle: 'Backend Engineer',
            companyName: 'pt fintech garuda',
            sourceProvider: 'JobStreet',
            sourceTag: 'LIVE_AGGREGATOR',
            sourceUrl: 'https://google.com/jobs/101',
            location: 'Jakarta',
            salaryRange: 'Rp12.000.000',
            employmentType: 'Full-time',
            requiredSkills: ['TypeScript', 'PostgreSQL'],
            postedAt: '2026-12-13',
            rawDescription: 'Duplicate from SerpApi.',
          },
        ],
        liveSourcesActive: true,
        activeLiveProviders: ['JobStreet (Direct)', 'SerpApi (Google Jobs ID)', 'Remotive'],
        cached: false,
        fetchedAt: new Date().toISOString(),
      });

      mockPrismaService.jobDescription.findMany.mockResolvedValue([
        {
          id: 'jd-hist-1',
          jobTitle: 'Backend Engineer',
          companyName: 'PT Riwayat Lokal',
          sourceUrl: 'https://kalibrr.com/1',
          location: 'Jakarta',
          isRemote: false,
          salaryRawText: 'Rp11.000.000',
          employmentType: 'Full-time',
          rawDescription:
            'Mengembangkan sistem backend modular dengan TypeScript serta basis data PostgreSQL untuk ekosistem aplikasi bisnis di Jakarta.',
          createdAt: new Date('2026-12-10T00:00:00Z'),
        },
        {
          id: 'jd-hist-dup',
          jobTitle: 'Backend Engineer',
          companyName: 'PT Fintech Garuda',
          sourceUrl: 'https://id.jobstreet.com/id/job/101',
          location: 'Jakarta',
          isRemote: false,
          salaryRawText: 'Rp12.000.000',
          employmentType: 'Full-time',
          rawDescription: 'Duplicate in DB history.',
          createdAt: new Date('2026-12-10T00:00:00Z'),
        },
      ]);

      const feed = await service.getJobRadarFeed('user-prio');

      // 3 unique jobs (PT Fintech Garuda duplicate from SerpApi & DB deduplicated, keeping JobStreet Direct first)
      expect(feed.radarMeta.totalAvailable).toBe(3);
      expect(feed.radarMeta.expiredFilteredCount).toBe(0);
      expect(feed.radarMeta.staleFilteredCount).toBe(0);
      expect(feed.jobs.map((j) => j.id)).toEqual([
        'jobstreet-101',
        'db-jd-hist-1',
        'remotive-rem-1',
      ]);
      expect(feed.jobs[0]?.livenessStatus).toBe('ACTIVE');
    });

    it('verifyJobLiveness rejects localhost/private SSRF targets safely', async () => {
      const blocked = await service.verifyJobLiveness('http://127.0.0.1/internal');
      expect(blocked.status).toBe('UNVERIFIED');
      expect(blocked.reason).toMatch(/terlarang|privat|internal/i);
    });
  });
});
