import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { AiModule } from '../ai/ai.module';
import { CareerProfileModule } from '../career-profile/career-profile.module';
import { JobAnalysisService } from './job-analysis.service';
import { JobAnalysisController } from './job-analysis.controller';
import { JobRadarFeedAdapter } from './job-radar-feed.adapter';
import { JobStreetDirectProvider } from './providers/jobstreet-direct.provider';
import { GlintsDirectProvider } from './providers/glints-direct.provider';
import { KalibrrDirectProvider } from './providers/kalibrr-direct.provider';
import { TechInAsiaDirectProvider } from './providers/techinasia-direct.provider';

@Module({
  imports: [PrismaModule, AiModule, CareerProfileModule],
  controllers: [JobAnalysisController],
  providers: [
    JobAnalysisService,
    JobRadarFeedAdapter,
    JobStreetDirectProvider,
    GlintsDirectProvider,
    KalibrrDirectProvider,
    TechInAsiaDirectProvider,
  ],
  exports: [JobAnalysisService, JobRadarFeedAdapter],
})
export class JobAnalysisModule {}
