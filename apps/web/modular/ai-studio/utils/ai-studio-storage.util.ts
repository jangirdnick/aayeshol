import type { DriveMediaItem } from '@/modular/drive';
import type {
  AILanguage,
  AITargetPlatform,
  PlatformPostsMap,
  PlatformScheduleMap,
  ToneDnaInput,
} from '../types';

const STORAGE_KEY_PREFIX = 'aayeshol:ai-studio:draft:';
const STORAGE_VERSION = 1;

export interface PersistedAiStudioEditingContext {
  postId: string;
  draftGroupId: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
}

export interface PersistedAiStudioDraft {
  version: number;
  updatedAt: number;
  selectedPlatforms: AITargetPlatform[];
  platformPosts: PlatformPostsMap;
  platformSchedules: PlatformScheduleMap;
  generatedTitle: string | null;
  language: AILanguage;
  customInstructions: string;
  toneDna: ToneDnaInput;
  toneDnaDriveFiles: DriveMediaItem[];
  editingContext: PersistedAiStudioEditingContext | null;
}

/**
 * Module-level SPA session marker.
 * Starts `false` on every full browser page load/refresh, and stays `true`
 * across Next.js client-side route transitions.
 */
let isSpaSessionActive = false;

export function getAiStudioStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function clearAiStudioDraft(userId: string | undefined | null): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(getAiStudioStorageKey(userId));
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function saveAiStudioDraft(
  userId: string | undefined | null,
  draft: Omit<PersistedAiStudioDraft, 'version' | 'updatedAt'>,
): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const payload: PersistedAiStudioDraft = {
      ...draft,
      version: STORAGE_VERSION,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(getAiStudioStorageKey(userId), JSON.stringify(payload));
  } catch {
    // Ignore quota or storage errors
  }
}

/**
 * Loads persisted AI Studio draft state for `userId` during client-side navigation.
 * On a fresh page load / full browser refresh (`!isSpaSessionActive`), any stale
 * persisted draft is cleared and `null` is returned.
 */
export function loadOrResetAiStudioDraft(
  userId: string | undefined | null,
): PersistedAiStudioDraft | null {
  if (typeof window === 'undefined' || !userId) return null;

  if (!isSpaSessionActive) {
    isSpaSessionActive = true;
    clearAiStudioDraft(userId);
    return null;
  }

  try {
    const raw = window.localStorage.getItem(getAiStudioStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAiStudioDraft>;
    if (parsed.version !== STORAGE_VERSION || !parsed.platformPosts) {
      clearAiStudioDraft(userId);
      return null;
    }
    return parsed as PersistedAiStudioDraft;
  } catch {
    clearAiStudioDraft(userId);
    return null;
  }
}
