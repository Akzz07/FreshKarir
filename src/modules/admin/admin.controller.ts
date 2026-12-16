import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { UserRole } from '@prisma/client';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  AdjustCreditDto,
  AdminUsersQueryDto,
  AuditLogQueryDto,
  TelemetryQueryDto,
  UpdateUserPlanDto,
  UpdateUserStatusDto,
} from './dto/admin.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  @HttpCode(HttpStatus.OK)
  async getOverview() {
    return this.adminService.getPlatformOverview();
  }

  @Get('telemetry')
  @HttpCode(HttpStatus.OK)
  async getAiTelemetry(@Query() query: TelemetryQueryDto) {
    return this.adminService.getAiTelemetry(query);
  }

  @Get('ledger-reconciliation')
  @HttpCode(HttpStatus.OK)
  async reconcileLedgers() {
    return this.adminService.reconcileLedgers({ force: true });
  }

  @Get('billing-summary')
  @HttpCode(HttpStatus.OK)
  async getBillingSummary() {
    return this.adminService.getBillingSummary();
  }

  @Get('audit-logs')
  @HttpCode(HttpStatus.OK)
  async getAuditLogs(@Query() query: AuditLogQueryDto) {
    return this.adminService.getAuditLogs(query);
  }

  @Get('users')
  @HttpCode(HttpStatus.OK)
  async getUsers(@Query() query: AdminUsersQueryDto) {
    return this.adminService.getUsers(query);
  }

  @Post('users/:id/adjust-credits')
  @HttpCode(HttpStatus.OK)
  async adjustCredits(
    @CurrentUser('id') adminUserId: string,
    @CurrentUser('role') adminRole: UserRole,
    @Param('id') targetUserId: string,
    @Body() dto: AdjustCreditDto,
    @Req() req: Request,
  ) {
    return this.adminService.adjustCredits(
      adminUserId,
      targetUserId,
      dto,
      req.ip,
      req.headers['user-agent'],
      adminRole,
    );
  }

  @Post('users/:id/status')
  @HttpCode(HttpStatus.OK)
  async updateStatus(
    @CurrentUser('id') adminUserId: string,
    @CurrentUser('role') adminRole: UserRole,
    @Param('id') targetUserId: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: Request,
  ) {
    return this.adminService.updateUserStatus(
      adminUserId,
      targetUserId,
      dto,
      req.ip,
      req.headers['user-agent'],
      adminRole,
    );
  }

  @Post('users/:id/subscription')
  @HttpCode(HttpStatus.OK)
  async updateUserSubscription(
    @CurrentUser('id') adminUserId: string,
    @CurrentUser('role') adminRole: UserRole,
    @Param('id') targetUserId: string,
    @Body() dto: UpdateUserPlanDto,
    @Req() req: Request,
  ) {
    return this.adminService.updateUserSubscription(
      adminUserId,
      targetUserId,
      dto,
      req.ip,
      req.headers['user-agent'],
      adminRole,
    );
  }
}
