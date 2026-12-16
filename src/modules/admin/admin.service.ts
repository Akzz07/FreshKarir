import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import {
  AiExecutionStatus,
  InvoiceStatus,
  LedgerEntryType,
  Prisma,
  ReservationStatus,
  SubscriptionStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditLedgerService } from '../credits/services/credit-ledger.service';
import { CANONICAL_SUBSCRIPTION_PLANS } from '../billing/billing.constants';
import {
  AdjustCreditDto,
  AdminUsersQueryDto,
  AuditLogQueryDto,
  TelemetryQueryDto,
  UpdateUserPlanDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

export interface LedgerAnomaly {
  readonly accountId: string;
  readonly userId: string;
  readonly accountBalance: number;
  readonly reservedBalance: number;
  readonly expectedBalanceFromLatestLedger: number | null;
  readonly issue: string;
}

export interface LedgerReconciliationResult {
  readonly totalAccountsChecked: number;
  readonly discrepancyCount: number;
  readonly reconciledAt: string;
  readonly anomalies: LedgerAnomaly[];
}

export interface AdminUserItem {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly balance: number;
  readonly totalBalance: number;
  readonly heldBalance: number;
  readonly plan: string;
  readonly planCode: string;
  readonly aiCallsCount: number;
  readonly lastLoginAt: Date | null;
  readonly createdAt: Date;
}

export interface PaginatedAdminUsersResult {
  readonly items: AdminUserItem[];
  readonly pagination: {
    readonly total: number;
    readonly page: number;
    readonly limit: number;
    readonly totalPages: number;
  };
}

@Injectable()
export class AdminService {
  private static readonly RECONCILIATION_CACHE_TTL_MS = 60_000;
  private readonly logger = new Logger(AdminService.name);
  private reconciliationCache: {
    result: LedgerReconciliationResult;
    expiresAt: number;
  } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly creditLedgerService: CreditLedgerService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private invalidateReconciliationCache(): void {
    this.reconciliationCache = null;
  }

  private mapAdminUserRow(u: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
    status: UserStatus;
    lastLoginAt: Date | null;
    createdAt: Date;
    creditAccount: { balance: number; reservedBalance: number } | null;
    subscriptions: Array<{ plan?: { code?: string; name?: string } | null }>;
    _count: { aiUsageTelemetries: number };
  }): AdminUserItem {
    const totalBalance = u.creditAccount?.balance ?? 0;
    const heldBalance = u.creditAccount?.reservedBalance ?? 0;
    const isStaff = u.role === UserRole.ADMIN || u.role === UserRole.SUPER_ADMIN;
    const activePlan = u.subscriptions[0]?.plan?.name;
    const activePlanCode = u.subscriptions[0]?.plan?.code;
    return {
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      status: u.status,
      balance: Math.max(0, totalBalance - heldBalance),
      totalBalance,
      heldBalance,
      plan: isStaff ? 'Enterprise Staff' : activePlan || 'Gratis',
      planCode: isStaff ? 'STAFF' : activePlanCode || 'FREE',
      aiCallsCount: u._count.aiUsageTelemetries,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
    };
  }

  /**
   * Rekonsiliasi integritas seluruh CreditAccount terhadap CreditLedgerEntry (Zero Discrepancy Audit).
   */
  async reconcileLedgers(options: { force?: boolean } = {}): Promise<LedgerReconciliationResult> {
    const shouldBypassCache = options.force === true || process.env['NODE_ENV'] === 'test';
    if (
      !shouldBypassCache &&
      this.reconciliationCache &&
      Date.now() < this.reconciliationCache.expiresAt
    ) {
      return this.reconciliationCache.result;
    }

    const accounts = await this.prisma.creditAccount.findMany({
      include: {
        ledgerEntries: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            amount: true,
            balanceAfter: true,
            createdAt: true,
          },
        },
      },
    });

    const anomalies: LedgerAnomaly[] = [];

    for (const acc of accounts) {
      if (acc.balance < 0 || acc.reservedBalance < 0 || acc.reservedBalance > acc.balance) {
        anomalies.push({
          accountId: acc.id,
          userId: acc.userId,
          accountBalance: acc.balance,
          reservedBalance: acc.reservedBalance,
          expectedBalanceFromLatestLedger:
            acc.ledgerEntries.length > 0
              ? acc.ledgerEntries[acc.ledgerEntries.length - 1]!.balanceAfter
              : null,
          issue: 'Invariant saldo dilanggar (balance < 0 atau reservedBalance > balance)',
        });
        continue;
      }

      if (acc.ledgerEntries.length > 0) {
        const latest = acc.ledgerEntries[acc.ledgerEntries.length - 1]!;
        if (latest.balanceAfter !== acc.balance) {
          anomalies.push({
            accountId: acc.id,
            userId: acc.userId,
            accountBalance: acc.balance,
            reservedBalance: acc.reservedBalance,
            expectedBalanceFromLatestLedger: latest.balanceAfter,
            issue: `Saldo akun (${acc.balance}) tidak cocok dengan balanceAfter ledger terakhir (${latest.balanceAfter})`,
          });
          continue;
        }

        // Cek konsistensi matematis antar baris mutasi berurutan
        for (let i = 1; i < acc.ledgerEntries.length; i++) {
          const prev = acc.ledgerEntries[i - 1]!;
          const curr = acc.ledgerEntries[i]!;
          if (prev.balanceAfter + curr.amount !== curr.balanceAfter) {
            anomalies.push({
              accountId: acc.id,
              userId: acc.userId,
              accountBalance: acc.balance,
              reservedBalance: acc.reservedBalance,
              expectedBalanceFromLatestLedger: latest.balanceAfter,
              issue: `Putus rantai ledger pada entry ${curr.id}: ${prev.balanceAfter} + (${curr.amount}) !== ${curr.balanceAfter}`,
            });
            break;
          }
        }
      }
    }

    const result: LedgerReconciliationResult = {
      totalAccountsChecked: accounts.length,
      discrepancyCount: anomalies.length,
      reconciledAt: new Date().toISOString(),
      anomalies,
    };

    this.reconciliationCache = {
      result,
      expiresAt: Date.now() + AdminService.RECONCILIATION_CACHE_TTL_MS,
    };

    return result;
  }

  /**
   * Mengambil metrik ringkasan platform & telemetri AI riil dari PostgreSQL.
   */
  async getPlatformOverview() {
    const [
      totalUsers,
      activeCandidates,
      suspendedUsers,
      telemetryAgg,
      telemetryByModel,
      failedTelemetryCount,
      plans,
      activeSubsByPlan,
      reconciliation,
    ] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({
        where: { role: UserRole.CANDIDATE, status: UserStatus.ACTIVE, deletedAt: null },
      }),
      this.prisma.user.count({
        where: { status: UserStatus.SUSPENDED, deletedAt: null },
      }),
      this.prisma.aiUsageTelemetry.aggregate({
        _count: { id: true },
        _sum: { totalTokens: true, costUsd: true },
        _avg: { latencyMs: true },
      }),
      this.prisma.aiUsageTelemetry.groupBy({
        by: ['modelName'],
        _count: { id: true },
        _sum: { totalTokens: true, costUsd: true },
        _avg: { latencyMs: true },
      }),
      this.prisma.aiUsageTelemetry.count({
        where: { status: { in: [AiExecutionStatus.FAILED, AiExecutionStatus.TIMEOUT] } },
      }),
      this.prisma.subscriptionPlan.findMany({
        where: { isActive: true },
        orderBy: { price: 'asc' },
      }),
      this.prisma.subscription.groupBy({
        by: ['planId'],
        where: { status: SubscriptionStatus.ACTIVE },
        _count: { id: true },
      }),
      this.reconcileLedgers({ force: false }),
    ]);

    const fastModel =
      this.configService?.get<string>('app.ai.geminiModelFast', 'gemini-3.1-flash-lite') ||
      'gemini-3.1-flash-lite';
    const totalAiCalls = telemetryAgg._count.id || 0;
    const totalTokens = telemetryAgg._sum.totalTokens || 0;
    const totalCostUsd = Number(telemetryAgg._sum.costUsd || 0);
    const avgLatencyMs = Math.round(telemetryAgg._avg.latencyMs || 0);
    const successRate =
      totalAiCalls > 0
        ? Number((((totalAiCalls - failedTelemetryCount) / totalAiCalls) * 100).toFixed(2))
        : 100;

    const aiModelBreakdown =
      telemetryByModel.length > 0
        ? telemetryByModel.map((m) => ({
            model: m.modelName,
            calls: m._count.id,
            usagePercentage: totalAiCalls > 0 ? Math.round((m._count.id / totalAiCalls) * 100) : 0,
            totalTokens: m._sum.totalTokens || 0,
            costUsd: Number(m._sum.costUsd || 0),
            latencyMs: Math.round(m._avg.latencyMs || 0),
          }))
        : [
            {
              model: `${fastModel} (Belum ada eksekusi)`,
              calls: 0,
              usagePercentage: 0,
              totalTokens: 0,
              costUsd: 0,
              latencyMs: 0,
            },
          ];

    const subCountMap = new Map(activeSubsByPlan.map((s) => [s.planId, s._count.id]));
    const totalActiveSubs = activeSubsByPlan.reduce((sum, s) => sum + s._count.id, 0);
    const freePlan = plans.find((p) => p.code === 'FREE');
    const paidPlans = plans.filter((p) => p.code !== 'FREE');
    const freePlanSubCount = freePlan ? subCountMap.get(freePlan.id) || 0 : 0;
    const candidatesWithoutPaidSub =
      Math.max(0, activeCandidates - totalActiveSubs) + freePlanSubCount;

    const subscriptionBreakdown = [
      ...paidPlans.map((p) => ({
        plan: `${p.name} (${p.monthlyCredits} kredit/bln)`,
        count: subCountMap.get(p.id) || 0,
      })),
      {
        plan: freePlan
          ? `${freePlan.name} / Tanpa Paket Berbayar (${freePlan.monthlyCredits} kredit/bln)`
          : 'Gratis / Tanpa Paket Berbayar',
        count: candidatesWithoutPaidSub,
      },
    ];

    return {
      kpis: {
        totalUsers,
        activeCandidates,
        activeCandidatesCount: activeCandidates,
        suspendedUsers,
        totalAiCalls,
        totalAiTokensConsumed: totalTokens,
        estimatedAiCostUsd: totalCostUsd,
        ledgerDiscrepancy: reconciliation.discrepancyCount,
        totalAccountsChecked: reconciliation.totalAccountsChecked,
        averageLatencyMs: avgLatencyMs,
        aiSuccessRate: successRate,
      },
      aiModelBreakdown,
      subscriptionBreakdown,
    };
  }

  /**
   * Mengambil ringkasan billing, revenue, kredit tertahan, dan histori invoice platform.
   */
  async getBillingSummary() {
    const [
      paidRevenueAgg,
      paidInvoicesCount,
      pendingInvoicesCount,
      failedOrExpiredInvoicesCount,
      activeSubscriptionsCount,
      activeHoldsAgg,
      failedWebhooksCount,
      recentInvoices,
    ] = await Promise.all([
      this.prisma.paymentInvoice.aggregate({
        where: { status: InvoiceStatus.PAID },
        _sum: { amount: true },
      }),
      this.prisma.paymentInvoice.count({
        where: { status: InvoiceStatus.PAID },
      }),
      this.prisma.paymentInvoice.count({
        where: { status: InvoiceStatus.PENDING },
      }),
      this.prisma.paymentInvoice.count({
        where: { status: { in: [InvoiceStatus.FAILED, InvoiceStatus.EXPIRED] } },
      }),
      this.prisma.subscription.count({
        where: { status: SubscriptionStatus.ACTIVE },
      }),
      this.prisma.creditReservationHold.aggregate({
        where: { status: ReservationStatus.ACTIVE },
        _count: { id: true },
        _sum: { amount: true },
      }),
      this.prisma.webhookEvent.count({
        where: { processingError: { not: null } },
      }),
      this.prisma.paymentInvoice.findMany({
        take: 20,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { fullName: true, email: true } },
          subscription: {
            include: {
              plan: { select: { name: true, code: true } },
            },
          },
        },
      }),
    ]);

    return {
      kpis: {
        paidRevenueIdr: Number(paidRevenueAgg._sum.amount || 0),
        paidInvoicesCount,
        pendingInvoicesCount,
        failedOrExpiredInvoicesCount,
        activeSubscriptionsCount,
        activeHoldsCount: activeHoldsAgg._count.id || 0,
        totalCreditsHeld: Number(activeHoldsAgg._sum.amount || 0),
        failedWebhooksCount,
      },
      recentInvoices: recentInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        userName: inv.user?.fullName || 'Unknown',
        userEmail: inv.user?.email || '-',
        planName: inv.subscription?.plan?.name || inv.subscription?.plan?.code || 'Paket Pro',
        amount: Number(inv.amount || 0),
        currency: inv.currency || 'IDR',
        status: inv.status,
        paymentMethod: inv.paymentMethod || '-',
        paidAt: inv.paidAt,
        expiresAt: inv.expiresAt,
        createdAt: inv.createdAt,
      })),
    };
  }

  /**
   * Mengambil daftar telemetri penggunaan AI terbaru beserta ringkasan per taskType.
   */
  async getAiTelemetry(query: TelemetryQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [total, items, byTaskType] = await Promise.all([
      this.prisma.aiUsageTelemetry.count(),
      this.prisma.aiUsageTelemetry.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      }),
      this.prisma.aiUsageTelemetry.groupBy({
        by: ['taskType'],
        _count: { id: true },
        _sum: { totalTokens: true, costUsd: true },
        _avg: { latencyMs: true },
      }),
    ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        userId: item.userId,
        userName: item.user?.fullName || 'Unknown',
        userEmail: item.user?.email || '-',
        taskType: item.taskType,
        provider: item.provider,
        modelName: item.modelName,
        promptVersion: item.promptVersion,
        inputTokens: item.inputTokens,
        outputTokens: item.outputTokens,
        totalTokens: item.totalTokens,
        costUsd: Number(item.costUsd),
        latencyMs: item.latencyMs,
        status: item.status,
        errorCode: item.errorCode,
        createdAt: item.createdAt,
      })),
      taskBreakdown: byTaskType.map((t) => ({
        taskType: t.taskType,
        calls: t._count.id,
        totalTokens: t._sum.totalTokens || 0,
        costUsd: Number(t._sum.costUsd || 0),
        avgLatencyMs: Math.round(t._avg.latencyMs || 0),
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  /**
   * Mengambil daftar pengguna beserta saldo tersedia, saldo ditahan, paket aktif, dan jumlah aksi AI.
   * Mode default (`paginated !== true`) mengembalikan AdminUser[] untuk kompatibilitas mundur.
   */
  async getUsers(
    query: AdminUsersQueryDto = {},
  ): Promise<AdminUserItem[] | PaginatedAdminUsersResult> {
    const where: Prisma.UserWhereInput = { deletedAt: null };

    if (query.role) {
      where.role = query.role;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { fullName: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
      ];
    }

    const userInclude = {
      creditAccount: true,
      subscriptions: {
        where: { status: SubscriptionStatus.ACTIVE },
        include: { plan: true },
        orderBy: { createdAt: 'desc' as const },
        take: 1,
      },
      _count: {
        select: { aiUsageTelemetries: true },
      },
    };

    if (query.paginated === true) {
      const page = query.page ?? 1;
      const limit = query.limit ?? 25;
      const skip = (page - 1) * limit;

      const [total, users] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.findMany({
          where,
          skip,
          take: limit,
          include: userInclude,
          orderBy: { createdAt: 'desc' },
        }),
      ]);

      return {
        items: users.map((u) => this.mapAdminUserRow(u)),
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        },
      };
    }

    const users = await this.prisma.user.findMany({
      where,
      include: userInclude,
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 100,
    });

    return users.map((u) => this.mapAdminUserRow(u));
  }

  /**
   * Melakukan penyesuaian kredit manual oleh admin dengan delegasi penuh ke CreditLedgerService.
   */
  async adjustCredits(
    adminUserId: string,
    targetUserId: string,
    dto: AdjustCreditDto,
    ipAddress?: string,
    userAgent?: string,
    actorRole: UserRole = UserRole.ADMIN,
  ) {
    if (adminUserId === targetUserId) {
      throw new BadRequestException(
        'Administrator tidak dapat menyesuaikan saldo kredit akunnya sendiri.',
      );
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, fullName: true, role: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`User tidak ditemukan: ${targetUserId}`);
    }

    const isTargetStaff =
      targetUser.role === UserRole.ADMIN || targetUser.role === UserRole.SUPER_ADMIN;
    if (actorRole !== UserRole.SUPER_ADMIN && isTargetStaff) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang dapat menyesuaikan kredit akun staff/administrator.',
      );
    }

    const idempotencyKey =
      dto.idempotencyKey || `admin-adj-${targetUserId}-${Date.now()}-${randomUUID().slice(0, 8)}`;

    const ledgerEntry = await this.creditLedgerService.adjust(
      targetUserId,
      dto.amount,
      idempotencyKey,
      adminUserId,
      dto.reason,
      {
        actorRole,
        ipAddress: ipAddress || null,
        userAgent: userAgent || 'FreshCareer Admin Console',
        actionName: 'ADMIN.CREDIT_ADJUSTMENT',
      },
    );

    this.invalidateReconciliationCache();

    this.logger.log(
      `Admin [${adminUserId}] adjusted credits for User [${targetUserId}]: ${dto.amount} (Reason: ${dto.reason})`,
    );

    return {
      success: true,
      newBalance: ledgerEntry.balanceAfter,
      ledgerEntryId: ledgerEntry.id,
    };
  }

  /**
   * Mengubah status pengguna (ACTIVE / SUSPENDED) dan mencatatnya ke immutable AuditLog.
   */
  async updateUserStatus(
    adminUserId: string,
    targetUserId: string,
    dto: UpdateUserStatusDto,
    ipAddress?: string,
    userAgent?: string,
    actorRole: UserRole = UserRole.ADMIN,
  ) {
    if (adminUserId === targetUserId) {
      throw new BadRequestException('Administrator tidak dapat mengubah status akunnya sendiri.');
    }

    const existing = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, status: true, role: true, email: true },
    });

    if (!existing) {
      throw new NotFoundException(`Pengguna tidak ditemukan: ${targetUserId}`);
    }

    const isTargetStaff =
      existing.role === UserRole.ADMIN || existing.role === UserRole.SUPER_ADMIN;
    if (actorRole !== UserRole.SUPER_ADMIN && isTargetStaff) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang dapat mengubah status akun staff/administrator.',
      );
    }

    if (existing.role === UserRole.SUPER_ADMIN && dto.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException(
        'Akun SUPER_ADMIN lain tidak dapat di-suspend melalui konsol ini.',
      );
    }

    if (existing.status === dto.status) {
      throw new BadRequestException('Status pengguna sudah sama dengan status yang diminta.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: targetUserId },
        data: { status: dto.status },
      });

      if (dto.status === UserStatus.SUSPENDED) {
        await tx.refreshToken?.updateMany?.({
          where: { userId: targetUserId, isRevoked: false },
          data: { isRevoked: true },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          actorRole,
          action: 'ADMIN.USER_STATUS_CHANGE',
          targetEntity: 'users',
          targetId: targetUserId,
          ipAddress: ipAddress || null,
          userAgent: userAgent || 'FreshCareer Admin Console',
          oldState: { status: existing.status },
          newState: { status: dto.status, reason: dto.reason || 'Admin action' },
        },
      });

      return user;
    });

    return updated;
  }

  /**
   * Mengaktifkan paket Pro / Career Pass atau menurunkan ke Gratis secara manual oleh admin (SOC2 Audited).
   */
  async updateUserSubscription(
    adminUserId: string,
    targetUserId: string,
    dto: UpdateUserPlanDto,
    ipAddress?: string,
    userAgent?: string,
    actorRole: UserRole = UserRole.ADMIN,
  ) {
    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        subscriptions: {
          where: { status: SubscriptionStatus.ACTIVE },
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!targetUser) {
      throw new NotFoundException(`Pengguna tidak ditemukan: ${targetUserId}`);
    }

    const isTargetStaff =
      targetUser.role === UserRole.ADMIN || targetUser.role === UserRole.SUPER_ADMIN;
    if (actorRole !== UserRole.SUPER_ADMIN && isTargetStaff) {
      throw new ForbiddenException(
        'Hanya SUPER_ADMIN yang dapat mengubah paket akun staff/administrator.',
      );
    }
    if (isTargetStaff) {
      throw new BadRequestException(
        'Akun administrator sudah memiliki akses Enterprise Staff penuh.',
      );
    }

    const previousPlanCode = targetUser.subscriptions[0]?.plan?.code ?? 'FREE';
    if (previousPlanCode === dto.planCode) {
      throw new BadRequestException(`Pengguna sudah berada pada paket ${dto.planCode}.`);
    }

    let plan = await this.prisma.subscriptionPlan.findUnique({
      where: { code: dto.planCode },
    });

    if (!plan) {
      const canonical = CANONICAL_SUBSCRIPTION_PLANS.find((c) => c.code === dto.planCode);
      if (!canonical) {
        throw new NotFoundException(`Paket langganan tidak ditemukan: ${dto.planCode}`);
      }
      plan = await this.prisma.subscriptionPlan.upsert({
        where: { code: canonical.code },
        update: {},
        create: {
          code: canonical.code,
          name: canonical.name,
          price: canonical.price,
          currency: canonical.currency,
          billingPeriodDays: canonical.billingPeriodDays,
          monthlyCredits: canonical.monthlyCredits,
          features: canonical.features as Prisma.InputJsonValue,
          isActive: canonical.isActive,
        },
      });
    }

    const shouldGrantCredits = dto.planCode !== 'FREE' && dto.grantPlanCredits !== false;
    const now = new Date();
    const periodEnd = new Date(now.getTime() + plan.billingPeriodDays * 24 * 60 * 60 * 1000);

    const createdSubscriptionId = await this.prisma.$transaction(async (tx) => {
      await tx.subscription.updateMany({
        where: {
          userId: targetUserId,
          status: SubscriptionStatus.ACTIVE,
        },
        data: {
          status:
            dto.planCode === 'FREE' ? SubscriptionStatus.CANCELED : SubscriptionStatus.EXPIRED,
        },
      });

      let newSubId: string | null = null;
      if (dto.planCode !== 'FREE') {
        const createdSub = await tx.subscription.create({
          data: {
            userId: targetUserId,
            planId: plan.id,
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
            externalSubscriptionId: `ADMIN_GRANT_${randomUUID().slice(0, 8)}`,
          },
        });
        newSubId = createdSub.id;
      }

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          actorRole,
          action: 'ADMIN.USER_PLAN_CHANGE',
          targetEntity: 'subscriptions',
          targetId: newSubId || targetUserId,
          ipAddress: ipAddress || null,
          userAgent: userAgent || 'FreshCareer Admin Console',
          oldState: { planCode: previousPlanCode },
          newState: {
            planCode: dto.planCode,
            planName: plan.name,
            grantPlanCredits: shouldGrantCredits,
            reason: dto.reason?.trim() || 'Aktivasi paket oleh Admin',
          },
        },
      });

      return newSubId;
    });

    let creditsGranted = 0;
    if (shouldGrantCredits) {
      creditsGranted =
        plan.billingPeriodDays >= 365 ? plan.monthlyCredits * 12 : plan.monthlyCredits;
      await this.creditLedgerService.topup(
        targetUserId,
        creditsGranted,
        `admin-plan-${targetUserId}-${Date.now()}-${randomUUID().slice(0, 8)}`,
        createdSubscriptionId || targetUserId,
        `Aktivasi Paket ${plan.name} oleh Admin`,
        LedgerEntryType.PLAN_ALLOWANCE,
        'SUBSCRIPTION',
      );
    }

    this.invalidateReconciliationCache();

    this.logger.log(
      `Admin [${adminUserId}] changed plan for User [${targetUserId}]: ${previousPlanCode} -> ${dto.planCode} (creditsGranted=${creditsGranted})`,
    );

    return {
      success: true,
      userId: targetUserId,
      planCode: dto.planCode,
      planName: plan.name,
      creditsGranted,
    };
  }

  /**
   * Mengambil jejak Audit Log SOC2 beserta metrik ringkasan (W09).
   */
  async getAuditLogs(query: AuditLogQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const where: Prisma.AuditLogWhereInput = {};

    if (query.category && query.category !== 'ALL') {
      if (query.category === 'ADMIN') {
        where.OR = [{ action: { startsWith: 'ADMIN' } }, { action: 'CREDIT_ADMIN_ADJUSTMENT' }];
      } else if (query.category === 'AUTH') {
        where.action = { startsWith: 'AUTH' };
      } else if (query.category === 'CREDIT') {
        where.OR = [{ action: { startsWith: 'CREDIT' } }, { action: 'ADMIN.CREDIT_ADJUSTMENT' }];
      } else if (query.category === 'BILLING') {
        where.action = { startsWith: 'BILLING' };
      } else if (query.category === 'USER') {
        where.OR = [
          { action: { startsWith: 'USER' } },
          { action: 'ADMIN.USER_STATUS_CHANGE' },
          { action: 'AUTH_REGISTER' },
          { action: 'AUTH_EMAIL_VERIFIED' },
        ];
      }
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      where.AND = [
        {
          OR: [
            { action: { contains: term, mode: 'insensitive' } },
            { targetEntity: { contains: term, mode: 'insensitive' } },
            { targetId: { contains: term, mode: 'insensitive' } },
            { actor: { fullName: { contains: term, mode: 'insensitive' } } },
            { actor: { email: { contains: term, mode: 'insensitive' } } },
          ],
        },
      ];
    }

    const reconciliationPromise =
      query.includeReconciliation === false
        ? Promise.resolve({
            totalAccountsChecked: this.reconciliationCache?.result.totalAccountsChecked ?? 0,
            discrepancyCount: this.reconciliationCache?.result.discrepancyCount ?? 0,
            reconciledAt:
              this.reconciliationCache?.result.reconciledAt ?? new Date(0).toISOString(),
            anomalies: this.reconciliationCache?.result.anomalies ?? [],
          })
        : this.reconcileLedgers({ force: false });

    const [total, logs, adminAdjustmentsLast30Days, tokenReuseBlockedCount, reconciliation] =
      await Promise.all([
        this.prisma.auditLog.count({ where }),
        this.prisma.auditLog.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            actor: { select: { id: true, fullName: true, email: true, role: true } },
          },
        }),
        this.prisma.auditLog.count({
          where: {
            createdAt: { gte: thirtyDaysAgo },
            OR: [{ action: { startsWith: 'ADMIN' } }, { action: 'CREDIT_ADMIN_ADJUSTMENT' }],
          },
        }),
        this.prisma.auditLog.count({
          where: {
            OR: [{ action: { contains: 'REUSE' } }, { action: { contains: 'REVOKED' } }],
          },
        }),
        reconciliationPromise,
      ]);

    return {
      kpis: {
        ledgerDiscrepancy: reconciliation.discrepancyCount,
        totalAccountsChecked: reconciliation.totalAccountsChecked,
        adminAdjustmentsLast30Days,
        tokenReuseBlockedCount,
        totalLogs: total,
      },
      items: logs.map((l) => ({
        id: l.id,
        createdAt: l.createdAt,
        actorName: l.actor?.fullName || 'SYSTEM',
        actorEmail: l.actor?.email || null,
        actorRole: l.actorRole || l.actor?.role || 'SYSTEM',
        action: l.action,
        targetEntity: l.targetEntity,
        targetId: l.targetId,
        ipAddress: l.ipAddress || '-',
        userAgent: l.userAgent || '-',
        oldState: l.oldState,
        newState: l.newState,
      })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}
