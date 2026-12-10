import type {
  ApiResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
  AITargetPlatform,
  AILanguage,
  ToneDnaInput,
  AiGenerationPayload,
  SchedulerPostType,
  PlatformScheduleRecommendation,
  GeneratedPlatformPost,
  AiGenerationResponse,
  DriveMediaItem,
} from '@aayeshol/types';

export const AI_TARGET_PLATFORMS = [
  'twitter',
  'linkedin',
  'instagram',
  'youtube',
] as const satisfies readonly AITargetPlatform[];
export const AI_LANGUAGES = [
  'english',
  'hindi',
  'hinglish',
] as const satisfies readonly AILanguage[];

/**
 * Individual post draft item created inside a platform's Multi-Post Popup.
 */
export interface PlatformPostItem {
  id: string;
  content: string;
  mediaUrl?: string;
  driveFiles?: DriveMediaItem[];
  scheduledAt?: string;
}

/**
 * Map of per-platform post drafts keyed by AITargetPlatform.
 */
export type PlatformPostsMap = Record<AITargetPlatform, PlatformPostItem[]>;

/**
 * Per-item validation errors inside the Multi-Post Popup.
 */
export interface PlatformPostItemError {
  content?: string;
  mediaUrl?: string;
  scheduledAt?: string;
}

/**
 * Map of Priority 3 AI schedule recommendations keyed by target platform.
 */
export type PlatformScheduleMap = Partial<Record<AITargetPlatform, PlatformScheduleRecommendation>>;

export type {
  ApiResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
  AITargetPlatform,
  AILanguage,
  ToneDnaInput,
  AiGenerationPayload,
  SchedulerPostType,
  PlatformScheduleRecommendation,
  GeneratedPlatformPost,
  AiGenerationResponse,
  DriveMediaItem,
};
