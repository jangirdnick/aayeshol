import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import type { DriveMediaCategory, DriveMediaListQuery } from '@aayeshol/types';
import { DRIVE_FILE_ID_REGEX } from '../drive.constants.js';

const DRIVE_FILTER_CATEGORIES = ['all', 'image', 'video', 'document'] as const;

/**
 * Validated query DTO for `GET /api/drive/files`.
 */
export class ListDriveFilesQueryDto implements DriveMediaListQuery {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  pageToken?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number = 24;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(DRIVE_FILTER_CATEGORIES)
  category?: DriveMediaCategory | 'all' = 'all';
}

/**
 * Validated route parameter DTO for Drive file operations (`/api/drive/files/:fileId/*`).
 */
export class DriveFileParamDto {
  @IsString()
  @Matches(DRIVE_FILE_ID_REGEX, {
    message: 'Invalid Google Drive fileId format.',
  })
  fileId!: string;
}
