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
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import { successResponse } from '../common/response/api-response.js';
import { PostStatus } from '../generated/prisma/enums.js';
import {
  CalendarDayQueryDto,
  CalendarOverviewQueryDto,
  DashboardSummaryQueryDto,
  UpdatePostDto,
} from './dto/calendar.dto.js';
import { PostIdParamDto, PublishPostsDto } from './dto/publish.dto.js';
import { PostsService } from './posts.service.js';
import { AnalyticsSyncService } from './analytics-sync.service.js';
import { InstagramPublisherService } from './publishers/instagram.publisher.js';

@Controller('posts')
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly instagramPublisher: InstagramPublisherService,
    private readonly analyticsSyncService: AnalyticsSyncService,
  ) {}

  @Post('publish')
  @HttpCode(HttpStatus.OK)
  async publishPosts(@CurrentUser() user: AuthenticatedUser, @Body() dto: PublishPostsDto) {
    const result = await this.postsService.publishOrSchedule(user.userId, dto);
    const msg =
      result.liveCount === 0 && result.scheduledCount === 0 && result.failedCount > 0
        ? `Failed to publish ${result.failedCount} post(s)`
        : result.scheduledCount > 0 && result.liveCount === 0
          ? `Scheduled ${result.scheduledCount} post(s) successfully`
          : result.liveCount > 0 && result.scheduledCount === 0
            ? `Published ${result.liveCount} post(s) live successfully`
            : `Processed ${result.liveCount} live and ${result.scheduledCount} scheduled post(s)`;
    return successResponse(msg, result);
  }

  @Get('dashboard-summary')
  @HttpCode(HttpStatus.OK)
  async getDashboardSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: DashboardSummaryQueryDto,
  ) {
    const summary = await this.postsService.getDashboardSummary(user.userId, query);
    return successResponse('Dashboard summary retrieved successfully', summary);
  }

  @Get('calendar')
  @HttpCode(HttpStatus.OK)
  async getCalendarOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CalendarOverviewQueryDto,
  ) {
    const overview = await this.postsService.getCalendarOverview(user.userId, query);
    return successResponse('Calendar overview retrieved successfully', overview);
  }

  @Get('calendar/day')
  @HttpCode(HttpStatus.OK)
  async getCalendarDayPosts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CalendarDayQueryDto,
  ) {
    const page = await this.postsService.getCalendarDayPosts(user.userId, query);
    return successResponse('Calendar day posts retrieved successfully', page);
  }

  @Public()
  @Get('media-proxy/:token')
  async streamSignedMedia(@Param('token') token: string, @Res() res: Response) {
    await this.instagramPublisher.streamSignedDriveMedia(token, res);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async getPosts(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: PostStatus) {
    const posts = await this.postsService.getPosts(user.userId, status);
    return successResponse('Posts retrieved successfully', posts);
  }

  @Post('analytics/sync')
  @HttpCode(HttpStatus.OK)
  async syncAnalytics(@CurrentUser() user: AuthenticatedUser) {
    const result = await this.analyticsSyncService.syncUserAnalytics(user.userId);
    return successResponse('Analytics sync completed', result);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getPostDetail(@CurrentUser() user: AuthenticatedUser, @Param() params: PostIdParamDto) {
    const detail = await this.postsService.getPostThreadDetail(user.userId, params.id);
    return successResponse('Post details retrieved successfully', detail);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async updatePost(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: PostIdParamDto,
    @Body() dto: UpdatePostDto,
  ) {
    const updated = await this.postsService.updatePost(user.userId, params.id, dto);
    return successResponse('Post updated successfully', updated);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async cancelScheduledPost(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: PostIdParamDto,
  ) {
    const result = await this.postsService.cancelScheduledPost(user.userId, params.id);
    return successResponse('Post deleted successfully', result);
  }
}
