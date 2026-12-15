import type {
  AITargetPlatform,
  AILanguage,
  AiGenerationPayload,
  ToneDnaInput,
  GeneratedPlatformPost,
  AiGenerationResponse,
  PlatformGenerationResult,
  PlatformScheduleRecommendation,
  SchedulerPostType,
} from '@aayeshol/types';
import { AI_TARGET_PLATFORMS, AI_LANGUAGES } from '../dto/generate-content.dto.js';

import type { AuxOutput } from '../agents/priority-1/aux.types.js';

/**
 * Normalized prompt generation context extracted from user DTO per platform,
 * enriched with Priority 1 output (master_title, tone_dna, core_angles).
 */
export interface PromptContext {
  base_content: string;
  platform: AITargetPlatform;
  master_title?: string;
  tone_dna?: AuxOutput['tone_dna'] | string | ToneDnaInput;
  core_angles?: string[];
  language?: AILanguage;
  custom_instructions?: string;
  /**
   * Visual descriptions of attached media assets.
   * These are pre-processed strings from MediaVisionService — NOT raw image URLs.
   * Generated during the media ingestion step and held in CLS RAM.
   * Prompt builders inject this content (see buildAttachedMediaSection).
   */
  media_analyses?: string[];
  /**
   * @deprecated Legacy alias kept for the (currently disabled) X agent.
   * New platform agents must use `media_analyses`.
   */
  media_urls?: string[];
}

export { AI_TARGET_PLATFORMS, AI_LANGUAGES };
export type {
  AITargetPlatform,
  AILanguage,
  AiGenerationPayload,
  ToneDnaInput,
  GeneratedPlatformPost,
  AiGenerationResponse,
  PlatformGenerationResult,
  PlatformScheduleRecommendation,
  SchedulerPostType,
};
export {
  AuxOutputSchema,
  type AuxAgentInput,
  type AuxOutput,
} from '../agents/priority-1/aux.types.js';
