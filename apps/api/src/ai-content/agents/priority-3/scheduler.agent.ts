import { Injectable, Logger } from '@nestjs/common';
import type { GeneratedPlatformPost } from '../../types/ai-content.types.js';
import type {
  // PeakWindowSlot,
  PlatformScheduleRecommendation,
  PostTypeScheduleConfig,
  Priority2SchedulerInput,
  SchedulablePlatform,
  SchedulerOptions,
  SchedulerPostType,
} from './scheduler.types.js';

export type { PlatformScheduleRecommendation };

const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const MINIMUM_SAFETY_BUFFER_MINUTES = 20;
const CROSS_PLATFORM_STAGGER_MINUTES = 25;

/**
 * 24/7 Weekday & Weekend peak engagement windows keyed by post type.
 * Hours are expressed in the user's local timezone (fractional hours supported, e.g. 7.5 = 07:30).
 */
const POST_TYPE_WINDOWS: Readonly<Record<SchedulerPostType, PostTypeScheduleConfig>> = {
  thread: {
    weekday: [
      {
        openHour: 8,
        closeHour: 10.5,
        rationale: 'Morning coffee & commute window for long-form thread dwell time.',
      },
      {
        openHour: 19,
        closeHour: 21.5,
        rationale: 'Evening unwind window for deep thread reading.',
      },
    ],
    weekend: [
      {
        openHour: 10,
        closeHour: 13,
        rationale: 'Weekend late-morning deep reading window.',
      },
      {
        openHour: 20,
        closeHour: 22.5,
        rationale: 'Weekend evening leisure thread window.',
      },
    ],
  },
  short_take: {
    weekday: [
      {
        openHour: 12,
        closeHour: 14,
        rationale: 'Mid-day lunch peak for quick-hit takes on mobile.',
      },
    ],
    weekend: [
      {
        openHour: 14,
        closeHour: 17,
        rationale: 'Weekend afternoon casual scroll peak.',
      },
    ],
  },
  b2b_deep_dive: {
    weekday: [
      {
        openHour: 7.5,
        closeHour: 9.5,
        rationale: 'B2B executive & engineering peak before daily standups.',
      },
      {
        openHour: 13,
        closeHour: 14.5,
        rationale: 'Post-lunch professional reading window.',
      },
    ],
    weekend: [
      {
        openHour: 9.5,
        closeHour: 11.5,
        rationale: 'Weekend morning weekly-planning & industry catch-up.',
      },
    ],
  },
  visual_caption: {
    weekday: [
      {
        openHour: 12.5,
        closeHour: 14.5,
        rationale: 'Lunch break visual browsing surge.',
      },
      {
        openHour: 18.5,
        closeHour: 21.5,
        rationale: 'Post-work evening visual browsing peak.',
      },
    ],
    weekend: [
      {
        openHour: 11,
        closeHour: 15,
        rationale: 'Weekend midday visual discovery peak.',
      },
      {
        openHour: 19,
        closeHour: 22,
        rationale: 'Weekend evening prime engagement window.',
      },
    ],
  },
  video_script: {
    weekday: [
      {
        openHour: 15.5,
        closeHour: 18.5,
        rationale: 'Uploaded ahead of evening prime time for algorithmic indexing.',
      },
    ],
    weekend: [
      {
        openHour: 11,
        closeHour: 16,
        rationale: 'Weekend afternoon long-form & Shorts viewing peak.',
      },
    ],
  },
};

/**
 * Priority 3: SchedulerAgent — Deterministic 24/7 Post-Type & Timezone-Aware Scheduling Engine
 *
 * Runs after Priority 2 platform agents finish generating all posts.
 * Evaluates current time + safety buffer in the user's timezone, matches weekday/weekend
 * peak windows by platform & post type, staggers multi-platform delivery, and computes
 * dynamic Twitter thread intervals.
 *
 * Design Guarantees:
 * - Zero LLM tokens consumed (pure deterministic TypeScript)
 * - Zero network I/O (all logic in-memory)
 * - 24/7 continuous rollover (automatically schedules tomorrow if today's windows closed)
 */
@Injectable()
export class SchedulerAgent {
  private readonly logger = new Logger(SchedulerAgent.name);

  /**
   * Calculates optimal 24/7 publishing times for each generated post.
   *
   * @param generatedPosts Array of posts produced by Priority 2 platform agents
   * @param options        Optional baseDate and IANA timezone
   * @returns              Scheduling recommendations, one per platform
   */
  calculateSchedule(
    generatedPosts: GeneratedPlatformPost[],
    options: SchedulerOptions = {},
  ): PlatformScheduleRecommendation[] {
    const baseDate = options.baseDate ?? new Date();
    const timezone = this.resolveValidTimezone(options.timezone);

    this.logger.log(
      `[Priority 3] Calculating 24/7 schedule for ${generatedPosts.length} platform(s) in ${timezone}`,
    );

    // Add 20-minute safety buffer so we never schedule in the past
    const earliestPossible = new Date(baseDate.getTime() + MINIMUM_SAFETY_BUFFER_MINUTES * 60_000);
    const recommendations: PlatformScheduleRecommendation[] = [];

    for (let index = 0; index < generatedPosts.length; index++) {
      const post = generatedPosts[index];
      const meta = this.extractPriority2Metadata(post);
      const { scheduledTime, snapped, rationale } = this.findNextPeakSlot(
        earliestPossible,
        meta.post_type,
        timezone,
      );

      // Apply cross-platform stagger (+25m per subsequent platform) to prevent simultaneous blasts
      const staggeredTime = new Date(
        scheduledTime.getTime() + index * CROSS_PLATFORM_STAGGER_MINUTES * 60_000,
      );

      const { threadGapMinutes, threadTotalDuration } = this.calculateThreadCadence(meta);

      const reason = threadGapMinutes
        ? `Thread of ${meta.thread_post_count} tweets scheduled with ${threadGapMinutes}-minute cadence (${threadTotalDuration}m total). ${rationale}`
        : rationale;

      recommendations.push({
        platform: meta.platform,
        recommended_time: staggeredTime.toISOString(),
        display_time_local: this.formatLocalDisplay(staggeredTime, baseDate, timezone),
        post_type: meta.post_type,
        reason,
        thread_gap_minutes: threadGapMinutes,
        thread_total_duration_minutes: threadTotalDuration,
        snapped_to_peak: snapped,
        timezone,
      });

      this.logger.debug(
        `[Priority 3] ${meta.platform} (${meta.post_type}): ${staggeredTime.toISOString()} [snapped=${String(snapped)}]`,
      );
    }

    return recommendations;
  }

  /**
   * Extracts platform, thread_post_count, and post_type from a Priority 2 post.
   */
  private extractPriority2Metadata(post: GeneratedPlatformPost): Priority2SchedulerInput {
    const platform = post.platform as SchedulablePlatform;
    const isArray = Array.isArray(post.content);
    const threadCount = isArray ? post.content.length : 1;
    const charCount =
      post.character_count ??
      (isArray
        ? (post.content as string[]).reduce((sum, t) => sum + t.length, 0)
        : (post.content as string).length);

    let postType: SchedulerPostType;
    switch (platform) {
      case 'twitter':
        postType = threadCount > 1 ? 'thread' : 'short_take';
        break;
      case 'linkedin':
        postType = 'b2b_deep_dive';
        break;
      case 'instagram':
        postType = 'visual_caption';
        break;
      case 'youtube':
        postType = 'video_script';
        break;
      default:
        postType = 'short_take';
    }

    return {
      platform,
      thread_post_count: threadCount,
      post_type: postType,
      character_count: charCount,
    };
  }

  /**
   * Finds the next available peak window in the user's timezone (24/7 continuous rollover).
   */
  private findNextPeakSlot(
    earliestPossible: Date,
    postType: SchedulerPostType,
    timezone: string,
  ): { scheduledTime: Date; snapped: boolean; rationale: string } {
    const config = POST_TYPE_WINDOWS[postType];
    const localParts = this.getLocalTimeParts(earliestPossible, timezone);
    const currentDecimalHour = localParts.hour + localParts.minute / 60;
    const todaySlots = localParts.isWeekend ? config.weekend : config.weekday;

    // 1. Check if earliestPossible already falls inside one of today's peak windows
    for (const slot of todaySlots) {
      if (currentDecimalHour >= slot.openHour && currentDecimalHour < slot.closeHour) {
        return {
          scheduledTime: new Date(earliestPossible),
          snapped: false,
          rationale: slot.rationale,
        };
      }
    }

    // 2. Check if there is an upcoming peak window later today
    for (const slot of todaySlots) {
      if (currentDecimalHour < slot.openHour) {
        const deltaMinutes = Math.round((slot.openHour - currentDecimalHour) * 60);
        return {
          scheduledTime: new Date(earliestPossible.getTime() + deltaMinutes * 60_000),
          snapped: true,
          rationale: slot.rationale,
        };
      }
    }

    // 3. All of today's windows have passed -> roll over 24/7 to tomorrow's first window
    const tomorrowDate = new Date(earliestPossible.getTime() + 24 * 60 * 60_000);
    const tomorrowParts = this.getLocalTimeParts(tomorrowDate, timezone);
    const tomorrowSlots = tomorrowParts.isWeekend ? config.weekend : config.weekday;
    const firstTomorrowSlot = tomorrowSlots[0];

    const minutesUntilMidnight = (24 - currentDecimalHour) * 60;
    const deltaMinutes = Math.round(minutesUntilMidnight + firstTomorrowSlot.openHour * 60);

    return {
      scheduledTime: new Date(earliestPossible.getTime() + deltaMinutes * 60_000),
      snapped: true,
      rationale: firstTomorrowSlot.rationale,
    };
  }

  /**
   * Calculates dynamic Twitter thread gap based on thread_post_count:
   * - 1 tweet: no gap
   * - 2 tweets: 2-minute gap
   * - 3-5 tweets: 3-minute gap
   */
  private calculateThreadCadence(meta: Priority2SchedulerInput): {
    threadGapMinutes?: number;
    threadTotalDuration?: number;
  } {
    if (meta.platform !== 'twitter' || meta.thread_post_count <= 1) {
      return {};
    }

    const threadGapMinutes = meta.thread_post_count >= 3 ? 3 : 2;
    const threadTotalDuration = (meta.thread_post_count - 1) * threadGapMinutes;

    return { threadGapMinutes, threadTotalDuration };
  }

  /**
   * Extracts local hour, minute, and weekend flag for a Date in the given IANA timezone.
   */
  private getLocalTimeParts(
    date: Date,
    timezone: string,
  ): { hour: number; minute: number; isWeekend: boolean } {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    });

    const parts = formatter.formatToParts(date);
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

    return {
      hour: rawHour === 24 ? 0 : rawHour,
      minute,
      isWeekend: weekday === 'Sat' || weekday === 'Sun',
    };
  }

  /**
   * Formats a human-readable local time string (e.g. "07:30 PM (Tomorrow)").
   */
  private formatLocalDisplay(target: Date, baseDate: Date, timezone: string): string {
    const timeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(target);

    const dayFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });

    const isToday = dayFmt.format(target) === dayFmt.format(baseDate);
    return `${timeStr} (${isToday ? 'Today' : 'Tomorrow'})`;
  }

  /**
   * Validates an IANA timezone string, falling back to DEFAULT_TIMEZONE if invalid.
   */
  private resolveValidTimezone(timezone?: string): string {
    const candidate = timezone?.trim() || DEFAULT_TIMEZONE;
    try {
      Intl.DateTimeFormat(undefined, { timeZone: candidate });
      return candidate;
    } catch {
      this.logger.warn(
        `[Priority 3] Invalid timezone "${candidate}" provided. Falling back to ${DEFAULT_TIMEZONE}.`,
      );
      return DEFAULT_TIMEZONE;
    }
  }
}
