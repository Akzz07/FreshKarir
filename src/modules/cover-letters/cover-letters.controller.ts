import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { CoverLetter } from '@prisma/client';
import { CoverLettersService } from './cover-letters.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { GenerateCoverLetterDto, UpdateCoverLetterDto } from './dto/cover-letters.dto';

@Controller('cover-letters')
@UseGuards(JwtAuthGuard)
export class CoverLettersController {
  constructor(private readonly coverLettersService: CoverLettersService) {}

  @Post('generate')
  @HttpCode(HttpStatus.CREATED)
  async generateCoverLetter(
    @CurrentUser('id') userId: string,
    @Body() dto: GenerateCoverLetterDto,
  ): Promise<CoverLetter> {
    return this.coverLettersService.generateCoverLetter(userId, dto);
  }

  @Get()
  async listCoverLetters(@CurrentUser('id') userId: string): Promise<readonly CoverLetter[]> {
    return this.coverLettersService.listCoverLetters(userId);
  }

  @Get(':id')
  async getCoverLetter(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ): Promise<CoverLetter> {
    return this.coverLettersService.getCoverLetter(userId, id);
  }

  @Patch(':id')
  async updateCoverLetter(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCoverLetterDto,
  ): Promise<CoverLetter> {
    return this.coverLettersService.updateCoverLetter(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCoverLetter(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.coverLettersService.deleteCoverLetter(userId, id);
  }
}
