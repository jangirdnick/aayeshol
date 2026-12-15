import type { AITargetPlatform } from '@aayeshol/types';

/**
 * One-shot handoff from Dashboard Platform Report → AI Studio.
 *
 * A top-performing live post can be used as the starting point for a new AI
 * post: remixed for the same platform, repurposed for another platform, or
 * appended to Tone DNA as a voice sample. (Source URLs are intentionally not
 * handed off — URL-based media is Coming Soon; Drive is the active path.)
 * The full post content travels via
 * sessionStorage (URLs would be far too long) and is consumed exactly once
 * by `AiStudioView` on mount.
 */
export type AnalyticsHandoffIntent = 'remix' | 'repurpose' | 'tone-sample';

export interface AnalyticsHandoff {
  intent: AnalyticsHandoffIntent;
  /** Platform the source post was published on. */
  sourcePlatform: AITargetPlatform;
  /** Platform the new post targets (remix = source, repurpose = chosen). */
  targetPlatform: AITargetPlatform;
  /** Full caption/description fetched live from the source platform. */
  content: string;
  title: string | null;
  metrics: {
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saves: number | null;
    views: number | null;
    score: number;
  };
  savedAt: number;
}

export const ANALYTICS_HANDOFF_KEY = 'aayeshol:analytics-handoff';
const HANDOFF_TTL_MS = 30 * 60_000;

export function saveAnalyticsHandoff(handoff: Omit<AnalyticsHandoff, 'savedAt'>): void {
  try {
    sessionStorage.setItem(
      ANALYTICS_HANDOFF_KEY,
      JSON.stringify({ ...handoff, savedAt: Date.now() } satisfies AnalyticsHandoff),
    );
  } catch {
    // sessionStorage unavailable (SSR/private mode) — navigation still works,
    // AI Studio simply opens without the prefilled source post.
  }
}

/** Reads and clears the handoff. Returns null when absent or expired. */
export function consumeAnalyticsHandoff(): AnalyticsHandoff | null {
  try {
    const raw = sessionStorage.getItem(ANALYTICS_HANDOFF_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(ANALYTICS_HANDOFF_KEY);
    const parsed = JSON.parse(raw) as AnalyticsHandoff;
    if (!parsed || typeof parsed.content !== 'string' || !parsed.content.trim()) return null;
    if (Date.now() - (parsed.savedAt ?? 0) > HANDOFF_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}
