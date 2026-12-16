import { Injectable, Logger } from '@nestjs/common';
import { AiPromptVersion, AiTaskType } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { CV_AUDIT_SYSTEM_PROMPT, CV_AUDIT_USER_TEMPLATE } from '../prompts/cv-analysis.prompt';
import { CV_PARSING_SYSTEM_PROMPT, CV_PARSING_USER_TEMPLATE } from '../prompts/cv-parsing.prompt';
import {
  COVER_LETTER_SYSTEM_PROMPT,
  COVER_LETTER_USER_TEMPLATE,
} from '../prompts/cover-letter.prompt';
import {
  JOB_ANALYSIS_SYSTEM_PROMPT,
  JOB_ANALYSIS_USER_TEMPLATE,
} from '../prompts/job-analysis.prompt';
import {
  RESUME_TAILORING_SYSTEM_PROMPT,
  RESUME_TAILORING_USER_TEMPLATE,
} from '../prompts/resume-tailoring.prompt';

export const ANTI_FABRICATION_GUARDRAIL = `
STRICT ANTI-FABRICATION & PROVENANCE INSTRUCTIONS:
- You MUST NOT fabricate, extrapolate, or invent candidate experiences, company names, job titles, dates, or metrics.
- Every claim, metric, and skill MUST be anchored to explicit statements in the user profile.
- If an experience or metric is missing from the CV, explicitly state "Not found in profile" rather than inferring.
- Never conflate using a tool/technology with having built or architected that tool.
- Provide objective, evidence-based recommendations only.
`.trim();

export const RESUME_TAILORING_PROMPT_CONFIG = {
  version: 'v1.0.0',
  systemPrompt: `${RESUME_TAILORING_SYSTEM_PROMPT}\n\n${ANTI_FABRICATION_GUARDRAIL}`,
  userTemplate: RESUME_TAILORING_USER_TEMPLATE,
};

@Injectable()
export class AiPromptService {
  private readonly logger = new Logger(AiPromptService.name);

  // Default hardcoded versioned templates for zero-downtime bootstrap
  private readonly defaultTemplates: Record<
    AiTaskType,
    { version: string; systemPrompt: string; userTemplate: string }
  > = {
    [AiTaskType.CV_PARSING]: {
      version: 'v1.0.0',
      systemPrompt: `${CV_PARSING_SYSTEM_PROMPT}\n\n${ANTI_FABRICATION_GUARDRAIL}`,
      userTemplate: CV_PARSING_USER_TEMPLATE,
    },
    [AiTaskType.CV_ANALYSIS]: {
      version: 'v1.0.0',
      systemPrompt: `${CV_AUDIT_SYSTEM_PROMPT}\n\n${ANTI_FABRICATION_GUARDRAIL}`,
      userTemplate: CV_AUDIT_USER_TEMPLATE,
    },
    [AiTaskType.JOB_ANALYSIS]: {
      version: 'v1.0.0',
      systemPrompt: `${JOB_ANALYSIS_SYSTEM_PROMPT}\n\n${ANTI_FABRICATION_GUARDRAIL}`,
      userTemplate: JOB_ANALYSIS_USER_TEMPLATE,
    },
    [AiTaskType.COVER_LETTER]: {
      version: 'v1.0.0',
      systemPrompt: `${COVER_LETTER_SYSTEM_PROMPT}\n\n${ANTI_FABRICATION_GUARDRAIL}`,
      userTemplate: COVER_LETTER_USER_TEMPLATE,
    },
  };

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Mengambil template prompt aktif dari database atau fallback ke default template.
   */
  async getPromptTemplate(taskType: AiTaskType, version?: string): Promise<AiPromptVersion> {
    try {
      const template = await this.prisma.aiPromptVersion.findFirst({
        where: {
          taskType,
          isActive: true,
          ...(version ? { version } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });

      if (template) {
        return template;
      }
    } catch (err) {
      this.logger.debug(
        `Failed to fetch prompt from database, using built-in template: ${(err as Error).message}`,
      );
    }

    const fallback = this.defaultTemplates[taskType];
    return {
      id: `default-${taskType.toLowerCase()}-${fallback.version}`,
      taskType,
      version: fallback.version,
      systemPrompt: fallback.systemPrompt,
      userTemplate: fallback.userTemplate,
      modelConfig: {},
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  /**
   * Sanitasi data pribadi (PII) sensitif sebelum dikirim ke vendor AI eksternal.
   * Menjamin kepatuhan UU PDP / GDPR (Data Minimization).
   */
  sanitizePii(text: string): string {
    if (!text) return '';

    return (
      text
        // 1. Redact NIK (16 digit nomor KTP Indonesia)
        .replace(/\b\d{16}\b/g, '[REDACTED_NIK]')
        // 2. Redact Nomor HP (+62, 62, 08xxx)
        .replace(/(?:\+62|62|0)8[1-9][0-9]{6,10}\b/g, '[REDACTED_PHONE]')
        // 3. Redact Nomor Kartu Kredit (13-19 digit)
        .replace(/\b(?:\d{4}[ -]?){3}\d{4}\b/g, '[REDACTED_CC]')
        // 4. Redact Alamat Jalan Spesifik
        .replace(
          /\b(?:Jl\.|Jalan|RT\/RW|Kelurahan|Kecamatan)\s+[^,\n]{3,40}/gi,
          '[REDACTED_ADDRESS]',
        )
    );
  }

  /**
   * Mengompilasi template dengan variabel yang sudah di-sanitasi.
   */
  compilePrompt(template: string, variables: Record<string, string>): string {
    let compiled = template;
    for (const [key, rawValue] of Object.entries(variables)) {
      const sanitized = this.sanitizePii(rawValue);
      const placeholderRegex = new RegExp(`{{${key}}}`, 'g');
      compiled = compiled.replace(placeholderRegex, sanitized);
    }
    return compiled;
  }
}
