import type { AITargetPlatform } from './ai-content.types.js';
import type { SocialPostSummary } from './publish.types.js';

export type CalendarPostStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';

export interface CalendarStatusCounts {
  DRAFT: number;
  SCHEDULED: number;
  PUBLISHING: number;
  PUBLISHED: number;
  FAILED: number;
  total: number;
}

export interface CalendarDaySummary {
  /** YYYY-MM-DD in the user's requested timezone */
  date: string;
  counts: CalendarStatusCounts;
}

export type PlatformCalendarStats = Record<AITargetPlatform, CalendarStatusCounts>;

export interface CalendarOverviewResponse {
  /** Sorted unique YYYY-MM months backed by real user SocialPost records */
  months: string[];
  /** Currently resolved YYYY-MM month */
  activeMonth: string;
  /** Earliest YYYY-MM-DD across user's posts (null if empty) */
  earliestDate: string | null;
  /** Latest YYYY-MM-DD across user's posts (null if empty) */
  latestDate: string | null;
  /** Daily bookmark summaries for `activeMonth` */
  days: CalendarDaySummary[];
  /** Totals for `activeMonth` across each PostStatus */
  totals: CalendarStatusCounts;
  /** All-time per-platform post counts across every status */
  platformStatsAllTime: PlatformCalendarStats;
  /** Active calendar month per-platform post counts across every status */
  platformStatsMonth: PlatformCalendarStats;
}

export type CalendarSortOrder = 'asc' | 'desc';

export interface CalendarDayPostsQuery {
  date: string;
  timezone?: string;
  status?: CalendarPostStatus;
  platform?: AITargetPlatform;
  sort?: CalendarSortOrder;
  search?: string;
  cursor?: string;
  limit?: number;
}

export interface CalendarDayPostsResponse {
  date: string;
  items: SocialPostSummary[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
}

export interface PostThreadDetailResponse {
  post: SocialPostSummary;
  threadPosts: SocialPostSummary[];
}

export interface UpdatePostPayload {
  title?: string;
  content?: string;
  mediaUrl?: string;
  driveFileIds?: string[];
  scheduledAt?: string;
}
