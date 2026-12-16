import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CreditLedgerEntry, CreditReservationHold } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreditAccountService } from './services/credit-account.service';
import { CreditLedgerService } from './services/credit-ledger.service';
import { CommitHoldResult, CreditHoldService } from './services/credit-hold.service';
import { AccountSummaryDto } from './dto/account-summary.dto';
import { LedgerQueryDto } from './dto/ledger-query.dto';
import { TopupCreditDto } from './dto/topup-credit.dto';
import { CreateHoldDto } from './dto/create-hold.dto';
import { CommitHoldDto } from './dto/commit-hold.dto';
import { ReleaseHoldDto } from './dto/release-hold.dto';

@UseGuards(JwtAuthGuard)
@Controller('credits')
export class CreditsController {
  constructor(
    private readonly accountService: CreditAccountService,
    private readonly ledgerService: CreditLedgerService,
    private readonly holdService: CreditHoldService,
  ) {}

  /**
   * Mengembalikan saldo tri-metric (Layar W02 & W08).
   */
  @Get('balance')
  @HttpCode(HttpStatus.OK)
  async getBalance(@CurrentUser('id') userId: string): Promise<AccountSummaryDto> {
    return this.accountService.getAccountSummary(userId);
  }

  /**
   * Mengambil riwayat mutasi kredit dengan paginasi (Layar W08).
   */
  @Get('ledger')
  @HttpCode(HttpStatus.OK)
  async getLedgerHistory(
    @CurrentUser('id') userId: string,
    @Query() query: LedgerQueryDto,
  ): Promise<{
    items: CreditLedgerEntry[];
    pagination: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  }> {
    return this.ledgerService.getLedgerHistory(userId, query);
  }

  /**
   * Mengambil daftar reservasi kredit yang sedang aktif.
   */
  @Get('holds')
  @HttpCode(HttpStatus.OK)
  async getActiveHolds(@CurrentUser('id') userId: string): Promise<CreditReservationHold[]> {
    return this.holdService.getActiveHolds(userId);
  }

  /**
   * Endpoint simulasi top-up kredit untuk lingkungan testing/pengembangan.
   */
  @Post('topup-mock')
  @HttpCode(HttpStatus.CREATED)
  async mockTopup(
    @CurrentUser('id') userId: string,
    @Body() dto: TopupCreditDto,
  ): Promise<CreditLedgerEntry> {
    return this.ledgerService.topup(
      userId,
      dto.amount,
      dto.idempotencyKey,
      dto.referenceId,
      dto.description,
    );
  }

  /**
   * Fase 1: Membuat reservasi kredit sementara (2-Phase Commit Hold).
   */
  @Post('holds')
  @HttpCode(HttpStatus.CREATED)
  async createHold(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateHoldDto,
  ): Promise<CreditReservationHold> {
    return this.holdService.createHold(
      userId,
      dto.amount,
      dto.idempotencyKey,
      dto.taskType,
      dto.referenceId,
      dto.ttlSeconds,
    );
  }

  /**
   * Fase 2 Sukses: Komit pemotongan kredit riil.
   */
  @Post('holds/:id/commit')
  @HttpCode(HttpStatus.OK)
  async commitHold(
    @Param('id') holdId: string,
    @Body() dto: CommitHoldDto,
  ): Promise<CommitHoldResult> {
    return this.holdService.commitHold(
      holdId,
      dto.idempotencyKey,
      dto.actualCost,
      dto.referenceId,
      dto.description,
    );
  }

  /**
   * Fase 2 Batal/Gagal: Melepaskan kuota reservasi yang ditahan.
   */
  @Post('holds/:id/release')
  @HttpCode(HttpStatus.OK)
  async releaseHold(
    @Param('id') holdId: string,
    @Body() dto: ReleaseHoldDto,
  ): Promise<CreditReservationHold> {
    return this.holdService.releaseHold(holdId, dto.reason);
  }
}
