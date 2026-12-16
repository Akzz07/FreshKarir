import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CareerProfileService } from './career-profile.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';

describe('CareerProfileService', () => {
  let service: CareerProfileService;

  const mockPrismaService = {
    profile: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    workExperience: {
      create: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    education: {
      create: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    skill: {
      upsert: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    starStory: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CareerProfileService, { provide: PrismaService, useValue: mockPrismaService }],
    }).compile();

    service = module.get<CareerProfileService>(CareerProfileService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getProfile', () => {
    it('should return existing profile when found', async () => {
      const mockProfile = { id: 'prof-1', userId: 'user-1', workExperiences: [], skills: [] };
      mockPrismaService.profile.findUnique.mockResolvedValue(mockProfile);

      const result = await service.getProfile('user-1');
      expect(result).toEqual(mockProfile);
      expect(mockPrismaService.profile.findUnique).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        include: expect.any(Object),
      });
    });

    it('should create new profile if not found', async () => {
      mockPrismaService.profile.findUnique.mockResolvedValue(null);
      const newProfile = { id: 'prof-new', userId: 'user-2' };
      mockPrismaService.profile.create.mockResolvedValue(newProfile);

      const result = await service.getProfile('user-2');
      expect(result).toEqual(newProfile);
      expect(mockPrismaService.profile.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'user-2' }),
        include: expect.any(Object),
      });
    });
  });

  describe('updateProfile', () => {
    it('should update profile fields', async () => {
      mockPrismaService.profile.findUnique.mockResolvedValue({ id: 'prof-1', userId: 'user-1' });
      mockPrismaService.profile.update.mockResolvedValue({
        id: 'prof-1',
        headline: 'Senior Staff',
      });

      const result = await service.updateProfile('user-1', { headline: 'Senior Staff' });
      expect(result.headline).toBe('Senior Staff');
    });
  });

  describe('addExperience', () => {
    it('should add work experience', async () => {
      mockPrismaService.profile.findUnique.mockResolvedValue({ id: 'prof-1', userId: 'user-1' });
      mockPrismaService.workExperience.create.mockResolvedValue({
        id: 'exp-1',
        companyName: 'Tech Corp',
        jobTitle: 'Backend Engineer',
      });

      const result = await service.addExperience('user-1', {
        companyName: 'Tech Corp',
        jobTitle: 'Backend Engineer',
        startDate: '2023-01-01',
      });

      expect(result.id).toBe('exp-1');
      expect(mockPrismaService.workExperience.create).toHaveBeenCalled();
    });
  });

  describe('createStarStory (Anti-Fabrication Vault)', () => {
    it('should create STAR Story with structured fields and verified metrics', async () => {
      mockPrismaService.profile.findUnique.mockResolvedValue({ id: 'prof-1', userId: 'user-1' });
      const mockStory = {
        id: 'story-1',
        profileId: 'prof-1',
        title: 'Led Distributed Database Migration',
        situation: 'Legacy database was reaching IOPS bottleneck',
        task: 'Migrate to distributed cluster with zero downtime',
        action: 'Architected dual-write proxy with shadow validation',
        result: 'Successfully migrated 10M records with 0 downtime',
        verifiedMetrics: [
          { metricName: 'Downtime', value: '0 seconds' },
          { metricName: 'Latency improvement', value: '35%' },
        ],
      };
      mockPrismaService.starStory.create.mockResolvedValue(mockStory);

      const result = await service.createStarStory('user-1', {
        title: 'Led Distributed Database Migration',
        situation: 'Legacy database was reaching IOPS bottleneck',
        task: 'Migrate to distributed cluster with zero downtime',
        action: 'Architected dual-write proxy with shadow validation',
        result: 'Successfully migrated 10M records with 0 downtime',
        verifiedMetrics: [
          { metricName: 'Downtime', value: '0 seconds' },
          { metricName: 'Latency improvement', value: '35%' },
        ],
      });

      expect(result.id).toBe('story-1');
      expect(result.verifiedMetrics).toHaveLength(2);
      expect(mockPrismaService.starStory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          situation: expect.any(String),
          result: expect.any(String),
          verifiedMetrics: expect.any(Array),
        }),
        include: { tags: true },
      });
    });
  });

  describe('deleteStarStory', () => {
    it('should throw NotFoundException if story not found or access denied', async () => {
      mockPrismaService.profile.findUnique.mockResolvedValue({ id: 'prof-1', userId: 'user-1' });
      mockPrismaService.starStory.findFirst.mockResolvedValue(null);

      await expect(service.deleteStarStory('user-1', 'nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should delete story when found and authorized', async () => {
      mockPrismaService.profile.findUnique.mockResolvedValue({ id: 'prof-1', userId: 'user-1' });
      mockPrismaService.starStory.findFirst.mockResolvedValue({
        id: 'story-1',
        profileId: 'prof-1',
      });
      mockPrismaService.starStory.delete.mockResolvedValue({ id: 'story-1' });

      await service.deleteStarStory('user-1', 'story-1');
      expect(mockPrismaService.starStory.delete).toHaveBeenCalledWith({
        where: { id: 'story-1' },
      });
    });
  });

  describe('syncFromParsedCv (Idempotent CV Auto-Fill)', () => {
    it('should sync experiences, educations, skills cleanly, preserve existing headline when overwrite is false, and avoid StarStory fabrication', async () => {
      const existingProfile = {
        id: 'prof-sync-1',
        userId: 'user-sync-1',
        headline: 'Existing Custom Headline',
        summary: null,
        locationCity: null,
        locationCountry: null,
        desiredRoles: [],
        workExperiences: [
          {
            id: 'exp-existing',
            companyName: 'PT Lintas Data Nusantara',
            jobTitle: 'Data Analyst Intern',
          },
        ],
        educations: [
          {
            id: 'edu-existing',
            institution: 'Universitas Merdeka',
            degree: 'S1',
            fieldOfStudy: 'Statistika',
          },
        ],
        skills: [],
        starStories: [],
      };

      const refreshedProfile = {
        ...existingProfile,
        summary: 'Fresh graduate Statistika',
        locationCity: 'Jakarta',
        locationCountry: 'Indonesia',
        desiredRoles: ['Junior Data Analyst'],
      };

      mockPrismaService.profile.findUnique
        .mockResolvedValueOnce(existingProfile)
        .mockResolvedValueOnce(refreshedProfile);
      mockPrismaService.profile.update.mockResolvedValue(refreshedProfile);
      mockPrismaService.workExperience.create.mockResolvedValue({ id: 'exp-new' });
      mockPrismaService.education.create.mockResolvedValue({ id: 'edu-new' });
      mockPrismaService.skill.upsert.mockResolvedValue({ id: 'skill-new' });

      const result = await service.syncFromParsedCv('user-sync-1', {
        headline: 'AI Suggested Headline',
        summary: 'Fresh graduate Statistika',
        locationCity: 'Jakarta',
        locationCountry: 'Indonesia',
        desiredRoles: ['Junior Data Analyst'],
        experiences: [
          {
            companyName: 'pt lintas data nusantara',
            jobTitle: '  data analyst intern ',
            startDate: '2024-01',
          },
          {
            companyName: 'Karsa Analytics',
            jobTitle: 'BI Associate',
            employmentType: 'INTERNSHIP',
            startDate: '2023-06',
            endDate: '2023-12',
          },
        ],
        educations: [
          {
            institution: 'UNIVERSITAS MERDEKA',
            degree: 'S1',
            fieldOfStudy: 'statistika',
            startDate: '2020',
          },
          {
            institution: 'Institut Teknologi Bandung',
            degree: 'S1',
            fieldOfStudy: 'Matematika',
            gpa: 5.2,
            startDate: '2020',
            endDate: '2024-07',
          },
        ],
        skills: [
          {
            name: 'SQL',
            category: 'TECHNICAL',
            proficiencyLevel: 'ADVANCED',
            yearsOfExperience: 2,
          },
          { name: 'sql', category: 'TOOL' },
          { name: 'Tableau', category: 'TOOL', proficiencyLevel: 'INTERMEDIATE' },
        ],
      });

      expect(result.summary.updatedProfileFields).toEqual([
        'summary',
        'locationCity',
        'locationCountry',
        'desiredRoles',
      ]);
      expect(mockPrismaService.profile.update).toHaveBeenCalledWith({
        where: { id: 'prof-sync-1' },
        data: expect.not.objectContaining({ headline: expect.anything() }),
      });
      expect(result.summary.skippedExperiences).toBe(1);
      expect(result.summary.addedExperiences).toBe(1);
      expect(result.summary.skippedEducations).toBe(1);
      expect(result.summary.addedEducations).toBe(1);
      expect(result.summary.upsertedSkills).toBe(2);
      expect(mockPrismaService.education.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          institution: 'Institut Teknologi Bandung',
          gpa: null,
          startDate: new Date(Date.UTC(2020, 0, 1)),
          endDate: new Date(Date.UTC(2024, 6, 1)),
        }),
      });
      expect(mockPrismaService.starStory.create).not.toHaveBeenCalled();
    });

    it('should overwrite existing profile fields when overwriteProfileFields is true', async () => {
      const existingProfile = {
        id: 'prof-overwrite',
        userId: 'user-ov-1',
        headline: 'Old Headline',
        summary: 'Old Summary',
        locationCity: 'Bandung',
        locationCountry: 'Indonesia',
        desiredRoles: ['Old Role'],
        workExperiences: [],
        educations: [],
        skills: [],
        starStories: [],
      };

      mockPrismaService.profile.findUnique.mockResolvedValue(existingProfile);
      mockPrismaService.profile.update.mockResolvedValue({
        ...existingProfile,
        headline: 'New Extracted Headline',
      });

      const result = await service.syncFromParsedCv(
        'user-ov-1',
        {
          headline: 'New Extracted Headline',
          summary: 'Updated Summary',
          desiredRoles: ['Backend Engineer'],
        },
        { overwriteProfileFields: true },
      );

      expect(result.summary.updatedProfileFields).toEqual(['headline', 'summary', 'desiredRoles']);
      expect(mockPrismaService.profile.update).toHaveBeenCalledWith({
        where: { id: 'prof-overwrite' },
        data: {
          headline: 'New Extracted Headline',
          summary: 'Updated Summary',
          desiredRoles: ['Backend Engineer'],
        },
      });
    });
  });
});
