import type {
  AITargetPlatform,
  DraftPostsByPlatform,
  AiStudioContext,
  DriveMediaItem,
  PlatformScheduleRecommendation,
} from '@aayeshol/types';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import { VALID_AI_PLATFORMS } from '../drafts.constants.js';

export class DriveMediaItemDto implements DriveMediaItem {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  mimeType!: string;

  @IsString()
  @IsIn(['image', 'video', 'document'])
  category!: 'image' | 'video' | 'document';

  @IsOptional()
  @IsNumber()
  size: number | null;

  @IsOptional()
  @IsString()
  modifiedTime: string | null;

  @IsBoolean()
  hasThumbnail!: boolean;

  @IsOptional()
  @IsNumber()
  width: number | null;

  @IsOptional()
  @IsNumber()
  height: number | null;

  @IsOptional()
  @IsNumber()
  durationMillis: number | null;
}

export class AiStudioContextDto implements AiStudioContext {
  @IsString()
  @IsNotEmpty()
  custom_instructions!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => Object)
  tone_dna!: Record<string, unknown>;

  @IsString()
  @IsIn(['english', 'hindi', 'hinglish'])
  language!: 'english' | 'hindi' | 'hinglish';

  @ValidateIf((o) => o.master_title !== null && o.master_title !== undefined)
  @IsString()
  master_title: string | null;

  @IsObject()
  platform_schedules: Partial<Record<string, PlatformScheduleRecommendation>>;

  @IsArray()
  @IsIn(['twitter', 'linkedin', 'instagram', 'youtube'], { each: true })
  selected_platforms!: AITargetPlatform[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  media_analyses?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DriveMediaItemDto)
  tone_dna_drive_files?: DriveMediaItemDto[];
}

export class CreateDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsIn(VALID_AI_PLATFORMS, { each: true })
  platforms!: AITargetPlatform[];

  @IsObject()
  posts!: DraftPostsByPlatform;

  @IsOptional()
  @ValidateNested()
  @Type(() => AiStudioContextDto)
  ai_studio_context?: AiStudioContextDto;
}

export class UpdateDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @IsIn(VALID_AI_PLATFORMS, { each: true })
  platforms?: AITargetPlatform[];

  @IsOptional()
  @IsObject()
  posts?: DraftPostsByPlatform;

  @IsOptional()
  @ValidateNested()
  @Type(() => AiStudioContextDto)
  ai_studio_context?: AiStudioContextDto;
}

export class DraftIdParamDto {
  @IsString()
  @IsNotEmpty()
  id!: string;
}
