import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AI_LANGUAGES, AI_TARGET_PLATFORMS, ToneDnaInputDto } from './generate-content.dto.js';
import type { AITargetPlatform, AILanguage } from '@aayeshol/types';

/**
 * Single-platform refine request: rewrite ONE platform's existing post with a
 * new instruction, without re-running Priority 1 (aux) or Priority 3 (scheduler).
 */
export class RefineContentDto {
  @IsIn(AI_TARGET_PLATFORMS)
  platform!: AITargetPlatform;

  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  content!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  instruction!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  master_title?: string;

  @IsOptional()
  @IsIn(AI_LANGUAGES)
  language?: AILanguage;

  @IsOptional()
  @IsObject()
  tone_dna?: Record<string, unknown>;

  @IsOptional()
  @ValidateNested()
  @Type(() => ToneDnaInputDto)
  tone_dna_input?: ToneDnaInputDto;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  core_angles?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;
}
