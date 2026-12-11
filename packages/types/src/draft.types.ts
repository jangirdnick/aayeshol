import type { AITargetPlatform } from './ai-content.types.js';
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
 * Payload to create a new saved draft.
 */
export interface CreateDraftPayload {
  title?: string;
  platforms: AITargetPlatform[];
  posts: DraftPostsByPlatform;
}

/**
 * Payload to update an existing saved draft.
 */
export interface UpdateDraftPayload {
  title?: string;
  platforms?: AITargetPlatform[];
  posts?: DraftPostsByPlatform;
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
}
