import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AiTaskType,
  ConfidenceTier,
  JobAnalysisEvaluation,
  LegitimacySignal,
  MatchDecision,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiOrchestratorService } from '../ai/services/ai-orchestrator.service';
import { CareerProfileService, FullProfile } from '../career-profile/career-profile.service';
import { AnalyzeJobDto } from './dto/analyze-job.dto';
import { JobRadarQueryDto } from './dto/job-radar-query.dto';
import {
  extractSkillsFromText,
  JobRadarFeedAdapter,
  PostingLivenessStatus,
  RadarSourceJob,
  RadarSourceTag,
} from './job-radar-feed.adapter';
import { PostingLivenessResult } from './providers/radar-provider.utils';
import { verifyPostingLiveness } from './providers/radar-liveness.util';

export interface RadarScoredJob {
  readonly id: string;
  readonly jobTitle: string;
  readonly companyName: string;
  readonly sourceProvider: string;
  readonly sourceTag: RadarSourceTag;
  readonly sourceUrl: string;
  readonly location: string;
  readonly salaryRange: string;
  readonly employmentType: string;
  readonly requiredSkills: string[];
  readonly globalScore: number;
  readonly finalDecision: 'STRONG_APPLY' | 'APPLY' | 'CONSIDER' | 'SKIP';
  readonly confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  readonly provenanceMatchSummary: string;
  readonly matchedSkills: string[];
  readonly gapSkills: string[];
  readonly ghostJobRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  readonly ghostJobRiskLevel: string;
  readonly postedAt: string;
  readonly rawDescription: string;
  readonly livenessStatus?: PostingLivenessStatus;
  readonly livenessReason?: string;
}

export interface JobRadarFeedResult {
  readonly candidateAnchor: {
    readonly desiredRoles: string[];
    readonly topSkills: string[];
    readonly locationCity: string;
    readonly profileHasSkills: boolean;
  };
  readonly radarMeta: {
    readonly totalAvailable: number;
    readonly liveSourcesActive: boolean;
    readonly activeLiveProviders: string[];
    readonly cached: boolean;
    readonly lastRefreshedAt: string;
    readonly expiredFilteredCount: number;
    readonly staleFilteredCount: number;
  };
  readonly jobs: RadarScoredJob[];
}

@Injectable()
export class JobAnalysisService {
  private readonly logger = new Logger(JobAnalysisService.name);
  private readonly effectiveFeedAdapter: JobRadarFeedAdapter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiOrchestrator: AiOrchestratorService,
    private readonly profileService: CareerProfileService,
    @Optional() private readonly feedAdapter?: JobRadarFeedAdapter,
  ) {
    this.effectiveFeedAdapter = this.feedAdapter ?? new JobRadarFeedAdapter();
  }

  /**
   * Mengevaluasi kecocokan kandidat vs lowongan kerja menggunakan AI 5-Dimensi (memotong 3 kredit atomik).
   */
  async analyzeJob(userId: string, dto: AnalyzeJobDto): Promise<JobAnalysisEvaluation> {
    // 1. Ingesti Job Description dengan deduplikasi hash
    const contentHash = crypto.createHash('sha256').update(dto.rawDescription.trim()).digest('hex');

    const jobDesc = await this.prisma.jobDescription.upsert({
      where: { contentHashSha256: contentHash },
      create: {
        jobTitle: dto.jobTitle,
        companyName: dto.companyName,
        sourceUrl: dto.sourceUrl,
        rawDescription: dto.rawDescription,
        contentHashSha256: contentHash,
      },
      update: {
        jobTitle: dto.jobTitle,
        companyName: dto.companyName,
        sourceUrl: dto.sourceUrl,
      },
    });

    // 2. Ambil fakta otentik profil & Story Vault kandidat (Anti-Fabrikasi)
    const profile = await this.profileService.getProfile(userId);
    const candidateFacts = {
      headline: profile.headline,
      skills: profile.skills.map((s) => s.name),
      experiences: profile.workExperiences.map((e) => ({
        company: e.companyName,
        role: e.jobTitle,
        description: e.description,
      })),
      stories: profile.starStories.map((s) => ({
        title: s.title,
        situation: s.situation,
        action: s.action,
        result: s.result,
        metrics: s.verifiedMetrics,
      })),
    };

    // 3. Eksekusi 5D Fit Matcher melalui AI Gateway (Memotong 3 kredit atomik)
    const aiResult = await this.aiOrchestrator.executeTask<{
      globalScore?: number;
      finalDecision: string;
      confidenceTier: string;
      summaryVerdict?: string;
      cvMatchScore: number;
      targetRoleScore: number;
      marketCompensationScore: number;
      cultureGrowthScore: number;
      redFlagPenalty?: number;
      skillsMatchPercentage: number;
      experienceMatchPercentage: number;
      educationMatchPercentage: number;
      legitimacySignal: string;
      ghostJobRiskLevel: string;
      matchedSkills?: string[];
      missingSkills?: string[];
      tabA_summary?: string;
      tabB_match?: string;
      tabC_level?: string;
      tabD_salary?: string;
      tabE_angles?: string;
      tabF_interview?: string;
      tabG_legitimacy?: string;
      tabH_actionPlan?: string;
      recommendations?: string;
    }>({
      userId,
      taskType: AiTaskType.JOB_ANALYSIS,
      promptVariables: {
        candidateProfile: JSON.stringify(candidateFacts, null, 2),
        jobDescription: `Title: ${dto.jobTitle}\nCompany: ${dto.companyName}\nDescription:\n${dto.rawDescription}`,
      },
      idempotencyKey: dto.idempotencyKey,
      referenceId: jobDesc.id,
      responseFormat: 'json',
    });

    const output = aiResult.data;

    // Normalisasi decision
    let decision: MatchDecision = MatchDecision.CONSIDER;
    if (output.finalDecision === 'STRONG_APPLY') decision = MatchDecision.STRONG_APPLY;
    else if (output.finalDecision === 'APPLY') decision = MatchDecision.APPLY;
    else if (output.finalDecision === 'SKIP') decision = MatchDecision.SKIP;

    // Normalisasi confidence
    let confidence: ConfidenceTier = ConfidenceTier.MEDIUM;
    if (output.confidenceTier === 'HIGH') confidence = ConfidenceTier.HIGH;
    else if (output.confidenceTier === 'LOW') confidence = ConfidenceTier.LOW;

    // Normalisasi legitimacy signal
    let legitimacy: LegitimacySignal = LegitimacySignal.ACTIVE;
    if (output.legitimacySignal === 'SUSPICIOUS') legitimacy = LegitimacySignal.SUSPICIOUS;
    else if (output.legitimacySignal === 'LIKELY_GHOST') legitimacy = LegitimacySignal.LIKELY_GHOST;

    // Hitung globalScore secara presisi
    const calculatedScore = (
      (output.cvMatchScore || 4.0) * 0.3 +
      (output.targetRoleScore || 4.0) * 0.25 +
      (output.marketCompensationScore || 4.0) * 0.15 +
      (output.cultureGrowthScore || 4.0) * 0.15 +
      (5.0 - (output.redFlagPenalty || 0.0) * 5) * 0.15
    ).toFixed(1);

    const finalScore =
      output.globalScore !== undefined ? Number(output.globalScore).toFixed(1) : calculatedScore;

    // 4. Simpan hasil evaluasi 5-Dimensi & Breakdown
    const evaluation = await this.prisma.jobAnalysisEvaluation.create({
      data: {
        userId,
        jobDescriptionId: jobDesc.id,
        resumeId: dto.resumeId || null,
        rawCvDocumentId: dto.rawCvDocumentId || null,
        globalScore: new Prisma.Decimal(finalScore),
        finalDecision: decision,
        confidence,
        summaryVerdict:
          output.summaryVerdict ||
          output.tabA_summary ||
          output.recommendations ||
          `Evaluasi kecocokan 5-Dimensi selesai dengan skor ${finalScore}/5.0.`,
        cvMatchScore: new Prisma.Decimal(output.cvMatchScore || 4.0),
        roleAlignmentScore: new Prisma.Decimal(output.targetRoleScore || 4.0),
        compScore: new Prisma.Decimal(output.marketCompensationScore || 4.0),
        cultureScore: new Prisma.Decimal(output.cultureGrowthScore || 4.0),
        redFlagPenalty: new Prisma.Decimal(output.redFlagPenalty || 0.0),
        matchedSkills: output.matchedSkills || [],
        missingCriticalSkills: output.missingSkills || [],
        postingLegitimacySignal: legitimacy,
        promptVersion: 'v1.0.0',
        breakdown: {
          create: {
            skillsMatchPercentage: new Prisma.Decimal(output.skillsMatchPercentage || 85.0),
            experienceMatchPercentage: new Prisma.Decimal(output.experienceMatchPercentage || 80.0),
            educationMatchPercentage: new Prisma.Decimal(output.educationMatchPercentage || 85.0),
            detailsJson: {
              tabA_summary: output.tabA_summary,
              tabB_match: output.tabB_match,
              tabC_level: output.tabC_level,
              tabD_salary: output.tabD_salary,
              tabE_angles: output.tabE_angles,
              tabF_interview: output.tabF_interview,
              tabG_legitimacy: output.tabG_legitimacy,
              tabH_actionPlan: output.tabH_actionPlan,
              recommendations: output.recommendations,
            },
          },
        },
        legitimacySignal: {
          create: {
            signal: legitimacy,
            ghostJobRiskLevel: output.ghostJobRiskLevel || 'LOW',
            riskScore: new Prisma.Decimal(legitimacy === LegitimacySignal.ACTIVE ? 0.05 : 0.8),
            indicators: [],
          },
        },
      },
      include: {
        breakdown: true,
        legitimacySignal: true,
        jobDescription: true,
      },
    });

    this.logger.log(
      `Job Evaluation completed: [${evaluation.id}] with score [${finalScore}] for User [${userId}]`,
    );
    return evaluation;
  }

  /**
   * Mengambil detail evaluasi lowongan kerja 5D.
   */
  async getEvaluation(userId: string, evaluationId: string): Promise<JobAnalysisEvaluation> {
    const evaluation = await this.prisma.jobAnalysisEvaluation.findFirst({
      where: { id: evaluationId, userId },
      include: {
        breakdown: true,
        legitimacySignal: true,
        jobDescription: true,
      },
    });

    if (!evaluation) {
      throw new NotFoundException(`Job analysis evaluation not found: ${evaluationId}`);
    }

    return evaluation;
  }

  /**
   * Mengambil riwayat evaluasi lowongan kerja milik pengguna.
   */
  async getUserEvaluations(userId: string): Promise<readonly JobAnalysisEvaluation[]> {
    return this.prisma.jobAnalysisEvaluation.findMany({
      where: { userId },
      include: {
        breakdown: true,
        legitimacySignal: true,
        jobDescription: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async verifyJobLiveness(url: string): Promise<PostingLivenessResult> {
    return verifyPostingLiveness(url);
  }

  /**
   * Mengambil feed Radar Lowongan Multi-Source (Live Aggregator + Riwayat DB)
   * yang dihitung skor & rankingnya secara dinamis terhadap profil dan Story Vault kandidat.
   */
  async getJobRadarFeed(userId: string, query?: JobRadarQueryDto): Promise<JobRadarFeedResult> {
    const profile = await this.profileService.getProfile(userId);
    const candidateRoles =
      Array.isArray(profile.desiredRoles) && profile.desiredRoles.length > 0
        ? profile.desiredRoles
        : profile.workExperiences?.length
          ? profile.workExperiences.map((w) => w.jobTitle).slice(0, 3)
          : ['Belum diatur (Impor dari CV untuk personalisasi)'];
    const candidateCity = profile.locationCity?.trim() || 'Indonesia';
    const profileHasSkills =
      (profile.skills?.length ?? 0) > 0 ||
      (profile.workExperiences?.length ?? 0) > 0 ||
      (Array.isArray(profile.desiredRoles) && profile.desiredRoles.length > 0);

    const forceRefresh = query?.refresh === 'true';
    const topSkillHint = (profile.skills ?? [])
      .slice(0, 2)
      .map((s) => s.name)
      .filter(Boolean)
      .join(' ');
    const queryHint =
      (forceRefresh && query?.q?.trim()) ||
      profile.desiredRoles?.[0]?.trim() ||
      topSkillHint ||
      'Data Analyst Software Engineer';
    const locationHint = profile.locationCity?.trim() || undefined;

    const adapterResult = await this.effectiveFeedAdapter.fetchFeed({
      forceRefresh,
      queryHint,
      locationHint,
    });

    // Ambil hingga 15 lowongan aktif terbaru dari database lokal (safe optional access untuk unit test mock)
    const dbJobs: RadarSourceJob[] = [];
    try {
      const findManyFn = this.prisma.jobDescription?.findMany;
      if (typeof findManyFn === 'function') {
        const recentDbJobs = await findManyFn.call(this.prisma.jobDescription, {
          where: { isActive: true },
          take: 15,
          orderBy: { createdAt: 'desc' },
        });
        for (const jd of recentDbJobs ?? []) {
          const detectedSkills = extractSkillsFromText(`${jd.jobTitle} ${jd.rawDescription}`);
          dbJobs.push({
            id: `db-${jd.id}`,
            jobTitle: jd.jobTitle,
            companyName: jd.companyName,
            sourceProvider: 'Riwayat DB',
            sourceTag: 'DB_HISTORY',
            sourceUrl: jd.sourceUrl || '#riwayat-db',
            location: jd.location || (jd.isRemote ? 'Remote' : 'Indonesia'),
            salaryRange: jd.salaryRawText || 'Kompetitif',
            employmentType: jd.employmentType || 'Full-time',
            requiredSkills: detectedSkills.length > 0 ? detectedSkills : ['Profil Terkait'],
            postedAt: jd.createdAt
              ? new Date(jd.createdAt).toLocaleDateString('id-ID')
              : 'Tersimpan',
            rawDescription: jd.rawDescription,
          });
        }
      }
    } catch (err) {
      this.logger.warn(
        `Gagal memuat riwayat JobDescription untuk radar: ${(err as Error).message}`,
      );
    }

    // Prioritaskan Direct Live ID -> Google Jobs ID -> DB History -> Global Remote
    const isDirectIndonesiaId = (id: string): boolean =>
      id.startsWith('jobstreet-') ||
      id.startsWith('glints-') ||
      id.startsWith('kalibrr-') ||
      id.startsWith('tia-');
    const isGoogleJobsId = (id: string): boolean =>
      id.startsWith('jsearch-') || id.startsWith('serpapi-');

    const directIndonesiaJobs = adapterResult.jobs.filter(
      (j) => j.sourceTag === 'LIVE_AGGREGATOR' && isDirectIndonesiaId(j.id),
    );
    const googleJobsId = adapterResult.jobs.filter(
      (j) => j.sourceTag === 'LIVE_AGGREGATOR' && isGoogleJobsId(j.id),
    );
    const otherLiveJobs = adapterResult.jobs.filter(
      (j) =>
        j.sourceTag === 'LIVE_AGGREGATOR' && !isDirectIndonesiaId(j.id) && !isGoogleJobsId(j.id),
    );

    // Gabungkan sumber & deduplikasi berdasarkan companyName + jobTitle
    const mergedSourceJobs: RadarSourceJob[] = [];
    const dedupKeys = new Set<string>();
    for (const item of [...directIndonesiaJobs, ...googleJobsId, ...dbJobs, ...otherLiveJobs]) {
      const key = `${item.companyName}::${item.jobTitle}`.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!dedupKeys.has(key)) {
        dedupKeys.add(key);
        mergedSourceJobs.push(item);
      }
    }

    const evidenceContext = this.buildCandidateEvidence(profile);
    const scoredAll = mergedSourceJobs.map((job) =>
      this.scoreJobAgainstCandidate(job, profile, evidenceContext, profileHasSkills),
    );

    // Filter query q, provider, decision
    const qLower = (query?.q || '').trim().toLowerCase();
    const providerLower = (query?.provider || '').trim().toLowerCase();
    const decisionUpper = (query?.decision || '').trim().toUpperCase();

    const filtered = scoredAll
      .filter((job) => {
        if (qLower) {
          const haystack =
            `${job.jobTitle} ${job.companyName} ${job.location} ${job.requiredSkills.join(' ')} ${job.matchedSkills.join(' ')} ${job.rawDescription}`.toLowerCase();
          if (!haystack.includes(qLower)) return false;
        }
        if (providerLower && providerLower !== 'all') {
          if (job.sourceProvider.toLowerCase() !== providerLower) return false;
        }
        if (decisionUpper && decisionUpper !== 'ALL') {
          if (decisionUpper === 'APPLY') {
            if (job.finalDecision !== 'STRONG_APPLY' && job.finalDecision !== 'APPLY') {
              return false;
            }
          } else if (job.finalDecision !== decisionUpper) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (b.globalScore !== a.globalScore) {
          return b.globalScore - a.globalScore;
        }
        const rank = (status?: PostingLivenessStatus): number =>
          status === 'ACTIVE' ? 0 : status === 'UNVERIFIED' ? 1 : 2;
        return rank(a.livenessStatus) - rank(b.livenessStatus);
      });

    return {
      candidateAnchor: {
        desiredRoles: candidateRoles,
        topSkills: (profile.skills ?? []).slice(0, 6).map((s) => s.name),
        locationCity: candidateCity,
        profileHasSkills,
      },
      radarMeta: {
        totalAvailable: mergedSourceJobs.length,
        liveSourcesActive: adapterResult.liveSourcesActive,
        activeLiveProviders: adapterResult.activeLiveProviders ?? [],
        cached: adapterResult.cached,
        lastRefreshedAt: adapterResult.fetchedAt,
        expiredFilteredCount: adapterResult.expiredFilteredCount ?? 0,
        staleFilteredCount: adapterResult.staleFilteredCount ?? 0,
      },
      jobs: filtered,
    };
  }

  private buildCandidateEvidence(profile: FullProfile): {
    skillTokens: Set<string>;
    evidenceText: string;
    roleKeywords: string[];
  } {
    const tokens = new Set<string>();
    const rawParts: string[] = [];

    if (profile.headline) rawParts.push(profile.headline);
    if (profile.summary) rawParts.push(profile.summary);

    for (const role of profile.desiredRoles ?? []) {
      rawParts.push(role);
    }

    for (const s of profile.skills ?? []) {
      rawParts.push(s.name);
      const lower = s.name.toLowerCase().trim();
      tokens.add(lower);
      for (const part of lower.split(/[,()/|·]+/)) {
        const cleaned = part.trim();
        if (cleaned.length >= 2) tokens.add(cleaned);
      }
      if (lower.includes('excel')) tokens.add('excel pivot');
      if (lower.includes('power bi') || lower.includes('powerbi')) {
        tokens.add('powerbi');
        tokens.add('power bi');
      }
      if (lower.includes('next.js') || lower.includes('nextjs')) {
        tokens.add('next.js');
        tokens.add('nextjs');
      }
      if (lower.includes('node.js') || lower.includes('nodejs')) {
        tokens.add('node.js');
        tokens.add('nodejs');
      }
      if (lower.includes('postgres')) {
        tokens.add('postgresql');
        tokens.add('sql');
      }
    }

    for (const exp of profile.workExperiences ?? []) {
      rawParts.push(exp.jobTitle, exp.companyName, exp.description || '');
      for (const used of exp.skillsUsed ?? []) {
        rawParts.push(used);
        tokens.add(used.toLowerCase().trim());
      }
    }

    for (const story of profile.starStories ?? []) {
      rawParts.push(story.title, story.action, story.result);
    }

    const roleStopWords = new Set([
      'junior',
      'senior',
      'associate',
      'intern',
      'magang',
      'lead',
      'staff',
      'head',
      'dan',
      'and',
      'engineer',
      'developer',
      'specialist',
      'analyst',
    ]);
    const roleKeywords = Array.from(
      new Set(
        [
          ...(profile.desiredRoles ?? []),
          ...(profile.workExperiences ?? []).map((e) => e.jobTitle),
          profile.headline || '',
        ]
          .join(' ')
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3 && !roleStopWords.has(w)),
      ),
    );

    return {
      skillTokens: tokens,
      evidenceText: rawParts.join(' \n ').toLowerCase(),
      roleKeywords,
    };
  }

  private doesSkillMatchCandidate(
    requiredSkill: string,
    evidence: { skillTokens: Set<string>; evidenceText: string },
  ): boolean {
    const reqLower = requiredSkill.toLowerCase().trim();
    if (!reqLower) return false;
    if (evidence.skillTokens.has(reqLower)) return true;

    const escaped = reqLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(evidence.evidenceText)) return true;

    if (reqLower === 'excel pivot' && /\bexcel\b/i.test(evidence.evidenceText)) return true;
    if (reqLower === 'powerbi' && /\bpower\s*bi\b/i.test(evidence.evidenceText)) return true;
    if (reqLower === 'rest api' && /\b(rest|api|backend)\b/i.test(evidence.evidenceText)) {
      return /\brest\b|\bapi\b/i.test(evidence.evidenceText);
    }
    return false;
  }

  private scoreJobAgainstCandidate(
    job: RadarSourceJob,
    profile: FullProfile,
    evidence: { skillTokens: Set<string>; evidenceText: string; roleKeywords: string[] },
    profileHasSkills: boolean,
  ): RadarScoredJob {
    const effectiveRequired =
      job.requiredSkills.length > 0
        ? job.requiredSkills
        : extractSkillsFromText(`${job.jobTitle} ${job.rawDescription}`);

    const matchedSkills: string[] = [];
    const gapSkills: string[] = [];

    for (const reqSkill of effectiveRequired) {
      if (this.doesSkillMatchCandidate(reqSkill, evidence)) {
        matchedSkills.push(reqSkill);
      } else {
        gapSkills.push(reqSkill);
      }
    }

    const totalReq = effectiveRequired.length;
    const skillRatio = totalReq > 0 ? matchedSkills.length / totalReq : 0.4;

    const jobTitleLower = job.jobTitle.toLowerCase();
    const roleMatchHits = evidence.roleKeywords.filter((kw) => jobTitleLower.includes(kw)).length;
    const roleBoost = !profileHasSkills
      ? 0
      : roleMatchHits >= 2
        ? 0.55
        : roleMatchHits === 1
          ? 0.3
          : -0.1;

    const candidateCityLower = (profile.locationCity || '').trim().toLowerCase();
    const locLower = job.location.toLowerCase();
    const locationCompatible =
      locLower.includes('remote') ||
      locLower.includes('indonesia') ||
      (candidateCityLower.length > 1 && locLower.includes(candidateCityLower));
    const locationBoost = locationCompatible ? 0.15 : 0;

    const storyCount = profile.starStories?.length ?? 0;
    const storyBoost = storyCount > 0 && matchedSkills.length >= 2 ? 0.15 : 0;

    const descLower = job.rawDescription.toLowerCase();
    const hasRedFlagPhrase =
      Boolean(job.isGhostSuspect) ||
      descLower.includes('biaya administrasi') ||
      descLower.includes('transfer terlebih dahulu') ||
      job.rawDescription.trim().length < 50;

    const ghostJobRisk: 'LOW' | 'MEDIUM' | 'HIGH' = hasRedFlagPhrase
      ? 'HIGH'
      : job.rawDescription.trim().length < 110
        ? 'MEDIUM'
        : 'LOW';

    const ghostJobRiskLevel =
      ghostJobRisk === 'HIGH'
        ? `⚠️ Peringatan: ${job.ghostSignalReason || 'Indikasi lowongan kurang spesifik / berisiko'}`
        : ghostJobRisk === 'MEDIUM'
          ? 'Perlu verifikasi deskripsi tugas lebih lanjut'
          : 'Sinyal Aktif · Sumber Teridentifikasi';

    let rawScore = profileHasSkills
      ? 1.4 + 2.75 * skillRatio + roleBoost + locationBoost + storyBoost
      : 3.1 + (locationCompatible ? 0.1 : 0);

    if (ghostJobRisk === 'HIGH') rawScore -= 1.4;
    else if (ghostJobRisk === 'MEDIUM') rawScore -= 0.4;

    const clampedScore = Number(Math.max(1.0, Math.min(4.9, rawScore)).toFixed(1));

    let finalDecision: 'STRONG_APPLY' | 'APPLY' | 'CONSIDER' | 'SKIP';
    if (ghostJobRisk === 'HIGH' || clampedScore < 3.0) {
      finalDecision = 'SKIP';
    } else if (clampedScore >= 4.4) {
      finalDecision = 'STRONG_APPLY';
    } else if (clampedScore >= 3.8) {
      finalDecision = 'APPLY';
    } else {
      finalDecision = 'CONSIDER';
    }

    const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
      !profileHasSkills || ghostJobRisk === 'HIGH'
        ? 'LOW'
        : storyCount > 0 && matchedSkills.length >= 3
          ? 'HIGH'
          : matchedSkills.length >= 1
            ? 'MEDIUM'
            : 'LOW';

    let provenanceMatchSummary = '';
    if (!profileHasSkills) {
      provenanceMatchSummary =
        'Profil & skill belum terisi — ekstrak CV atau lengkapi profil untuk skor akurat';
    } else if (ghostJobRisk === 'HIGH') {
      provenanceMatchSummary =
        job.ghostSignalReason || 'Kurang relevan atau indikasi risiko kualitas lowongan';
    } else if (matchedSkills.length > 0 && storyCount > 0) {
      provenanceMatchSummary = `${matchedSkills.length} dari ${Math.max(totalReq, 1)} syarat cocok · Diperkuat ${storyCount} bukti Story Vault`;
    } else if (matchedSkills.length > 0) {
      provenanceMatchSummary = `${matchedSkills.length} dari ${Math.max(totalReq, 1)} skill profil cocok (${gapSkills.length > 0 ? `Gap: ${gapSkills.slice(0, 2).join(', ')}` : 'Lengkap'})`;
    } else {
      provenanceMatchSummary = `Perlu bridging keahlian (${gapSkills.slice(0, 3).join(', ')})`;
    }

    return {
      id: job.id,
      jobTitle: job.jobTitle,
      companyName: job.companyName,
      sourceProvider: job.sourceProvider,
      sourceTag: job.sourceTag,
      sourceUrl: job.sourceUrl,
      location: job.location,
      salaryRange: job.salaryRange,
      employmentType: job.employmentType,
      requiredSkills: effectiveRequired,
      globalScore: clampedScore,
      finalDecision,
      confidence,
      provenanceMatchSummary,
      matchedSkills,
      gapSkills,
      ghostJobRisk,
      ghostJobRiskLevel,
      postedAt: job.postedAt,
      rawDescription: job.rawDescription,
      livenessStatus:
        job.livenessStatus ?? (job.sourceTag === 'DB_HISTORY' ? 'ACTIVE' : 'UNVERIFIED'),
      livenessReason: job.livenessReason,
    };
  }
}
