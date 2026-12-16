import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { AiModule } from '../ai/ai.module';
import { CareerProfileModule } from '../career-profile/career-profile.module';
import { CreditsModule } from '../credits/credits.module';
import { ResumesService } from './resumes.service';
import { ResumesController } from './resumes.controller';

@Module({
  imports: [PrismaModule, AiModule, CareerProfileModule, CreditsModule],
  controllers: [ResumesController],
  providers: [ResumesService],
  exports: [ResumesService],
})
export class ResumesModule {}
