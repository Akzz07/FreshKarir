import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ApplicationStage, JobApplication, Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import {
  CreateApplicationDto,
  UpdateApplicationDto,
  UpdateApplicationStageDto,
} from './dto/applications.dto';

export interface SerializedJobApplication {
  readonly id: string;
  readonly userId: string;
  readonly jobAnalysisEvaluationId: string | null;
  readonly resumeId: string | null;
  readonly coverLetterId: string | null;
  readonly company: string;
  readonly position: string;
  readonly location: string;
  readonly salaryRange: string | null;
  readonly matchScore: number;
  readonly decision: string;
  readonly stage: ApplicationStage;
  readonly appliedDate: string | null;
  readonly interviewDate: string | null;
  readonly deadlineDate: string | null;
  readonly linkedResumeVersion: string | null;
  readonly linkedCoverLetter: boolean;
  readonly notes: string | null;
  readonly portalUrl: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ApplicationFunnelMetrics {
  readonly totalSaved: number;
  readonly totalApplied: number;
  readonly totalScreening: number;
  readonly totalInterview: number;
  readonly totalOffer: number;
  readonly totalRejected: number;
  readonly interviewRate: number;
  readonly offerRate: number;
}

@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private serialize(app: JobApplication): SerializedJobApplication {
    return {
      ...app,
      matchScore: Number(app.matchScore),
    };
  }

  private calculateFunnel(
    apps: ReadonlyArray<{ stage: ApplicationStage }>,
  ): ApplicationFunnelMetrics {
    const totalSaved = apps.filter((a) => a.stage === ApplicationStage.SAVED).length;
    const totalApplied = apps.filter((a) => a.stage === ApplicationStage.APPLIED).length;
    const totalScreening = apps.filter((a) => a.stage === ApplicationStage.SCREENING).length;
    const totalInterview = apps.filter((a) => a.stage === ApplicationStage.INTERVIEW).length;
    const totalOffer = apps.filter((a) => a.stage === ApplicationStage.OFFER).length;
    const totalRejected = apps.filter((a) => a.stage === ApplicationStage.REJECTED).length;

    const totalSubmitted = apps.filter((a) => a.stage !== ApplicationStage.SAVED).length;
    const reachedInterviewOrOffer = totalInterview + totalOffer;

    const interviewRate =
      totalSubmitted > 0 ? Math.round((reachedInterviewOrOffer / totalSubmitted) * 100) : 0;
    const offerRate =
      reachedInterviewOrOffer > 0 ? Math.round((totalOffer / reachedInterviewOrOffer) * 100) : 0;

    return {
      totalSaved,
      totalApplied,
      totalScreening,
      totalInterview,
      totalOffer,
      totalRejected,
      interviewRate,
      offerRate,
    };
  }

  private async verifyLinkedReferences(
    userId: string,
    refs: {
      jobAnalysisEvaluationId?: string;
      resumeId?: string;
      coverLetterId?: string;
    },
  ): Promise<void> {
    if (refs.jobAnalysisEvaluationId) {
      const evalDoc = await this.prisma.jobAnalysisEvaluation.findFirst({
        where: { id: refs.jobAnalysisEvaluationId, userId },
        select: { id: true },
      });
      if (!evalDoc) {
        throw new NotFoundException(
          `Job analysis evaluation not found or unauthorized: ${refs.jobAnalysisEvaluationId}`,
        );
      }
    }

    if (refs.resumeId) {
      const resumeDoc = await this.prisma.resume.findFirst({
        where: { id: refs.resumeId, userId },
        select: { id: true },
      });
      if (!resumeDoc) {
        throw new NotFoundException(`Resume not found or unauthorized: ${refs.resumeId}`);
      }
    }

    if (refs.coverLetterId) {
      const coverLetterDoc = await this.prisma.coverLetter.findFirst({
        where: { id: refs.coverLetterId, userId },
        select: { id: true },
      });
      if (!coverLetterDoc) {
        throw new NotFoundException(
          `Cover letter not found or unauthorized: ${refs.coverLetterId}`,
        );
      }
    }
  }

  private async findOwnedOrThrow(userId: string, id: string): Promise<JobApplication> {
    const app = await this.prisma.jobApplication.findFirst({
      where: { id, userId },
    });
    if (!app) {
      throw new NotFoundException(`Application card not found: ${id}`);
    }
    return app;
  }

  private todayIsoDate(): string {
    return new Date().toISOString().split('T')[0] ?? new Date().toISOString().slice(0, 10);
  }

  async listApplications(userId: string): Promise<{
    items: SerializedJobApplication[];
    funnel: ApplicationFunnelMetrics;
  }> {
    const records = await this.prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });

    return {
      items: records.map((record) => this.serialize(record)),
      funnel: this.calculateFunnel(records),
    };
  }

  async createApplication(
    userId: string,
    dto: CreateApplicationDto,
  ): Promise<SerializedJobApplication> {
    await this.verifyLinkedReferences(userId, {
      jobAnalysisEvaluationId: dto.jobAnalysisEvaluationId,
      resumeId: dto.resumeId,
      coverLetterId: dto.coverLetterId,
    });

    const stage = dto.stage ?? ApplicationStage.SAVED;
    const appliedDate =
      dto.appliedDate ?? (stage !== ApplicationStage.SAVED ? this.todayIsoDate() : null);

    const created = await this.prisma.jobApplication.create({
      data: {
        userId,
        jobAnalysisEvaluationId: dto.jobAnalysisEvaluationId ?? null,
        resumeId: dto.resumeId ?? null,
        coverLetterId: dto.coverLetterId ?? null,
        company: dto.company.trim(),
        position: dto.position.trim(),
        location: dto.location?.trim() || 'Indonesia',
        salaryRange: dto.salaryRange?.trim() || null,
        matchScore: new Prisma.Decimal(dto.matchScore ?? 4.0),
        decision: dto.decision?.trim() || 'Apply',
        stage,
        appliedDate,
        interviewDate: dto.interviewDate?.trim() || null,
        deadlineDate: dto.deadlineDate?.trim() || null,
        linkedResumeVersion: dto.linkedResumeVersion?.trim() || null,
        linkedCoverLetter: dto.linkedCoverLetter ?? false,
        notes: dto.notes?.trim() || null,
        portalUrl: dto.portalUrl?.trim() || null,
      },
    });

    this.logger.log(
      `Created application [${created.id}] (${created.company}) for user [${userId}]`,
    );
    return this.serialize(created);
  }

  async updateStage(
    userId: string,
    id: string,
    dto: UpdateApplicationStageDto,
  ): Promise<SerializedJobApplication> {
    const existing = await this.findOwnedOrThrow(userId, id);

    const shouldAutoSetAppliedDate =
      existing.stage === ApplicationStage.SAVED &&
      dto.stage !== ApplicationStage.SAVED &&
      !existing.appliedDate;

    const updated = await this.prisma.jobApplication.update({
      where: { id: existing.id },
      data: {
        stage: dto.stage,
        ...(shouldAutoSetAppliedDate ? { appliedDate: this.todayIsoDate() } : {}),
      },
    });

    return this.serialize(updated);
  }

  async updateApplication(
    userId: string,
    id: string,
    dto: UpdateApplicationDto,
  ): Promise<SerializedJobApplication> {
    const existing = await this.findOwnedOrThrow(userId, id);

    await this.verifyLinkedReferences(userId, {
      jobAnalysisEvaluationId: dto.jobAnalysisEvaluationId,
      resumeId: dto.resumeId,
      coverLetterId: dto.coverLetterId,
    });

    const nextStage = dto.stage ?? existing.stage;
    const nextAppliedDate =
      dto.appliedDate !== undefined
        ? dto.appliedDate
        : existing.stage === ApplicationStage.SAVED &&
            nextStage !== ApplicationStage.SAVED &&
            !existing.appliedDate
          ? this.todayIsoDate()
          : existing.appliedDate;

    const updated = await this.prisma.jobApplication.update({
      where: { id: existing.id },
      data: {
        ...(dto.company !== undefined ? { company: dto.company.trim() } : {}),
        ...(dto.position !== undefined ? { position: dto.position.trim() } : {}),
        ...(dto.location !== undefined ? { location: dto.location.trim() } : {}),
        ...(dto.salaryRange !== undefined ? { salaryRange: dto.salaryRange } : {}),
        ...(dto.matchScore !== undefined ? { matchScore: new Prisma.Decimal(dto.matchScore) } : {}),
        ...(dto.decision !== undefined ? { decision: dto.decision } : {}),
        ...(dto.stage !== undefined ? { stage: dto.stage } : {}),
        ...(nextAppliedDate !== existing.appliedDate ? { appliedDate: nextAppliedDate } : {}),
        ...(dto.interviewDate !== undefined ? { interviewDate: dto.interviewDate } : {}),
        ...(dto.deadlineDate !== undefined ? { deadlineDate: dto.deadlineDate } : {}),
        ...(dto.linkedResumeVersion !== undefined
          ? { linkedResumeVersion: dto.linkedResumeVersion }
          : {}),
        ...(dto.linkedCoverLetter !== undefined
          ? { linkedCoverLetter: dto.linkedCoverLetter }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
        ...(dto.portalUrl !== undefined ? { portalUrl: dto.portalUrl } : {}),
        ...(dto.jobAnalysisEvaluationId !== undefined
          ? { jobAnalysisEvaluationId: dto.jobAnalysisEvaluationId }
          : {}),
        ...(dto.resumeId !== undefined ? { resumeId: dto.resumeId } : {}),
        ...(dto.coverLetterId !== undefined ? { coverLetterId: dto.coverLetterId } : {}),
      },
    });

    return this.serialize(updated);
  }

  async deleteApplication(userId: string, id: string): Promise<{ deleted: boolean; id: string }> {
    const existing = await this.findOwnedOrThrow(userId, id);
    await this.prisma.jobApplication.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id };
  }
}
