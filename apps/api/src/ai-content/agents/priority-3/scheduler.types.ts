/**
 * @file scheduler.types.ts
 * Shared type contracts for the Priority 3 deterministic 24/7 scheduling engine.
 */

import type {
  AITargetPlatform,
  SchedulerPostType,
  PlatformScheduleRecommendation,
} from '@aayeshol/types';

export type { SchedulerPostType, PlatformScheduleRecommendation };

/**
 * Canonical platform identifiers recognized by the scheduler.
 */
export type SchedulablePlatform = AITargetPlatform;

/**
 * Metadata extracted from Priority 2 generated posts for Priority 3 scheduling.
 */
export interface Priority2SchedulerInput {
  platform: SchedulablePlatform;
  /** Total tweets in thread (1 to 5 for Twitter; 1 for other platforms) */
  thread_post_count: number;
  /** Categorized post type to determine peak engagement window */
  post_type: SchedulerPostType;
  /** Character count of the post */
  character_count: number;
}

/**
 * Peak posting window in local user timezone hours (supports fractional hours like 7.5 = 07:30).
 */
export interface PeakWindowSlot {
  /** Local hour at which the peak engagement window opens (inclusive, e.g. 7.5 = 07:30) */
  readonly openHour: number;
  /** Local hour at which the peak engagement window closes (exclusive, e.g. 9.5 = 09:30) */
  readonly closeHour: number;
  /** Human-readable explanation of why this window was chosen */
  readonly rationale: string;
}

/**
 * Weekday vs Weekend peak windows for a given platform + post type.
 */
export interface PostTypeScheduleConfig {
  readonly weekday: ReadonlyArray<PeakWindowSlot>;
  readonly weekend: ReadonlyArray<PeakWindowSlot>;
}

/**
 * Optional configuration passed to SchedulerAgent.calculateSchedule().
 */
export interface SchedulerOptions {
  /** Reference timestamp (defaults to current time `new Date()`) */
  baseDate?: Date;
  /** IANA timezone string (e.g. 'Asia/Kolkata', 'UTC'). Defaults to 'Asia/Kolkata'. */
  timezone?: string;
}
