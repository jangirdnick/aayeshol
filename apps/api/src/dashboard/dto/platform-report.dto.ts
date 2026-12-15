import type { AITargetPlatform, PlatformReportRange } from '@aayeshol/types';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { VALID_AI_PLATFORMS } from '../../drafts/drafts.constants.js';

const DATE_YYYY_MM_DD_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export class PlatformReportQueryDto {
  @IsOptional()
  @IsIn(['7d', '30d', '90d', '365d', 'custom'])
  range?: PlatformReportRange;

  @IsOptional()
  @IsString()
  @Matches(DATE_YYYY_MM_DD_REGEX, { message: 'startDate must be in YYYY-MM-DD format.' })
  startDate?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_YYYY_MM_DD_REGEX, { message: 'endDate must be in YYYY-MM-DD format.' })
  endDate?: string;

  @IsOptional()
  @IsIn(VALID_AI_PLATFORMS)
  platform?: AITargetPlatform;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  refresh?: boolean;
}
