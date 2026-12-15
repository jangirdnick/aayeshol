import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  ArrayNotEmpty,
  ArrayMaxSize,
  IsNotEmpty,
  Matches,
  MaxLength,
  ValidateNested,
  IsUrl,
} from 'class-validator';
import type {
  AITargetPlatform,
  AILanguage,
  ToneDnaInput,
  AiGenerationPayload,
} from '@aayeshol/types';
import { DRIVE_FILE_ID_REGEX } from '../../drive/drive.constants.js';

export const AI_TARGET_PLATFORMS: readonly AITargetPlatform[] = [
  'twitter',
  'linkedin',
  'instagram',
  'youtube',
] as const;

export const AI_LANGUAGES: readonly AILanguage[] = ['english', 'hindi', 'hinglish'] as const;

export type { AITargetPlatform, AILanguage, ToneDnaInput, AiGenerationPayload };

/**
 * Validated nested DTO for Tone DNA inspiration inputs.
 */
export class ToneDnaInputDto implements ToneDnaInput {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  reference_urls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  screenshot_urls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(DRIVE_FILE_ID_REGEX, { each: true, message: 'Invalid Google Drive file ID.' })
  drive_file_ids?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  sample_text?: string;
}

/**
 * Validated DTO for generating platform-tailored social media content in AI Studio.
 */
export class AiGenerationPayloadDto implements AiGenerationPayload {
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  base_content?: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsIn(AI_TARGET_PLATFORMS, { each: true })
  platforms!: AITargetPlatform[];

  @IsOptional()
  @ValidateNested()
  @Type(() => ToneDnaInputDto)
  tone_dna?: ToneDnaInputDto;

  @IsIn(AI_LANGUAGES)
  language!: AILanguage;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  custom_instructions!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { each: true })
  media_urls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(DRIVE_FILE_ID_REGEX, { each: true, message: 'Invalid Google Drive file ID.' })
  drive_file_ids?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;
}

// Backward-compatible aliases and exports
export { AiGenerationPayloadDto as GenerateContentDto };
export type AIPlatform = AITargetPlatform;
