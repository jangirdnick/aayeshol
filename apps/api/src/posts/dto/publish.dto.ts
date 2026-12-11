import type {
  AITargetPlatform,
  PublishPostItemPayload,
  PublishPostsPayload,
} from '@aayeshol/types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { VALID_AI_PLATFORMS } from '../../drafts/drafts.constants.js';
import { DRIVE_FILE_ID_REGEX } from '../../drive/drive.constants.js';

export class PublishPostItemDto implements PublishPostItemPayload {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  content!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  mediaUrl?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(DRIVE_FILE_ID_REGEX, { each: true, message: 'Invalid Google Drive file ID.' })
  driveFileIds?: string[];

  @IsOptional()
  @IsString()
  scheduledAt?: string;
}

export class PublishPostsDto implements PublishPostsPayload {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsIn(VALID_AI_PLATFORMS, { each: true })
  platforms!: AITargetPlatform[];

  @IsObject()
  @Type(() => Object)
  posts!: Partial<Record<AITargetPlatform, PublishPostItemDto[]>>;
}

export class PostIdParamDto {
  @IsString()
  @IsNotEmpty()
  id!: string;
}
