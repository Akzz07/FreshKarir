import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { AiExecutionStatus, AiTaskType, ReservationStatus } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditHoldService } from '../credits/services/credit-hold.service';
import { AiPromptService } from './services/ai-prompt.service';
import { AiRouterService } from './services/ai-router.service';
import { AiOrchestratorService } from './services/ai-orchestrator.service';
import { AiProviderFactory } from '../../infrastructure/ai-providers/ai-provider.factory';
import { MockAiProviderAdapter } from '../../infrastructure/ai-providers/adapters/mock-ai-provider.adapter';
import { GeminiAiProviderAdapter } from '../../infrastructure/ai-providers/adapters/gemini-ai-provider.adapter';

describe('AiOrchestratorService Unit Tests', () => {
  let orchestratorService: AiOrchestratorService;
  let promptService: AiPromptService;
  let routerService: AiRouterService;
  let holdService: CreditHoldService;

  const mockUserId = 'user-ai-test-1';
  const mockHold = {
    id: 'hold-ai-123',
    accountId: 'acc-1',
    amount: 3,
    status: ReservationStatus.ACTIVE,
    idempotencyKey: 'idemp-ai-task-1',
    expiresAt: new Date(Date.now() + 300000),
  };

  const mockPrisma: Record<string, any> = {
    aiPromptVersion: {
      findFirst: jest.fn().mockResolvedValue(null), // fallback to built-in template
    },
    modelCostCard: {
      findUnique: jest.fn().mockResolvedValue(null), // fallback to built-in rates
    },
    aiUsageTelemetry: {
      create: jest.fn(async ({ data }: any) => ({
        id: 'telemetry-' + Math.random().toString(36).substring(7),
        ...data,
      })),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };

  const mockHoldService = {
    createHold: jest.fn().mockResolvedValue(mockHold),
    commitHold: jest.fn().mockResolvedValue({
      hold: { ...mockHold, status: ReservationStatus.COMMITTED },
      ledgerEntry: { id: 'ledger-entry-ai-1', amount: -3 },
    }),
    releaseHold: jest.fn().mockResolvedValue({
      ...mockHold,
      status: ReservationStatus.RELEASED,
    }),
  };

  const mockConfigService = {
    get: jest.fn((key: string, defaultVal: string) => defaultVal || 'mock'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiOrchestratorService,
        AiPromptService,
        AiRouterService,
        AiProviderFactory,
        MockAiProviderAdapter,
        GeminiAiProviderAdapter,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: CreditHoldService,
          useValue: mockHoldService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    orchestratorService = module.get<AiOrchestratorService>(AiOrchestratorService);
    promptService = module.get<AiPromptService>(AiPromptService);
    routerService = module.get<AiRouterService>(AiRouterService);
    holdService = module.get<CreditHoldService>(CreditHoldService);
  });

  describe('Successful AI Task Lifecycle (Hold -> Generate -> Commit)', () => {
    it('should reserve credits, execute task, validate output, commit hold, and record telemetry', async () => {
      const result = await orchestratorService.executeTask({
        userId: mockUserId,
        taskType: AiTaskType.JOB_ANALYSIS,
        promptVariables: {
          candidateProfile: 'Senior Backend Engineer with 5 years experience',
          jobDescription:
            'Looking for a Senior Backend Engineer proficient in NestJS and PostgreSQL',
        },
        idempotencyKey: 'idemp-ai-success-1',
      });

      // 1. Verifikasi alur reservasi kredit (Fase 1 Hold: 3 kredit untuk Job Analysis)
      expect(holdService.createHold).toHaveBeenCalledWith(
        mockUserId,
        3,
        'idemp-ai-success-1',
        AiTaskType.JOB_ANALYSIS,
        undefined,
      );

      // 2. Verifikasi hasil eksekusi AI terstruktur
      expect(result.success).toBe(true);
      expect(result.data.finalDecision).toBe('STRONG_APPLY');
      expect(result.data.cvMatchScore).toBe(4.6);
      expect(result.inputTokens).toBeGreaterThan(0);
      expect(result.outputTokens).toBeGreaterThan(0);
      expect(result.costUsd).toBeGreaterThan(0);

      // 3. Verifikasi alur konfirmasi kredit (Fase 2 Commit)
      expect(holdService.commitHold).toHaveBeenCalledWith(
        mockHold.id,
        'idemp-ai-success-1',
        3,
        undefined,
        'AI Execution for JOB_ANALYSIS',
      );

      // 4. Verifikasi pencatatan telemetri sukses di database
      expect(mockPrisma.aiUsageTelemetry.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: mockUserId,
            taskType: AiTaskType.JOB_ANALYSIS,
            status: AiExecutionStatus.SUCCESS,
            creditLedgerId: 'ledger-entry-ai-1',
          }),
        }),
      );
    });
  });

  describe('Rejection on Insufficient Credits', () => {
    it('should fail fast without invoking AI provider if credit hold is rejected', async () => {
      mockHoldService.createHold.mockRejectedValueOnce(
        new BadRequestException('Insufficient available credits'),
      );

      await expect(
        orchestratorService.executeTask({
          userId: mockUserId,
          taskType: AiTaskType.JOB_ANALYSIS,
          promptVariables: { test: 'value' },
          idempotencyKey: 'idemp-ai-insufficient',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockHoldService.commitHold).not.toHaveBeenCalled();
      expect(mockPrisma.aiUsageTelemetry.create).not.toHaveBeenCalled();
    });
  });

  describe('Defensive Rollback on AI Failure (Zero Credit Loss)', () => {
    it('should automatically release credit hold and record FAILED telemetry if AI times out', async () => {
      await expect(
        orchestratorService.executeTask({
          userId: mockUserId,
          taskType: AiTaskType.CV_ANALYSIS,
          promptVariables: {
            cvText: 'Simulating a timeout error: SIMULATE_TIMEOUT',
          },
          idempotencyKey: 'idemp-ai-timeout-1',
        }),
      ).rejects.toThrow('AI provider connection timed out');

      // 1. Verifikasi bahwa kuota kredit dikembalikan utuh (releaseHold dipanggil)
      expect(holdService.releaseHold).toHaveBeenCalledWith(
        mockHold.id,
        expect.stringContaining('AI Task failed'),
      );

      // 2. Tidak boleh ada pemotongan riil (commitHold TIDAK dipanggil)
      expect(holdService.commitHold).not.toHaveBeenCalled();

      // 3. Verifikasi pencatatan telemetri status TIMEOUT
      expect(mockPrisma.aiUsageTelemetry.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: AiExecutionStatus.TIMEOUT,
            costUsd: expect.any(Object),
          }),
        }),
      );
    });

    it('should release credit hold if AI output is corrupt/invalid JSON', async () => {
      await expect(
        orchestratorService.executeTask({
          userId: mockUserId,
          taskType: AiTaskType.CV_ANALYSIS,
          promptVariables: {
            cvText: 'Trigger corrupt json: SIMULATE_CORRUPT_JSON',
          },
          idempotencyKey: 'idemp-ai-corrupt-1',
        }),
      ).rejects.toThrow('Corrupt or invalid AI JSON response structure');

      expect(holdService.releaseHold).toHaveBeenCalledWith(mockHold.id, expect.any(String));
      expect(holdService.commitHold).not.toHaveBeenCalled();
    });
  });

  describe('PII Sanitization & Privacy Shield', () => {
    it('should redact Indonesian NIK, phone numbers, and addresses from prompt text', () => {
      const rawText =
        'Kandidat Budi Santoso, NIK: 3201234567890123, HP: 081234567890 atau +6281987654321, beralamat di Jalan Sudirman No. 45 Jakarta.';

      const sanitized = promptService.sanitizePii(rawText);

      expect(sanitized).not.toContain('3201234567890123');
      expect(sanitized).toContain('[REDACTED_NIK]');

      expect(sanitized).not.toContain('081234567890');
      expect(sanitized).not.toContain('+6281987654321');
      expect(sanitized).toContain('[REDACTED_PHONE]');

      expect(sanitized).not.toContain('Jalan Sudirman No. 45 Jakarta');
      expect(sanitized).toContain('[REDACTED_ADDRESS]');
    });

    it('should compile prompt with sanitized variables without data leaks', () => {
      const template = 'Profile: {{profile}} | Target: {{target}}';
      const variables = {
        profile: 'Developer NIK 3171012345678901 phone 081122334455',
        target: 'Tech Corp',
      };

      const compiled = promptService.compilePrompt(template, variables);

      expect(compiled).toContain('[REDACTED_NIK]');
      expect(compiled).toContain('[REDACTED_PHONE]');
      expect(compiled).not.toContain('3171012345678901');
      expect(compiled).not.toContain('081122334455');
    });
  });

  describe('Model Router & Cost Calculation', () => {
    it('should route CV_PARSING to flash model and CV_ANALYSIS to pro model for PRO tier', () => {
      const flashRoute = routerService.resolveModel(AiTaskType.CV_PARSING, 'PRO');
      expect(flashRoute.model).toBe('gemini-3.1-flash-lite');

      const proRoute = routerService.resolveModel(AiTaskType.CV_ANALYSIS, 'PRO');
      expect(proRoute.model).toBe('gemini-3-flash-preview');
    });

    it('should calculate accurate cost for tokens in USD', async () => {
      // gemini-1.5-flash: $0.000075 / 1k input, $0.000300 / 1k output
      // 1000 input tokens = $0.000075
      // 2000 output tokens = $0.000600
      // Total = $0.000675
      const cost = await routerService.calculateCost('gemini', 'gemini-1.5-flash', 1000, 2000);

      expect(cost).toBe(0.000675);
    });

    it('should strip markdown ```json fences from provider output before JSON.parse', async () => {
      const adapter = (orchestratorService as any).providerFactory.getProvider('mock');
      jest.spyOn(adapter, 'generate').mockResolvedValueOnce({
        content: '```json\n{"globalScore": 4.7, "finalDecision": "STRONG_APPLY"}\n```',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        inputTokens: 120,
        outputTokens: 60,
        totalTokens: 180,
        latencyMs: 85,
        finishReason: 'STOP',
      });

      const result = await orchestratorService.executeTask<{
        globalScore: number;
        finalDecision: string;
      }>({
        userId: mockUserId,
        taskType: AiTaskType.JOB_ANALYSIS,
        promptVariables: {
          candidateProfile: 'SQL Python',
          jobDescription: 'Data Analyst',
        },
        idempotencyKey: 'idemp-markdown-fence-1',
      });

      expect(result.data.globalScore).toBe(4.7);
      expect(result.data.finalDecision).toBe('STRONG_APPLY');
      expect(holdService.commitHold).toHaveBeenCalled();
    });

    it('should return context-aware CV_PARSING profiles for Data Analyst vs Backend Engineer raw CVs', async () => {
      const dataResult = await orchestratorService.executeTask<{
        headline: string;
        skills: Array<{ name: string }>;
        educations: Array<{ fieldOfStudy: string }>;
      }>({
        userId: mockUserId,
        taskType: AiTaskType.CV_PARSING,
        promptVariables: {
          rawCvText: 'Aulia Rahma - S1 Statistika. Menguasai SQL, Python, dan Tableau.',
        },
        idempotencyKey: 'idemp-cv-parse-data-1',
      });

      expect(dataResult.data.headline).toContain('Data Analyst');
      expect(dataResult.data.skills.map((s) => s.name)).toContain('Tableau');
      expect(dataResult.data.educations[0]?.fieldOfStudy).toBe('Statistika');

      const backendResult = await orchestratorService.executeTask<{
        headline: string;
        skills: Array<{ name: string }>;
      }>({
        userId: mockUserId,
        taskType: AiTaskType.CV_PARSING,
        promptVariables: {
          rawCvText: 'Budi - Backend Engineer. Pengalaman NestJS, TypeScript, Redis, Docker.',
        },
        idempotencyKey: 'idemp-cv-parse-backend-1',
      });

      expect(backendResult.data.headline).toContain('Backend Engineer');
      expect(backendResult.data.skills.map((s) => s.name)).toContain('NestJS');
    });
  });
});
