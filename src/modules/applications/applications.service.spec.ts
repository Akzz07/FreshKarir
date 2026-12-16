import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ApplicationStage, Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { ApplicationsService } from './applications.service';

describe('ApplicationsService Unit Tests', () => {
  let service: ApplicationsService;

  const mockPrisma: Record<string, any> = {
    jobApplication: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    jobAnalysisEvaluation: {
      findFirst: jest.fn(),
    },
    resume: {
      findFirst: jest.fn(),
    },
    coverLetter: {
      findFirst: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ApplicationsService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();

    service = module.get<ApplicationsService>(ApplicationsService);
  });

  describe('listApplications & funnel metrics', () => {
    it('should serialize matchScore as number and compute conversion funnel rates', async () => {
      mockPrisma.jobApplication.findMany.mockResolvedValueOnce([
        {
          id: 'app-1',
          userId: 'user-1',
          company: 'Arunika Bank',
          position: 'Data Analyst',
          location: 'Jakarta',
          salaryRange: 'Rp7-9jt',
          matchScore: new Prisma.Decimal(4.6),
          decision: 'Strong Apply',
          stage: ApplicationStage.INTERVIEW,
          appliedDate: '2026-12-01',
          linkedCoverLetter: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'app-2',
          userId: 'user-1',
          company: 'FinTech B',
          position: 'BI Analyst',
          location: 'Jakarta',
          salaryRange: 'Rp9jt',
          matchScore: new Prisma.Decimal(4.8),
          decision: 'Strong Apply',
          stage: ApplicationStage.OFFER,
          appliedDate: '2026-11-28',
          linkedCoverLetter: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'app-3',
          userId: 'user-1',
          company: 'Startup C',
          position: 'Product Ops',
          location: 'Bandung',
          salaryRange: null,
          matchScore: new Prisma.Decimal(3.5),
          decision: 'Consider',
          stage: ApplicationStage.APPLIED,
          appliedDate: '2026-12-02',
          linkedCoverLetter: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'app-4',
          userId: 'user-1',
          company: 'Corp D',
          position: 'Engineer',
          location: 'Indonesia',
          salaryRange: null,
          matchScore: new Prisma.Decimal(3.0),
          decision: 'Skip',
          stage: ApplicationStage.SAVED,
          appliedDate: null,
          linkedCoverLetter: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const res = await service.listApplications('user-1');

      expect(typeof res.items[0]?.matchScore).toBe('number');
      expect(res.items[0]?.matchScore).toBe(4.6);
      expect(res.funnel).toEqual({
        totalSaved: 1,
        totalApplied: 1,
        totalScreening: 0,
        totalInterview: 1,
        totalOffer: 1,
        totalRejected: 0,
        interviewRate: 67, // 2 of 3 submitted reached interview/offer
        offerRate: 50, // 1 of 2 interview/offer reached offer
      });
    });
  });

  describe('createApplication()', () => {
    it('should auto-fill appliedDate when creating non-SAVED application and validate ownership', async () => {
      mockPrisma.jobAnalysisEvaluation.findFirst.mockResolvedValueOnce({ id: 'eval-1' });
      mockPrisma.jobApplication.create.mockImplementationOnce(({ data }: any) =>
        Promise.resolve({
          id: 'app-created-1',
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const created = await service.createApplication('user-1', {
        company: 'Arunika Bank',
        position: 'Junior Data Analyst',
        stage: ApplicationStage.APPLIED,
        matchScore: 4.5,
        jobAnalysisEvaluationId: 'eval-1',
      });

      expect(created.appliedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(created.matchScore).toBe(4.5);
    });

    it('should reject creation when referencing unowned jobAnalysisEvaluationId', async () => {
      mockPrisma.jobAnalysisEvaluation.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.createApplication('user-1', {
          company: 'Arunika Bank',
          position: 'Junior Data Analyst',
          jobAnalysisEvaluationId: 'foreign-eval',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateStage(), updateApplication(), deleteApplication()', () => {
    it('should throw NotFoundException when updating stage of unowned card', async () => {
      mockPrisma.jobApplication.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.updateStage('user-1', 'foreign-card', { stage: ApplicationStage.APPLIED }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should auto-fill appliedDate when transitioning SAVED -> APPLIED', async () => {
      mockPrisma.jobApplication.findFirst.mockResolvedValueOnce({
        id: 'app-1',
        userId: 'user-1',
        stage: ApplicationStage.SAVED,
        appliedDate: null,
        matchScore: new Prisma.Decimal(4.2),
      });
      mockPrisma.jobApplication.update.mockImplementationOnce(({ data }: any) =>
        Promise.resolve({
          id: 'app-1',
          userId: 'user-1',
          stage: data.stage,
          appliedDate: data.appliedDate,
          matchScore: new Prisma.Decimal(4.2),
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const updated = await service.updateStage('user-1', 'app-1', {
        stage: ApplicationStage.APPLIED,
      });

      expect(updated.stage).toBe(ApplicationStage.APPLIED);
      expect(updated.appliedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('should update notes and delete owned application cleanly', async () => {
      mockPrisma.jobApplication.findFirst.mockResolvedValue({
        id: 'app-1',
        userId: 'user-1',
        stage: ApplicationStage.APPLIED,
        appliedDate: '2026-12-01',
        matchScore: new Prisma.Decimal(4.2),
      });
      mockPrisma.jobApplication.update.mockImplementationOnce(({ data }: any) =>
        Promise.resolve({
          id: 'app-1',
          userId: 'user-1',
          stage: ApplicationStage.APPLIED,
          appliedDate: '2026-12-01',
          notes: data.notes,
          matchScore: new Prisma.Decimal(4.2),
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );
      mockPrisma.jobApplication.delete.mockResolvedValueOnce({ id: 'app-1' });

      const edited = await service.updateApplication('user-1', 'app-1', {
        notes: 'Jadwal teknikal interview',
      });
      expect(edited.notes).toBe('Jadwal teknikal interview');

      const deleted = await service.deleteApplication('user-1', 'app-1');
      expect(deleted).toEqual({ deleted: true, id: 'app-1' });
    });
  });
});
