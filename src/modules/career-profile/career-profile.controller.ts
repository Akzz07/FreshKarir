import {
  Controller,
  Get,
  Patch,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Profile, WorkExperience, Education, Skill, StarStory } from '@prisma/client';
import { CareerProfileService, FullProfile } from './career-profile.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { CreateExperienceDto } from './dto/create-experience.dto';
import { CreateEducationDto } from './dto/create-education.dto';
import { CreateSkillDto } from './dto/create-skill.dto';
import { CreateStarStoryDto } from './dto/create-star-story.dto';

@Controller('career-profile')
@UseGuards(JwtAuthGuard)
export class CareerProfileController {
  constructor(private readonly careerProfileService: CareerProfileService) {}

  @Get()
  async getProfile(@CurrentUser('id') userId: string): Promise<FullProfile> {
    return this.careerProfileService.getProfile(userId);
  }

  @Patch()
  async updateProfile(
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateProfileDto,
  ): Promise<Profile> {
    return this.careerProfileService.updateProfile(userId, dto);
  }

  @Post('experiences')
  @HttpCode(HttpStatus.CREATED)
  async addExperience(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateExperienceDto,
  ): Promise<WorkExperience> {
    return this.careerProfileService.addExperience(userId, dto);
  }

  @Delete('experiences/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeExperience(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ): Promise<void> {
    await this.careerProfileService.removeExperience(userId, id);
  }

  @Post('educations')
  @HttpCode(HttpStatus.CREATED)
  async addEducation(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateEducationDto,
  ): Promise<Education> {
    return this.careerProfileService.addEducation(userId, dto);
  }

  @Delete('educations/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeEducation(@CurrentUser('id') userId: string, @Param('id') id: string): Promise<void> {
    await this.careerProfileService.removeEducation(userId, id);
  }

  @Post('skills')
  @HttpCode(HttpStatus.CREATED)
  async addSkill(@CurrentUser('id') userId: string, @Body() dto: CreateSkillDto): Promise<Skill> {
    return this.careerProfileService.addSkill(userId, dto);
  }

  @Delete('skills/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeSkill(@CurrentUser('id') userId: string, @Param('id') id: string): Promise<void> {
    await this.careerProfileService.removeSkill(userId, id);
  }

  @Post('star-stories')
  @HttpCode(HttpStatus.CREATED)
  async addStarStory(
    @CurrentUser('id') userId: string,
    @Body() dto: CreateStarStoryDto,
  ): Promise<StarStory> {
    return this.careerProfileService.createStarStory(userId, dto);
  }

  @Get('star-stories')
  async getStarStories(@CurrentUser('id') userId: string): Promise<readonly StarStory[]> {
    return this.careerProfileService.getStarStories(userId);
  }

  @Delete('star-stories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeStarStory(@CurrentUser('id') userId: string, @Param('id') id: string): Promise<void> {
    await this.careerProfileService.deleteStarStory(userId, id);
  }
}
