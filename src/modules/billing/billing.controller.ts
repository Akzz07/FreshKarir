import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BillingService } from './billing.service';
import {
  CancelSubscriptionDto,
  CheckoutPlanDto,
  PaymentWebhookDto,
  SimulatePaidDto,
} from './dto/billing.dto';

@UseGuards(JwtAuthGuard)
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('plans')
  @HttpCode(HttpStatus.OK)
  async getPlans() {
    return this.billingService.getPlans();
  }

  @Get('status')
  @HttpCode(HttpStatus.OK)
  async getUserBillingStatus(@CurrentUser('id') userId: string) {
    return this.billingService.getUserBillingStatus(userId);
  }

  @Post('checkout')
  @HttpCode(HttpStatus.CREATED)
  async checkoutPlan(@CurrentUser('id') userId: string, @Body() dto: CheckoutPlanDto) {
    return this.billingService.checkoutPlan(userId, dto);
  }

  @Post('invoices/:id/simulate-paid')
  @HttpCode(HttpStatus.OK)
  async simulatePaidInvoice(
    @CurrentUser('id') userId: string,
    @Param('id') invoiceId: string,
    @Body() dto?: SimulatePaidDto,
  ) {
    return this.billingService.simulatePaidInvoice(userId, invoiceId, dto?.paymentMethod);
  }

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  async cancelAutoRenew(@CurrentUser('id') userId: string, @Body() dto: CancelSubscriptionDto) {
    return this.billingService.cancelAutoRenew(userId, dto);
  }

  @Public()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async handleWebhook(
    @Body() dto: PaymentWebhookDto,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    return this.billingService.handleWebhook(dto, signature);
  }
}
