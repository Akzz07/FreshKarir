import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import {
  ConfidenceTier,
  CvUploadStatus,
  LegitimacySignal,
  MatchDecision,
  ReservationStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('Core Business Engines E2E Journey', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const testUser = {
    id: 'user-core-biz-e2e',
    email: 'architect.candidate@freshcareer.id',
    fullName: 'Jane Doe Enterprise Architect',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
  };

  // In-memory data store for deterministic mock Prisma operations
  const memoryAccounts = new Map<string, any>();
  const memoryLedgerEntries: any[] = [];
  const memoryHolds = new Map<string, any>();
  const memoryProfiles = new Map<string, any>();
  const memoryExperiences: any[] = [];
  const memoryEducations: any[] = [];
  const memorySkills: any[] = [];
  const memoryStarStories: any[] = [];
  const memoryCvDocs = new Map<string, any>();
  const memoryParsedCvs = new Map<string, any>();
  const memoryCvAuditReports: any[] = [];
  const memoryJobDescriptions = new Map<string, any>();
  const memoryJobEvaluations: any[] = [];
  const memoryResumes = new Map<string, any>();
  const memoryResumeSections = new Map<string, any>();
  const memoryResumeBullets: any[] = [];
  const memoryResumeExports: any[] = [];
  const memoryCoverLetters = new Map<string, any>();
  const memoryTelemetries: any[] = [];

  const mockPrisma: Record<string, any> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),

    user: {
      findUnique: jest.fn(({ where: { id } }: any) => {
        if (id === testUser.id) return Promise.resolve(testUser);
        return Promise.resolve(null);
      }),
    },

    creditAccount: {
      findUnique: jest.fn(({ where: { userId, id } }: any) => {
        if (userId) {
          for (const acc of memoryAccounts.values()) {
            if (acc.userId === userId) return Promise.resolve({ ...acc });
          }
        }
        if (id && memoryAccounts.has(id)) {
          return Promise.resolve({ ...memoryAccounts.get(id) });
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'acc-' + Math.random().toString(36).substring(7);
        const account = {
          id,
          userId: data.userId,
          balance: data.balance || 0,
          reservedBalance: data.reservedBalance || 0,
          version: data.version || 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryAccounts.set(id, account);
        return Promise.resolve({ ...account });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const acc = memoryAccounts.get(id);
        if (acc) {
          Object.assign(acc, data);
          return Promise.resolve({ ...acc });
        }
        return Promise.resolve(null);
      }),
    },

    creditLedgerEntry: {
      findFirst: jest.fn(({ where }: any) => {
        for (const entry of memoryLedgerEntries) {
          if (
            entry.accountId === where.accountId &&
            entry.idempotencyKey === where.idempotencyKey
          ) {
            return Promise.resolve({ ...entry });
          }
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'ledger-' + Math.random().toString(36).substring(7);
        const entry = { id, ...data, createdAt: new Date() };
        memoryLedgerEntries.push(entry);
        return Promise.resolve({ ...entry });
      }),
      findMany: jest.fn(({ where }: any) => {
        const filtered = memoryLedgerEntries.filter((e) => e.accountId === where.accountId);
        return Promise.resolve([...filtered]);
      }),
    },

    creditReservationHold: {
      findUnique: jest.fn(({ where: { id, idempotencyKey } }: any) => {
        if (id && memoryHolds.has(id)) return Promise.resolve({ ...memoryHolds.get(id) });
        if (idempotencyKey) {
          for (const hold of memoryHolds.values()) {
            if (hold.idempotencyKey === idempotencyKey) return Promise.resolve({ ...hold });
          }
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn(({ where }: any) => {
        const holds = Array.from(memoryHolds.values()).filter(
          (h) => h.accountId === where.accountId && h.status === where.status,
        );
        return Promise.resolve([...holds]);
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'hold-' + Math.random().toString(36).substring(7);
        const hold = {
          id,
          ...data,
          status: ReservationStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryHolds.set(id, hold);
        return Promise.resolve({ ...hold });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const hold = memoryHolds.get(id);
        if (hold) {
          Object.assign(hold, data);
          return Promise.resolve({ ...hold });
        }
        return Promise.resolve(null);
      }),
    },

    aiPromptVersion: { findFirst: jest.fn().mockResolvedValue(null) },
    modelCostCard: { findUnique: jest.fn().mockResolvedValue(null) },

    aiUsageTelemetry: {
      create: jest.fn(({ data }: any) => {
        const id = 'telem-' + Math.random().toString(36).substring(7);
        const record = { id, ...data, createdAt: new Date() };
        memoryTelemetries.push(record);
        return Promise.resolve({ ...record });
      }),
    },

    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-log-1' }) },

    // Career Profile Models
    profile: {
      findUnique: jest.fn(({ where: { userId } }: any) => {
        const prof = memoryProfiles.get(userId);
        if (!prof) return Promise.resolve(null);
        return Promise.resolve({
          ...prof,
          user: testUser,
          workExperiences: memoryExperiences.filter((e) => e.profileId === prof.id),
          educations: memoryEducations.filter((e) => e.profileId === prof.id),
          skills: memorySkills.filter((s) => s.profileId === prof.id),
          starStories: memoryStarStories.filter((s) => s.profileId === prof.id),
        });
      }),
      create: jest.fn(({ data }: any) => {
        const id = 'prof-' + Math.random().toString(36).substring(7);
        const prof = {
          id,
          userId: data.userId,
          currency: 'IDR',
          desiredRoles: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryProfiles.set(data.userId, prof);
        return Promise.resolve({
          ...prof,
          user: testUser,
          workExperiences: [],
          educations: [],
          skills: [],
          starStories: [],
        });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        for (const prof of memoryProfiles.values()) {
          if (prof.id === id) {
            Object.assign(prof, data);
            return Promise.resolve({ ...prof });
          }
        }
        return Promise.resolve(null);
      }),
    },

    workExperience: {
      create: jest.fn(({ data }: any) => {
        const id = 'exp-' + Math.random().toString(36).substring(7);
        const exp = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        memoryExperiences.push(exp);
        return Promise.resolve({ ...exp });
      }),
      findFirst: jest.fn(({ where: { id, profileId } }: any) => {
        const found = memoryExperiences.find((e) => e.id === id && e.profileId === profileId);
        return Promise.resolve(found ? { ...found } : null);
      }),
      delete: jest.fn(({ where: { id } }: any) => {
        const idx = memoryExperiences.findIndex((e) => e.id === id);
        if (idx >= 0) memoryExperiences.splice(idx, 1);
        return Promise.resolve({});
      }),
    },

    education: {
      create: jest.fn(({ data }: any) => {
        const id = 'edu-' + Math.random().toString(36).substring(7);
        const edu = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        memoryEducations.push(edu);
        return Promise.resolve({ ...edu });
      }),
      findFirst: jest.fn(({ where: { id, profileId } }: any) => {
        const found = memoryEducations.find((e) => e.id === id && e.profileId === profileId);
        return Promise.resolve(found ? { ...found } : null);
      }),
      delete: jest.fn(({ where: { id } }: any) => {
        const idx = memoryEducations.findIndex((e) => e.id === id);
        if (idx >= 0) memoryEducations.splice(idx, 1);
        return Promise.resolve({});
      }),
    },

    skill: {
      upsert: jest.fn(({ create, update, where }: any) => {
        const existing = memorySkills.find(
          (s) =>
            s.profileId === where.profileId_name.profileId && s.name === where.profileId_name.name,
        );
        if (existing) {
          Object.assign(existing, update);
          return Promise.resolve({ ...existing });
        }
        const id = 'skill-' + Math.random().toString(36).substring(7);
        const newSkill = { id, ...create, createdAt: new Date() };
        memorySkills.push(newSkill);
        return Promise.resolve({ ...newSkill });
      }),
    },

    starStory: {
      create: jest.fn(({ data }: any) => {
        const id = 'story-' + Math.random().toString(36).substring(7);
        const story = {
          id,
          ...data,
          tags: [],
          associatedExperience: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memoryStarStories.push(story);
        return Promise.resolve({ ...story });
      }),
      findMany: jest.fn(({ where: { profileId } }: any) => {
        const stories = memoryStarStories.filter((s) => s.profileId === profileId);
        return Promise.resolve([...stories]);
      }),
      findFirst: jest.fn(({ where: { id, profileId } }: any) => {
        const story = memoryStarStories.find((s) => s.id === id && s.profileId === profileId);
        return Promise.resolve(story ? { ...story } : null);
      }),
      delete: jest.fn(({ where: { id } }: any) => {
        const idx = memoryStarStories.findIndex((s) => s.id === id);
        if (idx >= 0) memoryStarStories.splice(idx, 1);
        return Promise.resolve({});
      }),
    },

    // CV Analysis Models
    rawCvDocument: {
      create: jest.fn(({ data }: any) => {
        const id = 'cv-doc-' + Math.random().toString(36).substring(7);
        const doc = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        memoryCvDocs.set(id, doc);
        return Promise.resolve({ ...doc });
      }),
      findFirst: jest.fn(({ where: { id, userId } }: any) => {
        const doc = memoryCvDocs.get(id);
        if (doc && doc.userId === userId) {
          return Promise.resolve({
            ...doc,
            parsedData: memoryParsedCvs.get(id) || null,
          });
        }
        return Promise.resolve(null);
      }),
      findMany: jest.fn(({ where: { userId } }: any) => {
        const docs = Array.from(memoryCvDocs.values()).filter((d) => d.userId === userId);
        return Promise.resolve([...docs]);
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const doc = memoryCvDocs.get(id);
        if (doc) {
          Object.assign(doc, data);
          return Promise.resolve({ ...doc });
        }
        return Promise.resolve(null);
      }),
    },

    parsedCvData: {
      upsert: jest.fn(({ create, update, where: { rawCvDocumentId } }: any) => {
        const existing = memoryParsedCvs.get(rawCvDocumentId);
        if (existing) {
          Object.assign(existing, update);
          return Promise.resolve({ ...existing });
        }
        const parsed = {
          id: 'parsed-' + Math.random().toString(36).substring(7),
          ...create,
          createdAt: new Date(),
        };
        memoryParsedCvs.set(rawCvDocumentId, parsed);
        return Promise.resolve({ ...parsed });
      }),
    },

    cvAtsAuditReport: {
      create: jest.fn(({ data }: any) => {
        const id = 'ats-report-' + Math.random().toString(36).substring(7);
        const report = { id, ...data, createdAt: new Date() };
        memoryCvAuditReports.push(report);
        return Promise.resolve({ ...report });
      }),
      findFirst: jest.fn(({ where: { rawCvDocumentId, userId } }: any) => {
        const rep = memoryCvAuditReports.find(
          (r) => r.rawCvDocumentId === rawCvDocumentId && r.userId === userId,
        );
        return Promise.resolve(rep ? { ...rep } : null);
      }),
    },

    // Job Analysis Models
    jobDescription: {
      upsert: jest.fn(({ create, update, where: { contentHashSha256 } }: any) => {
        const existing = memoryJobDescriptions.get(contentHashSha256);
        if (existing) {
          Object.assign(existing, update);
          return Promise.resolve({ ...existing });
        }
        const id = 'job-desc-' + Math.random().toString(36).substring(7);
        const jd = { id, ...create, isActive: true, createdAt: new Date(), updatedAt: new Date() };
        memoryJobDescriptions.set(contentHashSha256, jd);
        return Promise.resolve({ ...jd });
      }),
      findMany: jest.fn(({ take }: any = {}) => {
        const list = Array.from(memoryJobDescriptions.values()).filter((j) => j.isActive !== false);
        return Promise.resolve(typeof take === 'number' ? list.slice(0, take) : list);
      }),
    },

    jobAnalysisEvaluation: {
      create: jest.fn(({ data }: any) => {
        const id = 'job-eval-' + Math.random().toString(36).substring(7);
        const evaluation = {
          id,
          ...data,
          breakdown: { ...data.breakdown.create },
          legitimacySignal: { ...data.legitimacySignal.create },
          createdAt: new Date(),
        };
        memoryJobEvaluations.push(evaluation);
        return Promise.resolve({ ...evaluation });
      }),
      findFirst: jest.fn(({ where: { id, userId } }: any) => {
        const ev = memoryJobEvaluations.find((e) => e.id === id && e.userId === userId);
        return Promise.resolve(ev ? { ...ev } : null);
      }),
      findMany: jest.fn(({ where: { userId } }: any) => {
        const evs = memoryJobEvaluations.filter((e) => e.userId === userId);
        return Promise.resolve([...evs]);
      }),
    },

    // Resumes Models
    resume: {
      create: jest.fn(({ data }: any) => {
        const id = 'resume-' + Math.random().toString(36).substring(7);
        const res = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        memoryResumes.set(id, res);
        return Promise.resolve({ ...res });
      }),
      findFirst: jest.fn(({ where: { id, userId } }: any) => {
        const res = memoryResumes.get(id);
        if (!res || res.userId !== userId) return Promise.resolve(null);
        const sections = Array.from(memoryResumeSections.values())
          .filter((s) => s.resumeId === id)
          .sort((a, b) => a.orderIndex - b.orderIndex)
          .map((s) => ({
            ...s,
            bulletPoints: memoryResumeBullets
              .filter((b) => b.sectionId === s.id)
              .sort((a, b) => a.orderIndex - b.orderIndex),
          }));
        return Promise.resolve({ ...res, sections });
      }),
      findMany: jest.fn(({ where: { userId } }: any) => {
        const resList = Array.from(memoryResumes.values()).filter((r) => r.userId === userId);
        return Promise.resolve([...resList]);
      }),
      delete: jest.fn(({ where: { id } }: any) => {
        memoryResumes.delete(id);
        return Promise.resolve({});
      }),
    },

    resumeSection: {
      create: jest.fn(({ data }: any) => {
        const id = 'sec-' + Math.random().toString(36).substring(7);
        const sec = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        memoryResumeSections.set(id, sec);
        return Promise.resolve({ ...sec });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const sec = memoryResumeSections.get(id);
        if (sec) {
          Object.assign(sec, data);
          return Promise.resolve({ ...sec });
        }
        return Promise.resolve(null);
      }),
    },

    resumeBulletPoint: {
      create: jest.fn(({ data }: any) => {
        const id = 'bp-' + Math.random().toString(36).substring(7);
        const bp = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        memoryResumeBullets.push(bp);
        return Promise.resolve({ ...bp });
      }),
    },

    resumeExport: {
      create: jest.fn(({ data }: any) => {
        const id = 'export-' + Math.random().toString(36).substring(7);
        const exp = { id, ...data, createdAt: new Date() };
        memoryResumeExports.push(exp);
        return Promise.resolve({ ...exp });
      }),
    },

    // Cover Letter Models
    coverLetter: {
      create: jest.fn(({ data }: any) => {
        const id = 'cl-' + Math.random().toString(36).substring(7);
        const cl = {
          id,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          sections: data.sections.create.map((s: any) => ({
            id: 'cls-' + Math.random().toString(36).substring(7),
            ...s,
          })),
        };
        memoryCoverLetters.set(id, cl);
        return Promise.resolve({ ...cl });
      }),
      findFirst: jest.fn(({ where: { id, userId } }: any) => {
        const cl = memoryCoverLetters.get(id);
        if (!cl || cl.userId !== userId) return Promise.resolve(null);
        return Promise.resolve({ ...cl });
      }),
      findMany: jest.fn(({ where: { userId } }: any) => {
        const cls = Array.from(memoryCoverLetters.values()).filter((c) => c.userId === userId);
        return Promise.resolve([...cls]);
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const cl = memoryCoverLetters.get(id);
        if (cl) {
          Object.assign(cl, data);
          return Promise.resolve({ ...cl });
        }
        return Promise.resolve(null);
      }),
      delete: jest.fn(({ where: { id } }: any) => {
        memoryCoverLetters.delete(id);
        return Promise.resolve({});
      }),
    },

    $queryRaw: jest.fn(async () => {
      for (const acc of memoryAccounts.values()) {
        if (acc.userId === testUser.id) return [{ ...acc }];
      }
      return [];
    }),

    $transaction: jest.fn(async (cb: any) => cb(mockPrisma)),
  };

  let bearerToken = '';
  let createdStarStoryId = '';
  let uploadedCvDocId = '';
  let createdResumeId = '';
  let createdCoverLetterId = '';

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'enterprise_super_secret_jwt_access_token_key_123';
    process.env['JWT_REFRESH_SECRET'] = 'enterprise_super_secret_jwt_refresh_token_key_456';
    process.env['DATABASE_URL'] =
      'postgresql://freshcareer_user:freshcareer_password@localhost:5432/freshcareer_db';
    process.env['REDIS_URL'] = 'redis://localhost:6379';
    process.env['AI_DEFAULT_PROVIDER'] = 'mock';
    process.env['JOB_RADAR_LIVE_ENABLED'] = 'false';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    jwtService = moduleFixture.get<JwtService>(JwtService);

    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();

    bearerToken = jwtService.sign(
      { sub: testUser.id, email: testUser.email, role: testUser.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Full End-to-End Core Business Engine Journey', () => {
    it('1. Top-up initial credit ledger (10 Credits)', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/credits/topup-mock')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          amount: 10,
          idempotencyKey: 'idemp-core-biz-topup-10',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.amount).toBe(10);
    });

    it('2. Career Profile & Story Vault: Setup Single Source of Truth for Anti-Fabrication', async () => {
      // Add Work Experience
      const expRes = await request(app.getHttpServer())
        .post('/api/v1/career-profile/experiences')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          companyName: 'Fintech Unicorn',
          jobTitle: 'Principal Architect',
          employmentType: 'FULL_TIME',
          location: 'Jakarta (Hybrid)',
          startDate: '2022-01-01',
          description: 'Architected distributed financial ledger system with zero double-spending.',
          skillsUsed: ['TypeScript', 'NestJS', 'PostgreSQL'],
        })
        .expect(201);

      expect(expRes.body.success).toBe(true);
      expect(expRes.body.data.companyName).toBe('Fintech Unicorn');

      // Add Skill
      const skillRes = await request(app.getHttpServer())
        .post('/api/v1/career-profile/skills')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          name: 'Distributed Systems',
          category: 'TECHNICAL',
          proficiencyLevel: 'EXPERT',
          yearsOfExperience: 6,
        })
        .expect(201);

      expect(skillRes.body.success).toBe(true);
      expect(skillRes.body.data.name).toBe('Distributed Systems');

      // Add STAR Story (Situation, Task, Action, Result + Verified Metrics)
      const storyRes = await request(app.getHttpServer())
        .post('/api/v1/career-profile/star-stories')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          title: 'High-Concurrency Ledger Optimization',
          situation: 'Payment gateway experienced database locking bottlenecks under 10k TPS.',
          task: 'Redesign transaction isolation and pessimistic locking strategy.',
          action: 'Implemented SELECT FOR UPDATE row-level locking and append-only audit trail.',
          result: 'Achieved 99.999% ledger accuracy and eliminated all double-spending.',
          verifiedMetrics: [
            { metricName: 'TPS Capacity', value: '15,000 TPS' },
            { metricName: 'Discrepancy Rate', value: '0.00%' },
          ],
          tags: ['Ledger', 'Concurrency', 'PostgreSQL'],
        })
        .expect(201);

      expect(storyRes.body.success).toBe(true);
      expect(storyRes.body.data.title).toBe('High-Concurrency Ledger Optimization');
      createdStarStoryId = storyRes.body.data.id;
    });

    it('3. CV Upload & ATS Audit: Consumes 2 Credits Atomically', async () => {
      // Upload Mock CV Document
      const uploadRes = await request(app.getHttpServer())
        .post('/api/v1/cv/upload-mock')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          filename: 'jane_doe_principal_architect.pdf',
          mimeType: 'application/pdf',
          rawText:
            'Jane Doe - Principal Architect with 8+ years leading distributed systems and financial engines.',
        })
        .expect(201);

      expect(uploadRes.body.success).toBe(true);
      expect(uploadRes.body.data.status).toBe(CvUploadStatus.UPLOADED);
      uploadedCvDocId = uploadRes.body.data.id;

      // Trigger ATS Audit (Consumes 2 credits)
      const auditRes = await request(app.getHttpServer())
        .post(`/api/v1/cv/${uploadedCvDocId}/audit`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          idempotencyKey: 'idemp-cv-ats-audit-core-biz',
        })
        .expect(200);

      expect(auditRes.body.success).toBe(true);
      expect(auditRes.body.data.rawCvDocumentId).toBe(uploadedCvDocId);

      // Verify balance is now 8 credits (10 - 2)
      const balanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(balanceRes.body.data.totalBalance).toBe(8);
      expect(balanceRes.body.data.availableBalance).toBe(8);
    });

    it('4. 5D Job Fit Evaluation: Consumes 3 Credits Atomically', async () => {
      const jobRes = await request(app.getHttpServer())
        .post('/api/v1/jobs/analyze')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          jobTitle: 'Principal Distributed Systems Engineer',
          companyName: 'Global Cloud Platform',
          rawDescription:
            'We are seeking a seasoned Principal Distributed Systems Engineer with expertise in pessimistic locking, ledger engines, and fault-tolerant architectures.',
          idempotencyKey: 'idemp-job-fit-core-biz',
          rawCvDocumentId: uploadedCvDocId,
        })
        .expect(200);

      expect(jobRes.body.success).toBe(true);
      expect(jobRes.body.data.finalDecision).toBe(MatchDecision.STRONG_APPLY);
      expect(jobRes.body.data.confidence).toBe(ConfidenceTier.HIGH);
      expect(jobRes.body.data.postingLegitimacySignal).toBe(LegitimacySignal.ACTIVE);

      // Verify balance is now 5 credits (8 - 3)
      const balanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(balanceRes.body.data.totalBalance).toBe(5);
      expect(balanceRes.body.data.availableBalance).toBe(5);
    });

    it('5. Resume Builder: Create Resume linked with STAR Story Provenance & Export ATS', async () => {
      // Create Resume with Bullet Point referencing provenanceStoryId
      const resumeRes = await request(app.getHttpServer())
        .post('/api/v1/resumes')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          title: 'Jane Doe - Staff/Principal Architect ATS',
          targetRole: 'Principal Architect',
          templateIdentifier: 'modern_ats_standard',
          primaryLanguage: 'en',
          sections: [
            {
              sectionType: 'EXPERIENCE',
              displayTitle: 'Work Experience',
              orderIndex: 0,
              isVisible: true,
              bulletPoints: [
                {
                  primaryText:
                    'Architected distributed ledger processing 15,000 TPS with zero double-spending.',
                  secondaryText: 'Verified via StarStory provenance ledger.',
                  provenanceStoryId: createdStarStoryId,
                  orderIndex: 0,
                },
              ],
            },
            {
              sectionType: 'SKILLS',
              displayTitle: 'Technical Skills',
              orderIndex: 1,
              isVisible: true,
              bulletPoints: [
                {
                  primaryText: 'Distributed Systems, PostgreSQL, NestJS, Concurrency Control',
                  orderIndex: 0,
                },
              ],
            },
          ],
        })
        .expect(201);

      expect(resumeRes.body.success).toBe(true);
      expect(resumeRes.body.data.title).toBe('Jane Doe - Staff/Principal Architect ATS');
      expect(resumeRes.body.data.sections.length).toBe(2);
      expect(resumeRes.body.data.sections[0].bulletPoints[0].provenanceStoryId).toBe(
        createdStarStoryId,
      );
      createdResumeId = resumeRes.body.data.id;

      // Reorder Sections (Drag and drop)
      const reorderRes = await request(app.getHttpServer())
        .post(`/api/v1/resumes/${createdResumeId}/reorder-sections`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          sectionIdsOrder: [resumeRes.body.data.sections[1].id, resumeRes.body.data.sections[0].id],
        })
        .expect(200);

      expect(reorderRes.body.success).toBe(true);
      expect(reorderRes.body.data.reorderedCount).toBe(2);

      // Export ATS Clean Text
      const exportRes = await request(app.getHttpServer())
        .post(`/api/v1/resumes/${createdResumeId}/export`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          exportFormat: 'PDF',
        })
        .expect(200);

      expect(exportRes.body.success).toBe(true);
      expect(exportRes.body.data.atsPlainText).toContain(
        'JANE DOE - STAFF/PRINCIPAL ARCHITECT ATS',
      );
      expect(exportRes.body.data.atsPlainText).toContain('15,000 TPS with zero double-spending');
    });

    it('6. Cover Letter Generator: 4-Angle Framework Consumes 2 Credits & Human-in-the-Loop', async () => {
      // Generate Cover Letter (Consumes 2 credits)
      const clRes = await request(app.getHttpServer())
        .post('/api/v1/cover-letters/generate')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          companyName: 'Global Cloud Platform',
          jobTitle: 'Principal Distributed Systems Engineer',
          recipientName: 'Engineering Director',
          recipientTitle: 'VP of Engineering',
          toneStyle: 'CONFIDENT_AUTHORITATIVE',
          idempotencyKey: 'idemp-cover-letter-core-biz',
        })
        .expect(201);

      expect(clRes.body.success).toBe(true);
      expect(clRes.body.data.sections.length).toBe(4);
      expect(clRes.body.data.sections[0].sectionType).toBe('WHY_COMPANY');
      expect(clRes.body.data.sections[1].sectionType).toBe('PROBLEM_SOLVING');
      expect(clRes.body.data.sections[2].sectionType).toBe('UNIQUE_APPROACH');
      expect(clRes.body.data.sections[3].sectionType).toBe('CLOSING_CTA');
      createdCoverLetterId = clRes.body.data.id;

      // Human-in-the-Loop Conscious Edit (Edit draft)
      const editRes = await request(app.getHttpServer())
        .patch(`/api/v1/cover-letters/${createdCoverLetterId}`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          title: 'Jane Doe - Tailored Application for Principal Distributed Systems Engineer',
          angleWhyCompany:
            'Global Cloud Platform is the undisputed benchmark for planetary compute.',
        })
        .expect(200);

      expect(editRes.body.success).toBe(true);
      expect(editRes.body.data.title).toContain('Tailored Application');

      // Final Credit Ledger Balance Check: Exactly 3 Credits Remaining (10 - 2 - 3 - 2 = 3)
      const finalBalanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(finalBalanceRes.body.data.totalBalance).toBe(3);
      expect(finalBalanceRes.body.data.heldBalance).toBe(0);
      expect(finalBalanceRes.body.data.availableBalance).toBe(3);
    });

    it('7. AI Resume Tailoring (POST /api/v1/resumes/tailor): Consumes 2 Credits & Grounds to Story Vault', async () => {
      const tailorRes = await request(app.getHttpServer())
        .post('/api/v1/resumes/tailor')
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          companyName: 'Arunika Bank',
          roleTitle: 'Junior Data Analyst',
          jobDescription:
            'Butuh kandidat SQL, Python, Tableau untuk analisis data transaksi perbankan minimal 1 tahun atau magang relevan.',
          targetTemplate: 'harvard_classic',
        })
        .expect(201);

      expect(tailorRes.body.success).toBe(true);
      expect(tailorRes.body.data.tailoredHeadline).toContain('Junior Data Analyst');
      expect(tailorRes.body.data.tailoredBullets.bullet1).toBeTruthy();
      expect(tailorRes.body.data.atsPlainText).toContain('RINGKASAN PROFESIONAL');
      expect(tailorRes.body.data.resume.title).toBe('Tailored: Arunika Bank');

      const expSection = tailorRes.body.data.resume.sections.find(
        (s: any) => s.sectionType === 'EXPERIENCE',
      );
      expect(expSection).toBeDefined();
      expect(expSection.bulletPoints[0].provenanceStoryId).toBe(createdStarStoryId);

      // Verifikasi saldo tersisa tepat 1 kredit (3 - 2 = 1)
      const balanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(balanceRes.body.data.totalBalance).toBe(1);
      expect(balanceRes.body.data.heldBalance).toBe(0);
      expect(balanceRes.body.data.availableBalance).toBe(1);
    });

    it('8. Multipart PDF Upload (POST /api/v1/cv/upload): Extracts Clean Text Stream into parsedCvData', async () => {
      const pdfStreamText = Array.from(
        { length: 12 },
        (_, i) => `(BulletPoint${i} SQL Python Tableau)\nTj`,
      ).join(' ');
      const pdfBuffer = Buffer.from(pdfStreamText, 'binary');

      const uploadRes = await request(app.getHttpServer())
        .post('/api/v1/cv/upload')
        .set('Authorization', `Bearer ${bearerToken}`)
        .attach('file', pdfBuffer, {
          filename: 'e2e_uploaded_cv.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);

      expect(uploadRes.body.success).toBe(true);
      expect(uploadRes.body.data.originalFilename).toBe('e2e_uploaded_cv.pdf');
      expect(uploadRes.body.data.status).toBe(CvUploadStatus.UPLOADED);

      const uploadedId = uploadRes.body.data.id;
      uploadedCvDocId = uploadedId;
      const parsedRecord = memoryParsedCvs.get(uploadedId);
      expect(parsedRecord).toBeDefined();
      expect(parsedRecord.rawText).toContain('BulletPoint0 SQL Python Tableau');
    });

    it('9. AI Auto-Fill Career Profile from CV (POST /api/v1/cv/:cvId/extract-profile): Consumes 1 Credit & Syncs Profile', async () => {
      const extractRes = await request(app.getHttpServer())
        .post(`/api/v1/cv/${uploadedCvDocId}/extract-profile`)
        .set('Authorization', `Bearer ${bearerToken}`)
        .send({
          idempotencyKey: 'e2e-cv-extract-profile-1',
          overwriteProfileFields: false,
        })
        .expect(200);

      expect(extractRes.body.success).toBe(true);
      expect(extractRes.body.data.cvDocumentId).toBe(uploadedCvDocId);
      expect(extractRes.body.data.creditsCharged).toBe(1);
      expect(extractRes.body.data.summary.addedEducations).toBeGreaterThanOrEqual(1);
      expect(extractRes.body.data.summary.upsertedSkills).toBeGreaterThanOrEqual(3);

      const profileRes = await request(app.getHttpServer())
        .get('/api/v1/career-profile')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(profileRes.body.data.educations.length).toBeGreaterThanOrEqual(1);
      const skillNames = profileRes.body.data.skills.map((s: any) => s.name);
      expect(skillNames).toEqual(expect.arrayContaining(['SQL', 'Python', 'Tableau']));

      const finalBalanceRes = await request(app.getHttpServer())
        .get('/api/v1/credits/balance')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(finalBalanceRes.body.data.totalBalance).toBe(0);
      expect(finalBalanceRes.body.data.heldBalance).toBe(0);
      expect(finalBalanceRes.body.data.availableBalance).toBe(0);
    });

    it('10. Personalized Dynamic Job Radar (GET /api/v1/jobs/radar?q=Data): Ranks Against Extracted CV Profile', async () => {
      memoryJobDescriptions.set('e2e-radar-data-job', {
        id: 'job-desc-e2e-data',
        jobTitle: 'Junior Data Analyst',
        companyName: 'E2E Analytics Corp',
        sourceUrl: 'https://www.jobstreet.co.id/job/e2e-data-analyst',
        location: 'Jakarta',
        isRemote: false,
        salaryRawText: 'Rp8.000.000 - Rp11.000.000',
        employmentType: 'Full-time',
        rawDescription:
          'Looking for a Junior Data Analyst skilled in SQL, Python, and Tableau for analytics reporting.',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const radarRes = await request(app.getHttpServer())
        .get('/api/v1/jobs/radar?q=Data')
        .set('Authorization', `Bearer ${bearerToken}`)
        .expect(200);

      expect(radarRes.body.success).toBe(true);
      expect(radarRes.body.data.candidateAnchor.profileHasSkills).toBe(true);
      expect(radarRes.body.data.radarMeta.liveSourcesActive).toBe(false);
      expect(radarRes.body.data.radarMeta.totalAvailable).toBeGreaterThanOrEqual(1);
      expect(Array.isArray(radarRes.body.data.jobs)).toBe(true);
      expect(radarRes.body.data.jobs.length).toBeGreaterThanOrEqual(1);

      const topJob = radarRes.body.data.jobs[0];
      expect(topJob.jobTitle).toContain('Data');
      expect(topJob.matchedSkills).toEqual(expect.arrayContaining(['SQL', 'Python', 'Tableau']));
    });
  });
});
