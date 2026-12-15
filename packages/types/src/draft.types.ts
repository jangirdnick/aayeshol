import type {
  AITargetPlatform,
  AILanguage,
  ToneDnaInput,
  PlatformScheduleRecommendation,
} from './ai-content.types.js';
import type { DriveMediaItem } from './drive.types.js';

/**
 * Individual post/thread item stored inside a saved draft.
 * Excludes AI conversation state (only post content, media, and schedule).
 */
export interface DraftPostItem {
  id: string;
  content: string;
  mediaUrl?: string;
  driveFiles?: DriveMediaItem[];
  scheduledAt?: string;
}

/**
 * Map of per-platform post drafts keyed by AITargetPlatform.
 */
export type DraftPostsByPlatform = Partial<Record<AITargetPlatform, DraftPostItem[]>>;

/**
 * Full AI Studio context snapshot for draft persistence.
 * Includes all generation inputs, Tone DNA, schedules, and UI state.
 */
export interface AiStudioContext {
  /** Custom instructions / prompt used for generation */
  custom_instructions: string;
  /** Tone DNA settings */
  tone_dna: ToneDnaInput;
  /** Output language */
  language: AILanguage;
  /** Generated master title from Priority 1 */
  master_title: string | null;
  /** Platform schedules from Priority 3 */
  platform_schedules: Partial<Record<string, PlatformScheduleRecommendation>>;
  /** Selected platforms in the workspace */
  selected_platforms: AITargetPlatform[];
  /** Attached media analyses from ingestion */
  media_analyses?: string[];
  /** Drive files attached for Tone DNA */
  tone_dna_drive_files?: DriveMediaItem[];
}

/**
 * Payload to create a new saved draft.
 */
export interface CreateDraftPayload {
  title?: string;
  platforms: AITargetPlatform[];
  posts: DraftPostsByPlatform;
  /** Full AI Studio state snapshot for full restoration */
  ai_studio_context?: AiStudioContext;
}

/**
 * Payload to update an existing saved draft.
 */
export interface UpdateDraftPayload {
  title?: string;
  platforms?: AITargetPlatform[];
  posts?: DraftPostsByPlatform;
  /** Full AI Studio state snapshot for full restoration */
  ai_studio_context?: AiStudioContext;
}

/**
 * Saved draft entity returned by the Drafts API.
 */
export interface PostDraftDto {
  id: string;
  title: string | null;
  platforms: AITargetPlatform[];
  posts: DraftPostsByPlatform;
  createdAt: string;
  updatedAt: string;
  /** Full AI Studio state for complete restoration */
  ai_studio_context?: AiStudioContext;
}

export type { AITargetPlatform, AILanguage, ToneDnaInput };
