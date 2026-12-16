import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  Education,
  EmploymentType,
  ProficiencyLevel,
  Profile,
  Skill,
  SkillCategory,
  StarStory,
  User,
  WorkExperience,
} from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateExperienceDto } from './dto/create-experience.dto';
import { CreateEducationDto } from './dto/create-education.dto';
import { CreateSkillDto } from './dto/create-skill.dto';
import { CreateStarStoryDto } from './dto/create-star-story.dto';

export type FullProfile = Profile & {
  user?: User | null;
  workExperiences: WorkExperience[];
  educations: Education[];
  skills: Skill[];
  starStories: StarStory[];
};

export interface ParsedCvSkillInput {
  readonly name?: string | null;
  readonly category?: string | null;
  readonly proficiencyLevel?: string | null;
  readonly yearsOfExperience?: number | null;
}

export interface ParsedCvExperienceInput {
  readonly companyName?: string | null;
  readonly jobTitle?: string | null;
  readonly employmentType?: string | null;
  readonly location?: string | null;
  readonly isCurrent?: boolean | null;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
  readonly description?: string | null;
  readonly skillsUsed?: readonly string[] | null;
}

export interface ParsedCvEducationInput {
  readonly institution?: string | null;
  readonly degree?: string | null;
  readonly fieldOfStudy?: string | null;
  readonly gpa?: number | string | null;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
  readonly activities?: string | null;
}

export interface ParsedCvSyncInput {
  readonly headline?: string | null;
  readonly summary?: string | null;
  readonly locationCity?: string | null;
  readonly locationCountry?: string | null;
  readonly desiredRoles?: readonly string[] | null;
  readonly skills?: readonly (ParsedCvSkillInput | string)[] | null;
  readonly experiences?: readonly ParsedCvExperienceInput[] | null;
  readonly educations?: readonly ParsedCvEducationInput[] | null;
}

export interface SyncFromParsedCvSummary {
  readonly updatedProfileFields: string[];
  readonly addedExperiences: number;
  readonly skippedExperiences: number;
  readonly addedEducations: number;
  readonly skippedEducations: number;
  readonly upsertedSkills: number;
}

export interface SyncFromParsedCvResult {
  readonly summary: SyncFromParsedCvSummary;
  readonly profile: FullProfile;
}

@Injectable()
export class CareerProfileService {
  private readonly logger = new Logger(CareerProfileService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Mengambil atau membuat profile karier lengkap (Single Source of Truth Anti-Fabrikasi).
   */
  async getProfile(userId: string): Promise<FullProfile> {
    let profile = await this.prisma.profile.findUnique({
      where: { userId },
      include: {
        user: true,
        workExperiences: { orderBy: { startDate: 'desc' } },
        educations: { orderBy: { startDate: 'desc' } },
        skills: { orderBy: { name: 'asc' } },
        starStories: {
          include: { tags: true, associatedExperience: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!profile) {
      profile = await this.prisma.profile.create({
        data: {
          userId,
          currency: 'IDR',
          desiredRoles: [],
        },
        include: {
          user: true,
          workExperiences: true,
          educations: true,
          skills: true,
          starStories: {
            include: { tags: true, associatedExperience: true },
          },
        },
      });
    }

    return profile;
  }

  /**
   * Memperbarui informasi umum profil kandidat.
   */
  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<Profile> {
    const profile = await this.getProfile(userId);

    return this.prisma.profile.update({
      where: { id: profile.id },
      data: {
        ...dto,
      },
    });
  }

  /**
   * Menambahkan riwayat pekerjaan.
   */
  async addExperience(userId: string, dto: CreateExperienceDto): Promise<WorkExperience> {
    const profile = await this.getProfile(userId);

    return this.prisma.workExperience.create({
      data: {
        profileId: profile.id,
        companyName: dto.companyName,
        jobTitle: dto.jobTitle,
        employmentType: dto.employmentType,
        location: dto.location,
        isCurrent: dto.isCurrent ?? false,
        startDate: new Date(dto.startDate),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        description: dto.description,
        skillsUsed: dto.skillsUsed ?? [],
      },
    });
  }

  /**
   * Menghapus riwayat pekerjaan dengan ownership check.
   */
  async removeExperience(userId: string, experienceId: string): Promise<void> {
    const profile = await this.getProfile(userId);
    const exp = await this.prisma.workExperience.findFirst({
      where: { id: experienceId, profileId: profile.id },
    });
    if (!exp) {
      throw new NotFoundException(`Experience not found or access denied: ${experienceId}`);
    }
    await this.prisma.workExperience.delete({ where: { id: experienceId } });
  }

  /**
   * Menambahkan riwayat pendidikan.
   */
  async addEducation(userId: string, dto: CreateEducationDto): Promise<Education> {
    const profile = await this.getProfile(userId);

    return this.prisma.education.create({
      data: {
        profileId: profile.id,
        institution: dto.institution,
        degree: dto.degree,
        fieldOfStudy: dto.fieldOfStudy,
        startDate: new Date(dto.startDate),
        endDate: dto.endDate ? new Date(dto.endDate) : null,
        gpa: dto.gpa !== undefined ? dto.gpa : null,
      },
    });
  }

  /**
   * Menghapus riwayat pendidikan dengan ownership check.
   */
  async removeEducation(userId: string, educationId: string): Promise<void> {
    const profile = await this.getProfile(userId);
    const edu = await this.prisma.education.findFirst({
      where: { id: educationId, profileId: profile.id },
    });
    if (!edu) {
      throw new NotFoundException(`Education not found or access denied: ${educationId}`);
    }
    await this.prisma.education.delete({ where: { id: educationId } });
  }

  /**
   * Menambahkan keahlian teknis/soft skills.
   */
  async addSkill(userId: string, dto: CreateSkillDto): Promise<Skill> {
    const profile = await this.getProfile(userId);

    return this.prisma.skill.upsert({
      where: {
        profileId_name: {
          profileId: profile.id,
          name: dto.name,
        },
      },
      create: {
        profileId: profile.id,
        name: dto.name,
        category: dto.category,
        proficiencyLevel: dto.proficiencyLevel,
        yearsOfExperience: dto.yearsOfExperience,
      },
      update: {
        category: dto.category,
        proficiencyLevel: dto.proficiencyLevel,
        yearsOfExperience: dto.yearsOfExperience,
      },
    });
  }

  /**
   * Menghapus keahlian teknis dengan ownership check.
   */
  async removeSkill(userId: string, skillId: string): Promise<void> {
    const profile = await this.getProfile(userId);
    const skill = await this.prisma.skill.findFirst({
      where: { id: skillId, profileId: profile.id },
    });
    if (!skill) {
      throw new NotFoundException(`Skill not found or access denied: ${skillId}`);
    }
    await this.prisma.skill.delete({ where: { id: skillId } });
  }

  /**
   * Menambahkan STAR Story (Situation, Task, Action, Result + Verified Metrics).
   */
  async createStarStory(userId: string, dto: CreateStarStoryDto): Promise<StarStory> {
    const profile = await this.getProfile(userId);

    const metricsData = Array.isArray(dto.verifiedMetrics) ? dto.verifiedMetrics : [];

    const story = await this.prisma.starStory.create({
      data: {
        profileId: profile.id,
        title: dto.title,
        situation: dto.situation,
        task: dto.task,
        action: dto.action,
        result: dto.result,
        reflection: dto.reflection,
        verifiedMetrics: metricsData,
        associatedExperienceId: dto.associatedExperienceId || null,
        tags: dto.tags
          ? {
              create: dto.tags.map((tagName) => ({ name: tagName })),
            }
          : undefined,
      },
      include: {
        tags: true,
      },
    });

    this.logger.log(`Created STAR Story [${story.id}] for User [${userId}] with verified metrics.`);
    return story;
  }

  /**
   * Mengambil semua STAR Story milik pengguna.
   */
  async getStarStories(userId: string): Promise<readonly StarStory[]> {
    const profile = await this.getProfile(userId);
    return this.prisma.starStory.findMany({
      where: { profileId: profile.id },
      include: { tags: true, associatedExperience: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Menghapus STAR Story dengan ownership check ketat.
   */
  async deleteStarStory(userId: string, storyId: string): Promise<void> {
    const profile = await this.getProfile(userId);

    const story = await this.prisma.starStory.findFirst({
      where: { id: storyId, profileId: profile.id },
    });

    if (!story) {
      throw new NotFoundException(`Star story not found or access denied: ${storyId}`);
    }

    await this.prisma.starStory.delete({
      where: { id: storyId },
    });
  }

  /**
   * Menyinkronkan fakta hasil parsing CV (AI CV_PARSING) ke CareerProfile secara idempoten.
   * Menjaga prinsip Anti-Fabrikasi: tidak mengarang StarStory otomatis dan mencegah duplikasi data.
   */
  async syncFromParsedCv(
    userId: string,
    parsed: ParsedCvSyncInput,
    options?: { overwriteProfileFields?: boolean },
  ): Promise<SyncFromParsedCvResult> {
    const profile = await this.getProfile(userId);
    const overwrite = options?.overwriteProfileFields === true;

    const updatedProfileFields: string[] = [];
    const profileUpdateData: Record<string, unknown> = {};

    const nextHeadline = this.truncateSafe(parsed.headline, 200);
    if (nextHeadline && (overwrite || !profile.headline?.trim())) {
      profileUpdateData['headline'] = nextHeadline;
      updatedProfileFields.push('headline');
    }

    const nextSummary = this.truncateSafe(parsed.summary, 4000);
    if (nextSummary && (overwrite || !profile.summary?.trim())) {
      profileUpdateData['summary'] = nextSummary;
      updatedProfileFields.push('summary');
    }

    const nextCity = this.truncateSafe(parsed.locationCity, 100);
    if (nextCity && (overwrite || !profile.locationCity?.trim())) {
      profileUpdateData['locationCity'] = nextCity;
      updatedProfileFields.push('locationCity');
    }

    const nextCountry = this.truncateSafe(parsed.locationCountry, 100);
    if (nextCountry && (overwrite || !profile.locationCountry?.trim())) {
      profileUpdateData['locationCountry'] = nextCountry;
      updatedProfileFields.push('locationCountry');
    }

    const incomingRoles = Array.isArray(parsed.desiredRoles)
      ? Array.from(
          new Set(
            parsed.desiredRoles
              .map((r) => (typeof r === 'string' ? r.trim() : ''))
              .filter((r) => r.length > 0),
          ),
        ).slice(0, 10)
      : [];
    const currentRoles = Array.isArray(profile.desiredRoles) ? profile.desiredRoles : [];
    if (incomingRoles.length > 0 && (overwrite || currentRoles.length === 0)) {
      profileUpdateData['desiredRoles'] = incomingRoles;
      updatedProfileFields.push('desiredRoles');
    }

    if (updatedProfileFields.length > 0) {
      await this.prisma.profile.update({
        where: { id: profile.id },
        data: profileUpdateData,
      });
    }

    // 2. Sinkronisasi Work Experiences (Anti-duplikasi companyName::jobTitle)
    const existingExpKeys = new Set(
      (profile.workExperiences ?? []).map((e) =>
        this.normalizeKey(`${e.companyName}::${e.jobTitle}`),
      ),
    );
    let addedExperiences = 0;
    let skippedExperiences = 0;

    if (Array.isArray(parsed.experiences)) {
      for (const exp of parsed.experiences) {
        const companyName = this.truncateSafe(exp?.companyName, 150);
        const jobTitle = this.truncateSafe(exp?.jobTitle, 150);
        if (!companyName || !jobTitle) {
          skippedExperiences += 1;
          continue;
        }

        const dedupKey = this.normalizeKey(`${companyName}::${jobTitle}`);
        if (existingExpKeys.has(dedupKey)) {
          skippedExperiences += 1;
          continue;
        }
        existingExpKeys.add(dedupKey);

        const parsedStart = this.parseFlexibleDate(exp.startDate) ?? new Date();
        const isCurrent = Boolean(exp.isCurrent);
        const parsedEnd = isCurrent ? null : this.parseFlexibleDate(exp.endDate);

        await this.prisma.workExperience.create({
          data: {
            profileId: profile.id,
            companyName,
            jobTitle,
            employmentType: this.normalizeEmploymentType(exp.employmentType),
            location: this.truncateSafe(exp.location, 100),
            isCurrent,
            startDate: parsedStart,
            endDate: parsedEnd,
            description: this.truncateSafe(exp.description, 4000),
            skillsUsed: Array.isArray(exp.skillsUsed)
              ? exp.skillsUsed
                  .map((s: unknown) => (typeof s === 'string' ? s.trim() : ''))
                  .filter((s: string) => s.length > 0)
                  .slice(0, 20)
              : [],
          },
        });
        addedExperiences += 1;
      }
    }

    // 3. Sinkronisasi Educations (Anti-duplikasi institution::degree::fieldOfStudy)
    const existingEduKeys = new Set(
      (profile.educations ?? []).map((e) =>
        this.normalizeKey(`${e.institution}::${e.degree}::${e.fieldOfStudy}`),
      ),
    );
    let addedEducations = 0;
    let skippedEducations = 0;

    if (Array.isArray(parsed.educations)) {
      for (const edu of parsed.educations) {
        const institution = this.truncateSafe(edu?.institution, 150);
        const degree = this.truncateSafe(edu?.degree, 100);
        const fieldOfStudy = this.truncateSafe(edu?.fieldOfStudy, 100);
        if (!institution || !degree || !fieldOfStudy) {
          skippedEducations += 1;
          continue;
        }

        const dedupKey = this.normalizeKey(`${institution}::${degree}::${fieldOfStudy}`);
        if (existingEduKeys.has(dedupKey)) {
          skippedEducations += 1;
          continue;
        }
        existingEduKeys.add(dedupKey);

        const parsedStart = this.parseFlexibleDate(edu.startDate) ?? new Date();
        const parsedEnd = this.parseFlexibleDate(edu.endDate);
        const numericGpa =
          typeof edu.gpa === 'number'
            ? edu.gpa
            : typeof edu.gpa === 'string'
              ? parseFloat(edu.gpa)
              : NaN;
        const safeGpa =
          Number.isFinite(numericGpa) && numericGpa >= 0 && numericGpa <= 4.0
            ? Number(numericGpa.toFixed(2))
            : null;

        await this.prisma.education.create({
          data: {
            profileId: profile.id,
            institution,
            degree,
            fieldOfStudy,
            gpa: safeGpa,
            startDate: parsedStart,
            endDate: parsedEnd,
            activities: this.truncateSafe(edu.activities, 2000),
          },
        });
        addedEducations += 1;
      }
    }

    // 4. Sinkronisasi Skills (Idempotent Upsert per nama unik)
    let upsertedSkills = 0;
    const seenSkillNames = new Set<string>();
    if (Array.isArray(parsed.skills)) {
      for (const rawSkill of parsed.skills) {
        const skillName =
          typeof rawSkill === 'string'
            ? this.truncateSafe(rawSkill, 100)
            : this.truncateSafe(rawSkill?.name, 100);
        if (!skillName) continue;

        const lowerSkill = skillName.toLowerCase();
        if (seenSkillNames.has(lowerSkill)) continue;
        seenSkillNames.add(lowerSkill);

        const category =
          typeof rawSkill === 'string'
            ? SkillCategory.TECHNICAL
            : this.normalizeSkillCategory(rawSkill?.category);
        const proficiencyLevel =
          typeof rawSkill === 'string'
            ? ProficiencyLevel.INTERMEDIATE
            : this.normalizeProficiencyLevel(rawSkill?.proficiencyLevel);
        const yearsRaw = typeof rawSkill === 'string' ? null : rawSkill?.yearsOfExperience;
        const safeYears =
          typeof yearsRaw === 'number' &&
          Number.isFinite(yearsRaw) &&
          yearsRaw >= 0 &&
          yearsRaw <= 50
            ? Number(yearsRaw.toFixed(1))
            : null;

        await this.prisma.skill.upsert({
          where: {
            profileId_name: {
              profileId: profile.id,
              name: skillName,
            },
          },
          create: {
            profileId: profile.id,
            name: skillName,
            category,
            proficiencyLevel,
            yearsOfExperience: safeYears,
          },
          update: {
            category,
            proficiencyLevel,
            ...(safeYears !== null ? { yearsOfExperience: safeYears } : {}),
          },
        });
        upsertedSkills += 1;
      }
    }

    const updatedProfile = await this.getProfile(userId);
    this.logger.log(
      `Synced CV profile for User [${userId}]: fields=[${updatedProfileFields.join(',')}], exp=+${addedExperiences}/skip=${skippedExperiences}, edu=+${addedEducations}/skip=${skippedEducations}, skills=${upsertedSkills}`,
    );

    return {
      summary: {
        updatedProfileFields,
        addedExperiences,
        skippedExperiences,
        addedEducations,
        skippedEducations,
        upsertedSkills,
      },
      profile: updatedProfile,
    };
  }

  private normalizeKey(raw: string): string {
    return raw.toLowerCase().replace(/\s+/g, ' ').trim();
  }

  private truncateSafe(value: string | null | undefined, maxLen: number): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    return trimmed.slice(0, maxLen);
  }

  private parseFlexibleDate(value?: string | null): Date | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;

    const lower = trimmed.toLowerCase();
    if (lower === 'present' || lower === 'sekarang' || lower === 'saat ini' || lower === 'now') {
      return null;
    }

    const yearOnly = /^(\d{4})$/.exec(trimmed);
    if (yearOnly && yearOnly[1]) {
      return new Date(Date.UTC(Number(yearOnly[1]), 0, 1));
    }

    const yearMonth = /^(\d{4})-(\d{1,2})$/.exec(trimmed);
    if (yearMonth && yearMonth[1] && yearMonth[2]) {
      const month = Math.min(12, Math.max(1, Number(yearMonth[2])));
      return new Date(Date.UTC(Number(yearMonth[1]), month - 1, 1));
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    return parsed;
  }

  private normalizeEmploymentType(raw?: string | null): EmploymentType {
    const val = (raw || '').toUpperCase().trim();
    if (val === 'PART_TIME' || val.includes('PART')) return EmploymentType.PART_TIME;
    if (val === 'CONTRACT' || val.includes('KONTRAK')) return EmploymentType.CONTRACT;
    if (val === 'INTERNSHIP' || val.includes('INTERN') || val.includes('MAGANG')) {
      return EmploymentType.INTERNSHIP;
    }
    if (val === 'FREELANCE' || val.includes('LEPAS')) return EmploymentType.FREELANCE;
    return EmploymentType.FULL_TIME;
  }

  private normalizeSkillCategory(raw?: string | null): SkillCategory {
    const val = (raw || '').toUpperCase().trim();
    if (val === 'SOFT_SKILL' || val.includes('SOFT')) return SkillCategory.SOFT_SKILL;
    if (val === 'LANGUAGE' || val.includes('BAHASA')) return SkillCategory.LANGUAGE;
    if (val === 'TOOL' || val.includes('TOOLS')) return SkillCategory.TOOL;
    return SkillCategory.TECHNICAL;
  }

  private normalizeProficiencyLevel(raw?: string | null): ProficiencyLevel {
    const val = (raw || '').toUpperCase().trim();
    if (val === 'BEGINNER' || val.includes('PEMULA')) return ProficiencyLevel.BEGINNER;
    if (val === 'ADVANCED' || val.includes('MAHIR')) return ProficiencyLevel.ADVANCED;
    if (val === 'EXPERT' || val.includes('AHLI')) return ProficiencyLevel.EXPERT;
    return ProficiencyLevel.INTERMEDIATE;
  }
}
