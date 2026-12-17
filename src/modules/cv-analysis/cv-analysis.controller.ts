import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RawCvDocument, CvAtsAuditReport } from '@prisma/client';
import { CvAnalysisService, ExtractProfileFromCvResult } from './cv-analysis.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditCvDto, ExtractProfileFromCvDto, MockUploadCvDto } from './dto/cv-analysis.dto';

@Controller('cv')
@UseGuards(JwtAuthGuard)
export class CvAnalysisController {
  constructor(private readonly cvAnalysisService: CvAnalysisService) {}

  @Post('upload')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
      fileFilter: (
        _req: unknown,
        file: Express.Multer.File,
        callback: (error: Error | null, acceptFile: boolean) => void,
      ): void => {
        const allowedMimeTypes = [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/msword',
        ];
        if (
          !allowedMimeTypes.includes(file.mimetype) &&
          !file.originalname.match(/\.(pdf|docx|doc)$/i)
        ) {
          return callback(
            new BadRequestException(
              'Format file tidak didukung. Hanya file PDF dan DOCX maksimal 5MB yang diperbolehkan.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async uploadCv(
    @CurrentUser('id') userId: string,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<RawCvDocument> {
    if (!file) {
      throw new BadRequestException('File is required for CV upload');
    }
    return this.cvAnalysisService.uploadCv(userId, file);
  }

  @Post('upload-mock')
  @HttpCode(HttpStatus.CREATED)
  async uploadMockCv(
    @CurrentUser('id') userId: string,
    @Body() dto: MockUploadCvDto,
  ): Promise<RawCvDocument> {
    return this.cvAnalysisService.uploadCv(userId, undefined, dto);
  }

  @Post(':cvId/audit')
  @HttpCode(HttpStatus.OK)
  async auditCv(
    @CurrentUser('id') userId: string,
    @Param('cvId') cvId: string,
    @Body() dto: AuditCvDto,
  ): Promise<CvAtsAuditReport> {
    return this.cvAnalysisService.auditCv(userId, cvId, dto.idempotencyKey);
  }

  @Post(':cvId/extract-profile')
  @HttpCode(HttpStatus.OK)
  async extractProfileFromCv(
    @CurrentUser('id') userId: string,
    @Param('cvId') cvId: string,
    @Body() dto: ExtractProfileFromCvDto,
  ): Promise<ExtractProfileFromCvResult> {
    return this.cvAnalysisService.extractProfileFromCv(userId, cvId, dto);
  }

  @Get(':cvId/audit')
  async getAuditReport(
    @CurrentUser('id') userId: string,
    @Param('cvId') cvId: string,
  ): Promise<CvAtsAuditReport> {
    return this.cvAnalysisService.getAuditReport(userId, cvId);
  }

  @Get()
  async listUserCvs(@CurrentUser('id') userId: string): Promise<readonly RawCvDocument[]> {
    return this.cvAnalysisService.listUserCvs(userId);
  }
}
