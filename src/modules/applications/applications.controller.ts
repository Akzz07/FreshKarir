import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  ApplicationFunnelMetrics,
  ApplicationsService,
  SerializedJobApplication,
} from './applications.service';
import {
  CreateApplicationDto,
  UpdateApplicationDto,
  UpdateApplicationStageDto,
} from './dto/applications.dto';

@UseGuards(JwtAuthGuard)
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async listApplications(@CurrentUser('id') userId: string): Promise<{
    items: SerializedJobApplication[];
    funnel: ApplicationFunnelMetrics;
  }> {
    return this.applicationsService.listApplications(userId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createApplication(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateApplicationDto,
  ): Promise<SerializedJobApplication> {
    return this.applicationsService.createApplication(userId, dto);
  }

  @Patch(':id/stage')
  @HttpCode(HttpStatus.OK)
  async updateStage(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationStageDto,
  ): Promise<SerializedJobApplication> {
    return this.applicationsService.updateStage(userId, id, dto);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async updateApplication(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationDto,
  ): Promise<SerializedJobApplication> {
    return this.applicationsService.updateApplication(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async deleteApplication(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ): Promise<{ deleted: boolean; id: string }> {
    return this.applicationsService.deleteApplication(userId, id);
  }
}
