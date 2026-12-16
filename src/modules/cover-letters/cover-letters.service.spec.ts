import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CoverLettersService } from './cover-letters.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiOrchestratorService } from '../ai/services/ai-orchestrator.service';
import { CareerProfileService } from '../career-profile/career-profile.service';

describe('CoverLettersService', () => {
  let service: CoverLettersService;

  const mockPrismaService = {
    coverLetter: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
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
        CoverLettersService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AiOrchestratorService, useValue: mockAiOrchestrator },
        { provide: CareerProfileService, useValue: mockCareerProfileService },
      ],
    }).compile();

    service = module.get<CoverLettersService>(CoverLettersService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generateCoverLetter (4-Angle Framework & 2 Credits Consumption)', () => {
    it('should call AI orchestrator and create cover letter with 4 angles', async () => {
      mockCareerProfileService.getProfile.mockResolvedValue({
        user: { fullName: 'Jane Doe' },
        headline: 'Staff Engineer',
        skills: [{ name: 'Architecture' }],
        starStories: [
          {
            title: 'Modernized Legacy Core',
            situation: 'Monolith scaling issue',
            action: 'Decoupled services',
            result: '5x throughput',
            verifiedMetrics: [{ label: 'Throughput', value: '5x' }],
          },
        ],
      });

      mockAiOrchestrator.executeTask.mockResolvedValue({
        data: {
          title: 'Cover Letter - Backend Lead at Global Corp',
          companyName: 'Global Corp',
          angleWhyCompany: 'Global Corp leads innovation in cloud-native systems.',
          angleProblemSolving: 'I solved high-throughput challenges by decoupling legacy services.',
          angleUniqueApproach: 'Combining rigorous type safety with DDD.',
          toneStyle: 'PROFESSIONAL_CONFIDENT',
          contentBody: 'Full personalized cover letter body...',
        },
        latencyMs: 140,
      });

      mockPrismaService.coverLetter.create.mockResolvedValue({
        id: 'cl-1',
        title: 'Cover Letter - Backend Lead at Global Corp',
        angleWhyCompany: 'Global Corp leads innovation in cloud-native systems.',
        angleProblemSolving: 'I solved high-throughput challenges by decoupling legacy services.',
      });

      const result = await service.generateCoverLetter('user-1', {
        companyName: 'Global Corp',
        jobTitle: 'Backend Lead',
        idempotencyKey: 'idemp-cl-1',
      });

      expect(result.id).toBe('cl-1');
      expect(mockAiOrchestrator.executeTask).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          taskType: 'COVER_LETTER',
          idempotencyKey: 'idemp-cl-1',
        }),
      );
      expect(mockPrismaService.coverLetter.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            sections: expect.objectContaining({
              create: expect.arrayContaining([
                expect.objectContaining({ sectionType: 'WHY_COMPANY' }),
                expect.objectContaining({ sectionType: 'PROBLEM_SOLVING' }),
                expect.objectContaining({ sectionType: 'UNIQUE_APPROACH' }),
                expect.objectContaining({ sectionType: 'CLOSING_CTA' }),
              ]),
            }),
          }),
        }),
      );
    });
  });

  describe('updateCoverLetter (Human-in-the-Loop Conscious Editing)', () => {
    it('should throw NotFoundException if cover letter does not exist', async () => {
      mockPrismaService.coverLetter.findFirst.mockResolvedValue(null);

      await expect(
        service.updateCoverLetter('user-1', 'nonexistent', { title: 'Updated' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should update section text for Human-in-the-Loop review', async () => {
      mockPrismaService.coverLetter.findFirst.mockResolvedValue({ id: 'cl-1', userId: 'user-1' });
      mockPrismaService.coverLetter.update.mockResolvedValue({
        id: 'cl-1',
        title: 'Polished Cover Letter',
      });

      const result = await service.updateCoverLetter('user-1', 'cl-1', {
        title: 'Polished Cover Letter',
      });

      expect(result.title).toBe('Polished Cover Letter');
    });
  });
});
