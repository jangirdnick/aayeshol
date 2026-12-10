import { Controller, Get, HttpCode, HttpStatus, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../auth/types/auth.types.js';
import { successResponse } from '../common/response/api-response.js';
import { DriveService } from './drive.service.js';
import { DriveFileParamDto, ListDriveFilesQueryDto } from './dto/drive.dto.js';

/**
 * DriveController
 *
 * Exposes authenticated endpoints under `/api/drive` for browsing and previewing
 * authorized Google Drive media assets. Protected globally by `JwtAuthGuard`.
 */
@Controller('drive')
export class DriveController {
  constructor(private readonly driveService: DriveService) {}

  /**
   * `GET /api/drive/files`
   * Lists paginated, supported media files from the authenticated user's Google Drive.
   */
  @Get('files')
  @HttpCode(HttpStatus.OK)
  async listFiles(@CurrentUser() user: AuthenticatedUser, @Query() query: ListDriveFilesQueryDto) {
    const result = await this.driveService.listMediaFiles(user.userId, query);
    return successResponse('Google Drive media files retrieved successfully', result);
  }

  /**
   * `GET /api/drive/files/:fileId/preview`
   * Authenticated proxy streaming an image/thumbnail preview without leaking Google OAuth tokens.
   */
  @Get('files/:fileId/preview')
  async getFilePreview(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: DriveFileParamDto,
    @Res() res: Response,
  ): Promise<void> {
    await this.driveService.streamFilePreview(user.userId, params.fileId, res);
  }
}
