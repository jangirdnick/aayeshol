import type { AITargetPlatform } from './ai-content.types.js';

export type PlatformReportRange = '7d' | '30d' | '90d' | '365d' | 'custom';

export interface PlatformReportQuery {
  range?: PlatformReportRange;
  startDate?: string;
  endDate?: string;
  platform?: AITargetPlatform;
  timezone?: string;
  refresh?: boolean;
}

export type PlatformMediaType =
  'IMAGE' | 'VIDEO' | 'REEL' | 'CAROUSEL_ALBUM' | 'STORY' | 'SHORT' | 'VIDEO_POST' | 'POST';

export interface RankedPostItem {
  rank: number;
  id: string;
  dbPostId?: string | null;
  platform: AITargetPlatform;
  title: string | null;
  contentPreview: string;
  /** Full caption/description fetched live from the platform (used for AI Studio remix). */
  content: string;
  externalUrl: string | null;
  publishAt: string | null;
  mediaType: PlatformMediaType | null;
  thumbnailUrl: string | null;
  likesCount: number | null;
  commentsCount: number | null;
  sharesCount: number | null;
  savesCount: number | null;
  viewCount: number | null;
  engagementScore: number;
  analyticsSyncedAt: string | null;
}

/** Per-content-type rollup (IG Reels vs Posts vs Stories, YT Shorts vs Videos, ...). */
export interface PlatformMediaBreakdownItem {
  mediaType: PlatformMediaType;
  label: string;
  count: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  views: number;
}

/** One bucket (day, or week for long ranges) of live platform activity. */
export interface PlatformDailyPoint {
  /** Bucket start date in workspace timezone (YYYY-MM-DD). */
  date: string;
  posts: number;
  engagement: number;
  views: number;
  /** Audience total at end of bucket when the platform reports history; else null. */
  audienceCount: number | null;
  /** Audience gained/lost in bucket (YouTube Analytics daily series). */
  audienceGained: number | null;
  audienceLost: number | null;
}

export interface PlatformInsightsDetail {
  views: number | null;
  profileVisits: number | null;
  followersReachedPct: number | null;
  nonFollowersReachedPct: number | null;
  watchTimeMinutes: number | null;
  avgViewDurationSec: number | null;
  /** Average content length (YouTube duration) from Data API — no Analytics scope needed. */
  avgContentDurationSec: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
  searchAppearances: number | null;
  engagementRatePct: number | null;
  scopeNotice: string | null;
  /** Platform-native totals for the requested window (live APIs only). */
  savesTotal: number | null;
  sharesTotal: number | null;
  commentsTotal: number | null;
  reactionsTotal: number | null;
  /** YouTube channel lifetime totals. */
  channelViewsTotal: number | null;
  channelVideoCount: number | null;
  /** Instagram lifetime media count. */
  mediaCountTotal: number | null;
  /** Instagram Stories fetched live (last 24h window of the Graph API). */
  storyCount: number | null;
  storyReach: number | null;
  storyViews: number | null;
  /** Content-type split for the requested window (Reel/Post/Story, Short/Video). */
  mediaBreakdown: PlatformMediaBreakdownItem[];
  /** Day-wise (or weekly-bucketed) series built from live platform data. */
  dailySeries: PlatformDailyPoint[];
  /** True when audience delta comes from platform history, false when unavailable. */
  audienceDeltaSource: 'platform' | 'cache' | 'unavailable';
}

export interface ActionableInsight {
  id: string;
  type: 'winner' | 'opportunity' | 'cadence' | 'permission';
  platform?: AITargetPlatform;
  title: string;
  detail: string;
  metricLabel?: string;
  ctaLabel?: string;
  ctaHref?: string;
}

export type PlatformAudienceKind = 'FOLLOWERS' | 'CONNECTIONS' | 'SUBSCRIBERS';

export interface PlatformAccountReport {
  platform: AITargetPlatform;
  connected: boolean;
  comingSoon: boolean;
  accountName: string | null;
  accountAvatar: string | null;
  postsPublished: number;
  totalEngagement: number;
  avgEngagementPerPost: number | null;
  accountReach: number | null;
  /** Current audience total fetched live: followers / connections / subscribers. */
  followersCount: number | null;
  /** What `followersCount` counts on this platform. */
  audienceKind: PlatformAudienceKind;
  audienceLabel: string;
  /**
   * Net audience change in the requested window.
   * YouTube: platform-reported gained−lost (Analytics API day series).
   * Others: `null` unless a cached baseline exists (platforms expose no history).
   */
  followerDelta: number | null;
  insights: PlatformInsightsDetail;
  topPosts: RankedPostItem[];
}

export interface DashboardPlatformReportResponse {
  range: PlatformReportRange;
  startDate: string;
  endDate: string;
  timezone: string;
  generatedAt: string;
  kpis: {
    totalReach: number | null;
    netFollowers: number | null;
    totalPosts: number;
    avgEngagement: number | null;
  };
  insights: ActionableInsight[];
  topPosts: RankedPostItem[];
  platforms: PlatformAccountReport[];
}
