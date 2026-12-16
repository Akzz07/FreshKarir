import { Type } from 'class-transformer';
import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';

export const CHECKOUT_PLAN_CODES = ['PRO_MONTHLY', 'CAREER_PASS'] as const;

export const WEBHOOK_EVENT_TYPES = [
  'invoice.paid',
  'payment.succeeded',
  'payment.failed',
  'invoice.expired',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export class CheckoutPlanDto {
  @IsIn(CHECKOUT_PLAN_CODES, {
    message: 'planCode harus bernilai PRO_MONTHLY atau CAREER_PASS',
  })
  planCode!: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;
}

export class PaymentWebhookDto {
  @IsString()
  @IsNotEmpty({ message: 'provider wajib diisi' })
  provider!: string;

  @IsString()
  @IsNotEmpty({ message: 'eventId wajib diisi' })
  eventId!: string;

  @IsIn(WEBHOOK_EVENT_TYPES, {
    message:
      'eventType harus salah satu dari: invoice.paid, payment.succeeded, payment.failed, invoice.expired',
  })
  eventType!: WebhookEventType;

  @IsString()
  @IsNotEmpty({ message: 'invoiceNumber wajib diisi' })
  invoiceNumber!: string;

  @IsOptional()
  @IsString()
  paymentMethod?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  amount?: number;
}

export class CancelSubscriptionDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class SimulatePaidDto {
  @IsOptional()
  @IsString()
  paymentMethod?: string;
}
