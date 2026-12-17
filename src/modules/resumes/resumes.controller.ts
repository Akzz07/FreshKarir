import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Resume, ResumeExport } from '@prisma/client';
import { ResumesService } from './resumes.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  CreateResumeDto,
  ReorderSectionsDto,
  ExportResumeDto,
  TailorResumeDto,
} from './dto/resumes.dto';

@Controller('resumes')
@UseGuards(JwtAuthGuard)
export class ResumesController {
  constructor(private readonly resumesService: ResumesService) {}

  @Post('tailor')
  @HttpCode(HttpStatus.CREATED)
  async tailorResume(@CurrentUser('id') userId: string, @Body() dto: TailorResumeDto) {
    return this.resumesService.tailorResume(userId, dto);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createResume(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateResumeDto,
  ): Promise<Resume> {
    return this.resumesService.createResume(userId, dto);
  }

  @Get()
  async listResumes(@CurrentUser('id') userId: string): Promise<readonly Resume[]> {
    return this.resumesService.listResumes(userId);
  }

  @Get(':id')
  async getResume(@CurrentUser('id') userId: string, @Param('id') id: string): Promise<Resume> {
    return this.resumesService.getResume(userId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteResume(@CurrentUser('id') userId: string, @Param('id') id: string): Promise<void> {
    await this.resumesService.deleteResume(userId, id);
  }

  @Post(':id/reorder-sections')
  @HttpCode(HttpStatus.OK)
  async reorderSections(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: ReorderSectionsDto,
  ): Promise<{ success: boolean; reorderedCount: number }> {
    return this.resumesService.reorderSections(userId, id, dto);
  }

  @Post(':id/export')
  @HttpCode(HttpStatus.OK)
  async exportResume(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: ExportResumeDto,
  ): Promise<{ exportRecord: ResumeExport; atsPlainText: string }> {
    return this.resumesService.exportResume(userId, id, dto);
  }
}
