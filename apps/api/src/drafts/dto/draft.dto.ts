import type { AITargetPlatform, DraftPostsByPlatform } from '@aayeshol/types';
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
} from 'class-validator';
import { VALID_AI_PLATFORMS } from '../drafts.constants.js';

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
}

export class DraftIdParamDto {
  @IsString()
  @IsNotEmpty()
  id!: string;
}
