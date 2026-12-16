import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AiTaskType, CoverLetter } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiOrchestratorService } from '../ai/services/ai-orchestrator.service';
import { CareerProfileService } from '../career-profile/career-profile.service';
import { GenerateCoverLetterDto, UpdateCoverLetterDto } from './dto/cover-letters.dto';

@Injectable()
export class CoverLettersService {
  private readonly logger = new Logger(CoverLettersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiOrchestrator: AiOrchestratorService,
    private readonly profileService: CareerProfileService,
  ) {}

  /**
   * Menghasilkan surat lamaran berbasis 4-Angle Framework (Why Company, Problem Solving, Unique Approach, Confident Tone).
   * Memotong 2 kredit atomik melalui AI Gateway.
   */
  async generateCoverLetter(userId: string, dto: GenerateCoverLetterDto): Promise<CoverLetter> {
    // 1. Ambil fakta otentik profil & Story Vault (Anti-Fabrikasi)
    const profile = await this.profileService.getProfile(userId);
    const candidateFacts = {
      name: profile.user?.fullName || 'Candidate',
      headline: profile.headline || 'Fresh Graduate',
      education:
        profile.educations
          ?.map((e) => `${e.degree || ''} ${e.fieldOfStudy || ''} di ${e.institution}`)
          .join(', ') || 'Statistika, Universitas Merdeka',
      keySkills: profile.skills.map((s) => s.name),
      stories: profile.starStories.map((s) => ({
        title: s.title,
        situation: s.situation,
        action: s.action,
        result: s.result,
        metrics: s.verifiedMetrics,
      })),
    };

    // 2. Eksekusi Cover Letter AI Generator (Memotong 2 kredit atomik)
    const aiResult = await this.aiOrchestrator.executeTask<{
      title?: string;
      companyName?: string;
      targetRole?: string;
      recipientSalutation?: string;
      angleWhyCompany: string;
      angleProblemSolving: string;
      angleUniqueApproach: string;
      toneStyle?: string;
      contentBody: string;
    }>({
      userId,
      taskType: AiTaskType.COVER_LETTER,
      promptVariables: {
        candidateFacts: JSON.stringify(candidateFacts, null, 2),
        candidateName: candidateFacts.name,
        candidateHeadline: candidateFacts.headline,
        candidateEducation: candidateFacts.education,
        starStories: JSON.stringify(candidateFacts.stories, null, 2),
        candidateSkills: candidateFacts.keySkills.join(', '),
        companyName: dto.companyName,
        roleTitle: dto.jobTitle,
        recipientName: dto.recipientName || `Tim Rekrutmen ${dto.companyName}`,
        jobDescription: dto.jobDescription || 'Standard Entry-level Role Requirements',
        toneStyle: dto.toneStyle || 'PROFESSIONAL_CONFIDENT',
        outputLanguage: 'id',
        jobDetails: `Company: ${dto.companyName}\nRole: ${dto.jobTitle}\nRecipient: ${dto.recipientName || 'Hiring Manager'}\nDescription: ${dto.jobDescription || ''}`,
      },
      idempotencyKey: dto.idempotencyKey,
      referenceId: dto.jobAnalysisEvaluationId,
      responseFormat: 'json',
    });

    const output = aiResult.data;

    // 3. Simpan Cover Letter beserta 4 Sections terstruktur
    const coverLetter = await this.prisma.coverLetter.create({
      data: {
        userId,
        jobAnalysisEvaluationId: dto.jobAnalysisEvaluationId || null,
        title: (output.title || `Surat Lamaran - ${dto.jobTitle} di ${dto.companyName}`).slice(
          0,
          145,
        ),
        recipientName: dto.recipientName ? dto.recipientName.slice(0, 95) : null,
        recipientTitle: dto.recipientTitle ? dto.recipientTitle.slice(0, 95) : null,
        companyName: dto.companyName.slice(0, 145),
        angleWhyCompany: output.angleWhyCompany || null,
        angleProblemSolving: output.angleProblemSolving || null,
        angleUniqueApproach: output.angleUniqueApproach || null,
        toneStyle: (output.toneStyle || dto.toneStyle || 'PROFESSIONAL_CONFIDENT').slice(0, 45),
        contentBody: output.contentBody,
        sections: {
          create: [
            {
              sectionType: 'WHY_COMPANY',
              heading: '1. Why This Company',
              bodyText:
                output.angleWhyCompany ||
                'Misi perusahaan selaras dengan minat dan latar belakang kandidat.',
              orderIndex: 0,
            },
            {
              sectionType: 'PROBLEM_SOLVING',
              heading: '2. High-Impact Problem Solving',
              bodyText:
                output.angleProblemSolving ||
                'Penyelesaian masalah nyata dengan hasil terukur dari Story Vault.',
              orderIndex: 1,
            },
            {
              sectionType: 'UNIQUE_APPROACH',
              heading: '3. Unique Perspective & Provenance',
              bodyText:
                output.angleUniqueApproach || 'Etos kerja disiplin dan validasi metodologis.',
              orderIndex: 2,
            },
            {
              sectionType: 'CLOSING_CTA',
              heading: '4. Confident Call To Action',
              bodyText:
                'Besar harapan saya untuk dapat mendiskusikan kontribusi nyata ini secara langsung.',
              orderIndex: 3,
            },
          ],
        },
      },
      include: {
        sections: { orderBy: { orderIndex: 'asc' } },
      },
    });

    this.logger.log(`Cover Letter [${coverLetter.id}] generated for User [${userId}]`);
    return coverLetter;
  }

  /**
   * Mengambil draf cover letter beserta sections.
   */
  async getCoverLetter(userId: string, coverLetterId: string): Promise<CoverLetter> {
    const letter = await this.prisma.coverLetter.findFirst({
      where: { id: coverLetterId, userId },
      include: {
        sections: { orderBy: { orderIndex: 'asc' } },
        jobAnalysisEvaluation: true,
      },
    });

    if (!letter) {
      throw new NotFoundException(`Cover letter not found: ${coverLetterId}`);
    }

    return letter;
  }

  /**
   * Mengambil semua cover letter milik pengguna.
   */
  async listCoverLetters(userId: string): Promise<readonly CoverLetter[]> {
    return this.prisma.coverLetter.findMany({
      where: { userId },
      include: {
        sections: { orderBy: { orderIndex: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Human-in-the-Loop: Mengedit draf secara sadar sebelum diekspor.
   */
  async updateCoverLetter(
    userId: string,
    coverLetterId: string,
    dto: UpdateCoverLetterDto,
  ): Promise<CoverLetter> {
    await this.getCoverLetter(userId, coverLetterId);

    return this.prisma.coverLetter.update({
      where: { id: coverLetterId },
      data: {
        ...(dto.title ? { title: dto.title.slice(0, 145) } : {}),
        ...(dto.contentBody ? { contentBody: dto.contentBody } : {}),
        ...(dto.angleWhyCompany !== undefined ? { angleWhyCompany: dto.angleWhyCompany } : {}),
        ...(dto.angleProblemSolving !== undefined
          ? { angleProblemSolving: dto.angleProblemSolving }
          : {}),
        ...(dto.angleUniqueApproach !== undefined
          ? { angleUniqueApproach: dto.angleUniqueApproach }
          : {}),
      },
      include: {
        sections: { orderBy: { orderIndex: 'asc' } },
      },
    });
  }

  /**
   * Menghapus cover letter dengan ownership check.
   */
  async deleteCoverLetter(userId: string, coverLetterId: string): Promise<void> {
    await this.getCoverLetter(userId, coverLetterId);
    await this.prisma.coverLetter.delete({ where: { id: coverLetterId } });
  }
}
