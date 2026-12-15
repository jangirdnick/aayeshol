import { Controller, Get, HttpCode, HttpStatus, Query } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import { successResponse } from '../common/response/api-response.js';
import { DashboardService } from './dashboard.service.js';
import { PlatformReportQueryDto } from './dto/platform-report.dto.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('platform-report')
  @HttpCode(HttpStatus.OK)
  async getPlatformReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PlatformReportQueryDto,
  ) {
    const report = await this.dashboardService.getPlatformReport(user.userId, query);
    return successResponse('Dashboard platform report retrieved successfully', report);
  }
}
