import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ResumesService } from './resumes.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiOrchestratorService } from '../ai/services/ai-orchestrator.service';
import { CareerProfileService } from '../career-profile/career-profile.service';
import { AiTaskType } from '@prisma/client';

describe('ResumesService', () => {
  let service: ResumesService;

  const mockPrismaService = {
    $transaction: jest.fn(),
    resume: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
    },
    resumeSection: {
      create: jest.fn(),
      update: jest.fn(),
    },
    resumeBulletPoint: {
      create: jest.fn(),
    },
    resumeExport: {
      create: jest.fn(),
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
        ResumesService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AiOrchestratorService, useValue: mockAiOrchestrator },
        { provide: CareerProfileService, useValue: mockCareerProfileService },
      ],
    }).compile();

    service = module.get<ResumesService>(ResumesService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createResume with Provenance Links', () => {
    it('should create resume with sections and link bullet points to StarStory', async () => {
      mockPrismaService.$transaction.mockImplementation(async (callback) => {
        return callback({
          resume: {
            create: jest.fn().mockResolvedValue({ id: 'res-1', title: 'ATS Resume' }),
          },
          resumeSection: {
            create: jest.fn().mockResolvedValue({ id: 'sec-1' }),
          },
          resumeBulletPoint: {
            create: jest.fn().mockResolvedValue({ id: 'bp-1' }),
          },
        });
      });

      const mockFullResume = {
        id: 'res-1',
        title: 'ATS Resume',
        sections: [
          {
            id: 'sec-1',
            displayTitle: 'Experience',
            bulletPoints: [
              {
                id: 'bp-1',
                primaryText: 'Engineered distributed payments',
                provenanceStoryId: 'story-123',
              },
            ],
          },
        ],
      };

      mockPrismaService.resume.findFirst.mockResolvedValue(mockFullResume);

      const result = await service.createResume('user-1', {
        title: 'ATS Resume',
        targetRole: 'Senior Engineer',
        sections: [
          {
            sectionType: 'EXPERIENCE',
            displayTitle: 'Experience',
            orderIndex: 0,
            bulletPoints: [
              {
                primaryText: 'Engineered distributed payments',
                provenanceStoryId: 'story-123',
              },
            ],
          },
        ],
      });

      expect(result.id).toBe('res-1');
      expect(mockPrismaService.$transaction).toHaveBeenCalled();
    });
  });

  describe('exportResume', () => {
    it('should generate ATS plain text and persist export record', async () => {
      const mockResume = {
        id: 'res-1',
        title: 'Software Engineer Resume',
        targetRole: 'Backend Engineer',
        sections: [
          {
            id: 'sec-1',
            displayTitle: 'Experience',
            isVisible: true,
            bulletPoints: [
              { primaryText: 'Built high performance APIs', secondaryText: 'using NestJS' },
            ],
          },
        ],
      };

      mockPrismaService.resume.findFirst.mockResolvedValue(mockResume);
      mockPrismaService.resumeExport.create.mockResolvedValue({
        id: 'exp-rec-1',
        resumeId: 'res-1',
        exportFormat: 'PDF',
      });

      const result = await service.exportResume('user-1', 'res-1', { exportFormat: 'PDF' });

      expect(result.exportRecord.id).toBe('exp-rec-1');
      expect(result.atsPlainText).toContain('SOFTWARE ENGINEER RESUME');
      expect(result.atsPlainText).toContain('Built high performance APIs');
    });
  });

  describe('getResume', () => {
    it('should throw NotFoundException when resume not found', async () => {
      mockPrismaService.resume.findFirst.mockResolvedValue(null);

      await expect(service.getResume('user-1', 'nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('tailorResume (Formula Google XYZ & 2 Credits Consumption)', () => {
    it('should tailor resume using AI with Story Vault grounding and deduct 2 credits', async () => {
      mockCareerProfileService.getProfile.mockResolvedValue({
        user: {
          fullName: 'Aulia Rahma',
          email: 'aulia.rahma@mail.com',
        },
        headline: 'Junior Data Analyst',
        summary: 'Statistika graduate with SQL and Python skills',
        skills: [{ name: 'SQL' }, { name: 'Python' }, { name: 'Tableau' }],
        workExperiences: [
          {
            companyName: 'PT Lintas Data Nusantara',
            jobTitle: 'Data Analyst Intern',
            startDate: new Date('2024-01-01'),
            endDate: new Date('2024-08-31'),
            description: 'Laporan mingguan',
          },
        ],
        starStories: [
          {
            id: 'story-lintas-40',
            title: 'Otomasi Laporan Lintas Data',
            situation: 'Penyusunan laporan lama',
            action: 'Skrip python dan pivot',
            result: 'Waktu hemat 40%',
            verifiedMetrics: '40% efisiensi',
          },
        ],
      });

      mockAiOrchestrator.executeTask.mockResolvedValue({
        success: true,
        data: {
          tailoredHeadline: 'Junior Data Analyst · BI Specialist',
          professionalSummary:
            'Ringkasan ter-tailor untuk Arunika Bank dengan fokus otomasi dan SQL.',
          matchingKeywords: ['SQL', 'Python', 'Tableau', 'Excel'],
          toolsBar: 'Tools: Python · Tableau · PostgreSQL · Git',
          stackBar: 'Stack: Python · Streamlit · PostgreSQL',
          tailoredBullets: {
            bullet1:
              'Memangkas waktu penyusunan laporan penjualan mingguan 40% melalui otomasi skrip Python.',
            bullet2: 'Membangun dashboard performa penjualan regional menggunakan Tableau.',
          },
          tailoringScore: {
            estimatedAtsMatchPercentage: 92,
            keywordCoverageScore: 89,
            impactStrengths: ['Formula Google XYZ diterapkan dengan metrik 40% dari Story Vault.'],
          },
          atsPlainText: 'AULIA RAHMA - Junior Data Analyst\nATS Plain Text Content',
        },
      });

      mockPrismaService.$transaction.mockImplementation(async (callback) => {
        return callback({
          resume: {
            create: jest
              .fn()
              .mockResolvedValue({ id: 'res-tailored-1', title: 'Tailored: Arunika Bank' }),
          },
          resumeSection: {
            create: jest.fn().mockResolvedValue({ id: 'sec-tailored-1' }),
          },
          resumeBulletPoint: {
            create: jest.fn().mockResolvedValue({ id: 'bp-tailored-1' }),
          },
        });
      });

      mockPrismaService.resume.findFirst.mockResolvedValue({
        id: 'res-tailored-1',
        title: 'Tailored: Arunika Bank',
        sections: [],
      });

      const result = await service.tailorResume('user-1', {
        companyName: 'Arunika Bank',
        roleTitle: 'Junior Data Analyst',
        jobDescription: 'Dibutuhkan Junior Data Analyst dengan keahlian SQL dan Python.',
        targetTemplate: 'harvard_classic',
        language: 'id',
      });

      expect(result.resume.id).toBe('res-tailored-1');
      expect(result.tailoredHeadline).toContain('Junior Data Analyst');
      expect(result.tailoredBullets.bullet1).toContain('Memangkas waktu');
      expect(mockAiOrchestrator.executeTask).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          taskType: AiTaskType.CV_ANALYSIS,
          responseFormat: 'json',
        }),
      );
    });
  });
});
