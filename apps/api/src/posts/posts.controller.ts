import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { PostIdParamDto, PublishPostsDto } from './dto/publish.dto.js';
import { PostsService } from './posts.service.js';
import { InstagramPublisherService } from './publishers/instagram.publisher.js';

@Controller('posts')
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly instagramPublisher: InstagramPublisherService,
  ) {}

  @Post('publish')
  @HttpCode(HttpStatus.OK)
  async publishPosts(@CurrentUser() user: AuthenticatedUser, @Body() dto: PublishPostsDto) {
    const result = await this.postsService.publishOrSchedule(user.userId, dto);
    const msg =
      result.scheduledCount > 0 && result.liveCount === 0
        ? `Scheduled ${result.scheduledCount} post(s) successfully`
        : result.liveCount > 0 && result.scheduledCount === 0
          ? `Published ${result.liveCount} post(s) live successfully`
          : `Processed ${result.liveCount} live and ${result.scheduledCount} scheduled post(s)`;
    return successResponse(msg, result);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async getPosts(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: PostStatus) {
    const posts = await this.postsService.getPosts(user.userId, status);
    return successResponse('Posts retrieved successfully', posts);
  }

  @Public()
  @Get('media-proxy/:token')
  async streamSignedMedia(@Param('token') token: string, @Res() res: Response) {
    await this.instagramPublisher.streamSignedDriveMedia(token, res);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async cancelScheduledPost(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: PostIdParamDto,
  ) {
    const result = await this.postsService.cancelScheduledPost(user.userId, params.id);
    return successResponse('Scheduled post cancelled successfully', result);
  }
}
