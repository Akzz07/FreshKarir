import * as crypto from 'crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InvoiceStatus,
  LedgerEntryType,
  PaymentInvoice,
  Prisma,
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@prisma/client';
import { Environment } from '../../config/env.validation';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditLedgerService } from '../credits/services/credit-ledger.service';
import { CANONICAL_SUBSCRIPTION_PLANS } from './billing.constants';
import { CancelSubscriptionDto, CheckoutPlanDto, PaymentWebhookDto } from './dto/billing.dto';

const DEFAULT_WEBHOOK_SECRET = 'freshcareer_dev_webhook_secret_key';
const HOURS_TO_MS = 60 * 60 * 1000;
const DAYS_TO_MS = 24 * HOURS_TO_MS;

export interface BillingStatusResponse {
  activeSubscription: (Subscription & { plan: SubscriptionPlan }) | null;
  invoices: PaymentInvoice[];
}

export interface CheckoutPlanResponse {
  invoice: PaymentInvoice;
  plan: SubscriptionPlan;
}

export interface WebhookResult {
  received: boolean;
  deduplicated: boolean;
  eventId?: string;
  invoiceStatus?: InvoiceStatus;
  creditsGranted?: number;
  subscriptionStatus?: SubscriptionStatus;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly creditLedgerService: CreditLedgerService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Menghasilkan HMAC-SHA256 hex signature dari string kanonikal `eventId:invoiceNumber:eventType`.
   */
  computeWebhookSignature(eventId: string, invoiceNumber: string, eventType: string): string {
    const secret = this.configService.get<string>(
      'app.billing.webhookSecret',
      DEFAULT_WEBHOOK_SECRET,
    );
    const payload = `${eventId}:${invoiceNumber}:${eventType}`;
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  /**
   * Memverifikasi signature HMAC-SHA256 menggunakan perbandingan constant-time.
   */
  verifyWebhookSignature(
    signature: string | undefined,
    eventId: string,
    invoiceNumber: string,
    eventType: string,
  ): boolean {
    if (!signature || typeof signature !== 'string') {
      return false;
    }

    const expectedHex = this.computeWebhookSignature(eventId, invoiceNumber, eventType);
    const normalizedProvided = signature.trim().toLowerCase();

    const expectedBuf = Buffer.from(expectedHex, 'utf8');
    const providedBuf = Buffer.from(normalizedProvided, 'utf8');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  }

  /**
   * Mengambil seluruh paket aktif dan menjamin 3 paket kanonikal tersedia di database.
   */
  async getPlans(): Promise<SubscriptionPlan[]> {
    let plans = await this.prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { price: 'asc' },
    });

    const existingCodes = new Set(plans.map((p) => p.code));
    const missingCanonical = CANONICAL_SUBSCRIPTION_PLANS.filter(
      (canonical) => !existingCodes.has(canonical.code),
    );

    if (missingCanonical.length > 0) {
      for (const plan of missingCanonical) {
        await this.prisma.subscriptionPlan.upsert({
          where: { code: plan.code },
          update: {},
          create: {
            code: plan.code,
            name: plan.name,
            price: plan.price,
            currency: plan.currency,
            billingPeriodDays: plan.billingPeriodDays,
            monthlyCredits: plan.monthlyCredits,
            features: plan.features as Prisma.InputJsonValue,
            isActive: plan.isActive,
          },
        });
      }

      plans = await this.prisma.subscriptionPlan.findMany({
        where: { isActive: true },
        orderBy: { price: 'asc' },
      });
    }

    return [...plans].sort((a, b) => Number(a.price) - Number(b.price));
  }

  /**
   * Mengambil status langganan aktif terkini beserta maks 20 riwayat invoice pengguna.
   */
  async getUserBillingStatus(userId: string): Promise<BillingStatusResponse> {
    const [activeSubscription, invoices] = await Promise.all([
      this.prisma.subscription.findFirst({
        where: {
          userId,
          status: SubscriptionStatus.ACTIVE,
        },
        include: {
          plan: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      }),
      this.prisma.paymentInvoice.findMany({
        where: { userId },
        include: {
          subscription: {
            include: {
              plan: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    return {
      activeSubscription,
      invoices,
    };
  }

  /**
   * Membuat langganan sementara (TRIALING) dan invoice PENDING untuk paket berbayar.
   */
  async checkoutPlan(userId: string, dto: CheckoutPlanDto): Promise<CheckoutPlanResponse> {
    const plan = await this.prisma.subscriptionPlan.findUnique({
      where: { code: dto.planCode },
    });

    if (!plan) {
      throw new NotFoundException(`Subscription plan '${dto.planCode}' not found`);
    }

    if (plan.code === 'FREE' || Number(plan.price) <= 0) {
      throw new BadRequestException('Free plan cannot be checked out for paid billing');
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * HOURS_TO_MS);
    const periodEnd = new Date(now.getTime() + plan.billingPeriodDays * DAYS_TO_MS);
    const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const invoiceNumber = `INV-FC-${Date.now()}-${randomSuffix}`;
    const paymentMethod = dto.paymentMethod ?? 'QRIS';

    const invoice = await this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.create({
        data: {
          userId,
          planId: plan.id,
          status: SubscriptionStatus.TRIALING,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });

      const createdInvoice = await tx.paymentInvoice.create({
        data: {
          userId,
          subscriptionId: subscription.id,
          invoiceNumber,
          amount: plan.price,
          currency: plan.currency,
          status: InvoiceStatus.PENDING,
          paymentMethod,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'BILLING.CHECKOUT_CREATED',
          targetEntity: 'PaymentInvoice',
          targetId: createdInvoice.id,
          newState: {
            invoiceNumber: createdInvoice.invoiceNumber,
            subscriptionId: subscription.id,
            planCode: plan.code,
            amount: Number(plan.price),
            paymentMethod,
            status: InvoiceStatus.PENDING,
          },
        },
      });

      return createdInvoice;
    });

    return { invoice, plan };
  }

  /**
   * Memproses webhook pembayaran secara idempoten dengan verifikasi HMAC-SHA256.
   */
  async handleWebhook(dto: PaymentWebhookDto, signature?: string): Promise<WebhookResult> {
    if (!this.verifyWebhookSignature(signature, dto.eventId, dto.invoiceNumber, dto.eventType)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: { eventId: dto.eventId },
    });
    if (existingEvent?.isProcessed) {
      this.logger.warn(`[Webhook Deduplication] Event [${dto.eventId}] already processed.`);
      return {
        received: true,
        deduplicated: true,
        eventId: dto.eventId,
      };
    }

    const payloadJson = JSON.parse(JSON.stringify(dto)) as Prisma.InputJsonValue;
    await this.prisma.webhookEvent.upsert({
      where: { eventId: dto.eventId },
      update: {
        provider: dto.provider,
        eventType: dto.eventType,
        payload: payloadJson,
        isProcessed: false,
        processingError: null,
      },
      create: {
        provider: dto.provider,
        eventId: dto.eventId,
        eventType: dto.eventType,
        payload: payloadJson,
        isProcessed: false,
      },
    });

    const invoice = await this.prisma.paymentInvoice.findUnique({
      where: { invoiceNumber: dto.invoiceNumber },
      include: {
        subscription: {
          include: {
            plan: true,
          },
        },
      },
    });

    if (!invoice) {
      await this.prisma.webhookEvent.update({
        where: { eventId: dto.eventId },
        data: {
          processingError: `Invoice ${dto.invoiceNumber} not found`,
        },
      });
      throw new NotFoundException(`Invoice '${dto.invoiceNumber}' not found`);
    }

    if (invoice.status === InvoiceStatus.PAID) {
      await this.prisma.webhookEvent.update({
        where: { eventId: dto.eventId },
        data: {
          isProcessed: true,
          processedAt: new Date(),
        },
      });
      return {
        received: true,
        deduplicated: true,
        invoiceStatus: invoice.status,
      };
    }

    if (dto.eventType === 'invoice.paid' || dto.eventType === 'payment.succeeded') {
      return this.activatePaidInvoice(dto, invoice);
    }

    return this.markInvoiceFailedOrExpired(dto, invoice);
  }

  /**
   * Simulator webhook internal khusus lingkungan non-production agar secret tidak terekspos ke browser.
   */
  async simulatePaidInvoice(
    userId: string,
    invoiceId: string,
    paymentMethod?: string,
  ): Promise<WebhookResult> {
    if (this.configService.get<Environment>('app.env') === Environment.Production) {
      throw new ForbiddenException('Payment simulation is disabled in production');
    }

    const invoice = await this.prisma.paymentInvoice.findUnique({
      where: { id: invoiceId },
    });

    if (!invoice || invoice.userId !== userId) {
      throw new NotFoundException('Invoice tidak ditemukan');
    }

    if (invoice.status !== InvoiceStatus.PENDING) {
      throw new BadRequestException(
        `Invoice tidak berstatus PENDING (status saat ini: ${invoice.status})`,
      );
    }

    const eventId = `sim-evt-${invoice.invoiceNumber}`;
    const eventType = 'invoice.paid' as const;
    const signature = this.computeWebhookSignature(eventId, invoice.invoiceNumber, eventType);

    return this.handleWebhook(
      {
        provider: 'MOCK_GATEWAY',
        eventId,
        eventType,
        invoiceNumber: invoice.invoiceNumber,
        paymentMethod: paymentMethod ?? invoice.paymentMethod ?? 'QRIS',
        amount: Number(invoice.amount),
      },
      signature,
    );
  }

  /**
   * Menjadwalkan pembatalan perpanjangan otomatis pada akhir periode aktif.
   */
  async cancelAutoRenew(
    userId: string,
    dto?: CancelSubscriptionDto,
  ): Promise<Subscription & { plan: SubscriptionPlan }> {
    const activeSubscription = await this.prisma.subscription.findFirst({
      where: {
        userId,
        status: SubscriptionStatus.ACTIVE,
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!activeSubscription) {
      throw new NotFoundException('Tidak ada langganan aktif untuk dibatalkan');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.subscription.update({
        where: { id: activeSubscription.id },
        data: { cancelAtPeriodEnd: true },
        include: { plan: true },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'BILLING.SUBSCRIPTION_CANCEL_SCHEDULED',
          targetEntity: 'Subscription',
          targetId: activeSubscription.id,
          oldState: { cancelAtPeriodEnd: activeSubscription.cancelAtPeriodEnd },
          newState: {
            cancelAtPeriodEnd: true,
            reason: dto?.reason ?? null,
          },
        },
      });

      return updated;
    });
  }

  private async activatePaidInvoice(
    dto: PaymentWebhookDto,
    invoice: PaymentInvoice & {
      subscription: (Subscription & { plan: SubscriptionPlan }) | null;
    },
  ): Promise<WebhookResult> {
    if (!invoice.subscription?.plan) {
      await this.prisma.webhookEvent.update({
        where: { eventId: dto.eventId },
        data: {
          processingError: `Subscription or plan missing for invoice ${invoice.invoiceNumber}`,
        },
      });
      throw new NotFoundException(
        `Subscription or plan missing for invoice ${invoice.invoiceNumber}`,
      );
    }

    const plan = invoice.subscription.plan;
    const subscription = invoice.subscription;
    const now = new Date();
    const periodEnd = new Date(now.getTime() + plan.billingPeriodDays * DAYS_TO_MS);
    const resolvedMethod = dto.paymentMethod ?? invoice.paymentMethod ?? 'QRIS';

    await this.prisma.$transaction(async (tx) => {
      await tx.paymentInvoice.update({
        where: { id: invoice.id },
        data: {
          status: InvoiceStatus.PAID,
          paidAt: now,
          paymentMethod: resolvedMethod,
        },
      });

      await tx.subscription.updateMany({
        where: {
          userId: invoice.userId,
          status: SubscriptionStatus.ACTIVE,
          id: { not: subscription.id },
        },
        data: {
          status: SubscriptionStatus.EXPIRED,
        },
      });

      await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });

      await tx.webhookEvent.update({
        where: { eventId: dto.eventId },
        data: {
          isProcessed: true,
          processedAt: now,
          processingError: null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: invoice.userId,
          action: 'BILLING.SUBSCRIPTION_ACTIVATED',
          targetEntity: 'Subscription',
          targetId: subscription.id,
          oldState: {
            invoiceStatus: invoice.status,
            subscriptionStatus: subscription.status,
          },
          newState: {
            invoiceStatus: InvoiceStatus.PAID,
            subscriptionStatus: SubscriptionStatus.ACTIVE,
            planCode: plan.code,
            invoiceNumber: invoice.invoiceNumber,
            paymentMethod: resolvedMethod,
          },
        },
      });
    });

    const creditsToGrant =
      plan.billingPeriodDays >= 365 ? plan.monthlyCredits * 12 : plan.monthlyCredits;

    await this.creditLedgerService.topup(
      invoice.userId,
      creditsToGrant,
      `invoice:${invoice.invoiceNumber}:allowance`,
      invoice.id,
      `Kuota Paket ${plan.name}`,
      LedgerEntryType.PLAN_ALLOWANCE,
      'SUBSCRIPTION',
    );

    return {
      received: true,
      deduplicated: false,
      creditsGranted: creditsToGrant,
      subscriptionStatus: SubscriptionStatus.ACTIVE,
    };
  }

  private async markInvoiceFailedOrExpired(
    dto: PaymentWebhookDto,
    invoice: PaymentInvoice,
  ): Promise<WebhookResult> {
    const nextStatus =
      dto.eventType === 'payment.failed' ? InvoiceStatus.FAILED : InvoiceStatus.EXPIRED;
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.paymentInvoice.update({
        where: { id: invoice.id },
        data: { status: nextStatus },
      });

      await tx.webhookEvent.update({
        where: { eventId: dto.eventId },
        data: {
          isProcessed: true,
          processedAt: now,
          processingError: null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: invoice.userId,
          action:
            nextStatus === InvoiceStatus.FAILED
              ? 'BILLING.PAYMENT_FAILED'
              : 'BILLING.INVOICE_EXPIRED',
          targetEntity: 'PaymentInvoice',
          targetId: invoice.id,
          oldState: { invoiceStatus: invoice.status },
          newState: {
            invoiceStatus: nextStatus,
            invoiceNumber: invoice.invoiceNumber,
            eventId: dto.eventId,
          },
        },
      });
    });

    return {
      received: true,
      deduplicated: false,
      invoiceStatus: nextStatus,
    };
  }
}
