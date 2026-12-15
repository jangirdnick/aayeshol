/**
 * @file ai-content.types.ts
 * Shared AI Content Generation & Scheduling contracts for both Backend (apps/api) and Frontend (apps/web).
 */

/**
 * Supported social media target platforms for AI content generation.
 */
export const AI_TARGET_PLATFORMS = ['twitter', 'linkedin', 'instagram', 'youtube'] as const;
export type AITargetPlatform = (typeof AI_TARGET_PLATFORMS)[number];

/**
 * Supported output languages for AI content generation.
 */
export const AI_LANGUAGES = ['english', 'hindi', 'hinglish'] as const;
export type AILanguage = (typeof AI_LANGUAGES)[number];

/**
 * Dynamic Tone DNA definition:
 * Accepts inspiration sources such as post URLs, screenshots/image URLs,
 * or direct style writing samples to analyze tone and voice.
 */
export interface ToneDnaInput {
  /** Reference URLs (e.g., social post links, website links) */
  reference_urls?: string[];
  /** Screenshot or image URLs for visual style & tone extraction */
  screenshot_urls?: string[];
  /** Selected Google Drive file IDs for Tone DNA visual/document analysis */
  drive_file_ids?: string[];
  /** Optional text sample or custom style description */
  sample_text?: string;
}

/**
 * Main request payload sent from the frontend to POST /api/ai-content/generate.
 */
export interface AiGenerationPayload {
  /** Optional core message, raw text, or draft content from platform cards */
  base_content?: string;
  /** Target social media platforms selected by the user */
  platforms: AITargetPlatform[];
  /** Optional Tone DNA inspiration sources */
  tone_dna?: ToneDnaInput;
  /** Output language ('english', 'hindi', 'hinglish') */
  language: AILanguage;
  /** Specific rules, constraints, or stylistic preferences the AI must follow */
  custom_instructions: string;
  /** Array of Google Drive or asset URLs pointing to attached media */
  media_urls?: string[];
  /** Array of authorized Google Drive file IDs attached for AI vision/context ingestion */
  drive_file_ids?: string[];
  /** Optional IANA timezone identifier (e.g., 'Asia/Kolkata', 'America/New_York') */
  timezone?: string;
}

/**
 * Categorized post formats used by Priority 3 SchedulerAgent to determine peak windows.
 */
export type SchedulerPostType =
  'thread' | 'short_take' | 'b2b_deep_dive' | 'visual_caption' | 'video_script';

/**
 * Scheduling recommendation for a single platform post produced by Priority 3 SchedulerAgent.
 */
export interface PlatformScheduleRecommendation {
  /** Target publishing platform */
  platform: AITargetPlatform | string;
  /** Recommended publish time in ISO 8601 format (UTC) */
  recommended_time: string;
  /** Local time formatted for display in AI Studio (e.g., "10:30 AM (Today)") */
  display_time_local: string;
  /** Categorized post type used for scheduling */
  post_type: SchedulerPostType;
  /** Human-readable rationale for the scheduling decision */
  reason: string;
  /** Gap between consecutive tweets in a thread (minutes) */
  thread_gap_minutes?: number;
  /** Total duration in minutes for the thread publishing sequence */
  thread_total_duration_minutes?: number;
  /** Whether the recommended_time was snapped to an upcoming peak window */
  snapped_to_peak: boolean;
  /** IANA timezone used for calculation */
  timezone: string;
}

/**
 * Individual generated post item per platform.
 * - For Twitter: content is string[] (array of tweets for thread, each <= 280 chars)
 * - For other platforms (LinkedIn, Instagram, YouTube): content is string
 */
export interface GeneratedPlatformPost {
  /** Platform for this post ('twitter' | 'linkedin' | 'instagram' | 'youtube') */
  platform: AITargetPlatform;
  /** Post content: string[] for Twitter threads, string for others */
  content: string | string[];
  /** Total character count */
  character_count?: number;
}

/**
 * Per-platform outcome of a generation run (Priority 2).
 * Lets the client show partial success honestly instead of silently
 * missing platforms: a failed platform carries `status: 'failed'`
 * plus a user-safe `error`, successful ones carry their `post`.
 */
export interface PlatformGenerationResult {
  platform: AITargetPlatform;
  status: 'success' | 'failed';
  post?: GeneratedPlatformPost;
  error?: string;
  /** Model that actually produced this platform's output (when known). */
  model?: string;
  /** Wall-clock generation time for this platform in ms (when known). */
  durationMs?: number;
}

/**
 * Standardized AI generation response returned inside ApiSuccessResponse.data.
 */
export interface AiGenerationResponse {
  /** Single unified topic/title for this generation (from Priority 1) */
  title: string;
  /** Array of generated posts for each selected platform (from Priority 2) */
  data: GeneratedPlatformPost[];
  /** Platforms selected for this generation */
  platforms: AITargetPlatform[];
  /**
   * Per-platform outcomes (success post or failure reason) in requested order.
   * `data` remains the success-only list for backward compatibility.
   */
  results?: PlatformGenerationResult[];
  /** Smart 24/7 scheduling recommendations (from Priority 3) */
  schedule?: PlatformScheduleRecommendation[];
  /** Primary model identifier used for generation */
  model?: string;
  /** Token usage statistics */
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
}
