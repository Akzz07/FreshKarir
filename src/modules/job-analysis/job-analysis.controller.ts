import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JobAnalysisEvaluation } from '@prisma/client';
import { JobAnalysisService, JobRadarFeedResult } from './job-analysis.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AnalyzeJobDto } from './dto/analyze-job.dto';
import { JobRadarQueryDto } from './dto/job-radar-query.dto';
import { VerifyJobLivenessDto } from './dto/verify-job-liveness.dto';
import { PostingLivenessResult } from './providers/radar-provider.utils';

@Controller('jobs')
@UseGuards(JwtAuthGuard)
export class JobAnalysisController {
  constructor(private readonly jobAnalysisService: JobAnalysisService) {}

  @Post('analyze')
  @HttpCode(HttpStatus.OK)
  async analyzeJob(
    @CurrentUser('id') userId: string,
    @Body() dto: AnalyzeJobDto,
  ): Promise<JobAnalysisEvaluation> {
    return this.jobAnalysisService.analyzeJob(userId, dto);
  }

  @Post('verify-liveness')
  @HttpCode(HttpStatus.OK)
  async verifyJobLiveness(@Body() dto: VerifyJobLivenessDto): Promise<PostingLivenessResult> {
    return this.jobAnalysisService.verifyJobLiveness(dto.url);
  }

  @Get('history')
  async getUserEvaluations(
    @CurrentUser('id') userId: string,
  ): Promise<readonly JobAnalysisEvaluation[]> {
    return this.jobAnalysisService.getUserEvaluations(userId);
  }

  @Get('radar')
  async getJobRadarFeed(
    @CurrentUser('id') userId: string,
    @Query() query: JobRadarQueryDto,
  ): Promise<JobRadarFeedResult> {
    return this.jobAnalysisService.getJobRadarFeed(userId, query);
  }

  @Get(':id')
  async getEvaluationById(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ): Promise<JobAnalysisEvaluation> {
    return this.jobAnalysisService.getEvaluation(userId, id);
  }
}
