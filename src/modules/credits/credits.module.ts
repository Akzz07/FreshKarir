import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { CreditAccountService } from './services/credit-account.service';
import { CreditLedgerService } from './services/credit-ledger.service';
import { CreditHoldService } from './services/credit-hold.service';
import { CreditCleanerCronService } from './services/credit-cleaner-cron.service';
import { CreditsController } from './credits.controller';

@Module({
  imports: [PrismaModule],
  controllers: [CreditsController],
  providers: [
    CreditAccountService,
    CreditLedgerService,
    CreditHoldService,
    CreditCleanerCronService,
  ],
  exports: [CreditAccountService, CreditLedgerService, CreditHoldService],
})
export class CreditsModule {}
