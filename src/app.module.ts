import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppConfigModule } from './config/config.module';
import { TraceIdMiddleware } from './common/middleware/trace-id.middleware';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './infrastructure/database/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { CreditsModule } from './modules/credits/credits.module';
import { AiModule } from './modules/ai/ai.module';
import { CareerProfileModule } from './modules/career-profile/career-profile.module';
import { CvAnalysisModule } from './modules/cv-analysis/cv-analysis.module';
import { JobAnalysisModule } from './modules/job-analysis/job-analysis.module';
import { ResumesModule } from './modules/resumes/resumes.module';
import { CoverLettersModule } from './modules/cover-letters/cover-letters.module';
import { AdminModule } from './modules/admin/admin.module';
import { BillingModule } from './modules/billing/billing.module';
import { ApplicationsModule } from './modules/applications/applications.module';

@Module({
  imports: [
    ...(process.env.VERCEL ? [] : [ScheduleModule.forRoot()]),
    AppConfigModule,
    PrismaModule,
    AuthModule,
    UsersModule,
    CreditsModule,
    AiModule,
    CareerProfileModule,
    CvAnalysisModule,
    JobAnalysisModule,
    ResumesModule,
    CoverLettersModule,
    HealthModule,
    AdminModule,
    BillingModule,
    ApplicationsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TraceIdMiddleware).forRoutes('*');
  }
}
