import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { AiModule } from '../ai/ai.module';
import { CareerProfileModule } from '../career-profile/career-profile.module';
import { CoverLettersService } from './cover-letters.service';
import { CoverLettersController } from './cover-letters.controller';

@Module({
  imports: [PrismaModule, AiModule, CareerProfileModule],
  controllers: [CoverLettersController],
  providers: [CoverLettersService],
  exports: [CoverLettersService],
})
export class CoverLettersModule {}
