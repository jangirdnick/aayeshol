import type { AITargetPlatform } from './ai-content.types.js';
import type { AiStudioContext } from './draft.types.js';

/**
 * Individual post/thread item submitted for immediate Live publishing or delayed Scheduling.
 */
export interface PublishPostItemPayload {
  id?: string;
  content: string;
  title?: string;
  mediaUrl?: string;
  driveFileIds?: string[];
  scheduledAt?: string;
}

/**
 * Unified request payload sent to POST /api/posts/publish.
 * Items without `scheduledAt` publish immediately (LIVE); items with a future `scheduledAt`
 * are persisted as SCHEDULED and enqueued into BullMQ.
 */
export interface PublishPostsPayload {
  title?: string;
  timezone?: string;
  platforms: AITargetPlatform[];
  posts: Partial<Record<AITargetPlatform, PublishPostItemPayload[]>>;
}

export type PublishExecutionMode = 'LIVE' | 'SCHEDULED';
export type PublishOutcomeStatus = 'PUBLISHED' | 'SCHEDULED' | 'FAILED';

export interface PublishItemResult {
  postId: string;
  platform: AITargetPlatform;
  mode: PublishExecutionMode;
  status: PublishOutcomeStatus;
  externalPostId?: string;
  externalUrl?: string;
  scheduledAt?: string;
  error?: string;
}

export interface PublishPostsResponse {
  threadGroupId: string;
  liveCount: number;
  scheduledCount: number;
  failedCount: number;
  results: PublishItemResult[];
}

export interface SocialPostSummary {
  id: string;
  platform: AITargetPlatform;
  title: string | null;
  content: string;
  mediaUrls: string[];
  driveFileIds: string[];
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
  publishAt: string | null;
  externalPostId: string | null;
  externalUrl: string | null;
  failedReason: string | null;
  threadGroupId: string | null;
  threadOrder: number;
  createdAt: string;
  updatedAt: string;
  /** Full AI Studio state for complete restoration (from draft) */
  ai_studio_context?: AiStudioContext;
  /** Synced engagement metrics (T4); null until first sync */
  likesCount?: number | null;
  commentsCount?: number | null;
  sharesCount?: number | null;
  viewCount?: number | null;
  analyticsSyncedAt?: string | null;
}

export interface DashboardDailyActivityPoint {
  date: string;
  published: number;
  scheduled: number;
  publishing: number;
  draft: number;
  failed: number;
}

export interface DashboardHeatmapDay {
  date: string;
  count: number;
  published: number;
  scheduled: number;
  publishing: number;
  draft: number;
  failed: number;
  peakHour: number | null;
}

export interface DashboardHourlyBucket {
  hour: number;
  count: number;
}

export interface DashboardPlatformBreakdown {
  platform: AITargetPlatform;
  published: number;
  scheduled: number;
  publishing: number;
  draft: number;
  failed: number;
  total: number;
}

export interface DashboardSummaryResponse {
  rangeDays: number;
  timezone: string;
  totals: {
    published: number;
    scheduled: number;
    publishing: number;
    draft: number;
    failed: number;
    upcoming24h: number;
  };
  dailyActivity: DashboardDailyActivityPoint[];
  heatmapDays: DashboardHeatmapDay[];
  hourlyActivity: DashboardHourlyBucket[];
  peakWindow: {
    dayLabel: string | null;
    hour: number | null;
    count: number;
  };
  platformBreakdown: DashboardPlatformBreakdown[];
  recentPosts: SocialPostSummary[];
}
