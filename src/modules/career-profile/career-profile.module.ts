import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma.module';
import { CareerProfileService } from './career-profile.service';
import { CareerProfileController } from './career-profile.controller';

@Module({
  imports: [PrismaModule],
  controllers: [CareerProfileController],
  providers: [CareerProfileService],
  exports: [CareerProfileService],
})
export class CareerProfileModule {}
