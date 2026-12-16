import type {
  ActionableInsight,
  AITargetPlatform,
  DashboardPlatformReportResponse,
  PlatformAccountReport,
  PlatformAudienceKind,
  PlatformDailyPoint,
  PlatformInsightsDetail,
  PlatformMediaBreakdownItem,
  PlatformMediaType,
  PlatformReportRange,
  RankedPostItem,
} from '@aayeshol/types';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Platform, PostStatus } from '../generated/prisma/enums.js';
import { RedisService } from '../infrastructure/redis/redis.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SocialService } from '../social/social.service.js';
import { buildDemoPlatformReport, isDemoReportUser } from './demo-platform-report.data.js';
import type { PlatformReportQueryDto } from './dto/platform-report.dto.js';

const PLATFORM_FEED_CACHE_TTL_SECONDS = 300; // 5 minutes
const FOLLOWER_HISTORY_TTL_SECONDS = 120 * 86_400; // 120 days
const FETCH_TIMEOUT_MS = 8_000;
const MAX_CUSTOM_RANGE_DAYS = 1825; // Up to 5 years for custom date ranges

const RANGE_DAYS: Record<Exclude<PlatformReportRange, 'custom'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
};

const PRISMA_TO_AI_PLATFORM: Partial<Record<Platform, AITargetPlatform>> = {
  [Platform.LINKEDIN]: 'linkedin',
  [Platform.INSTAGRAM]: 'instagram',
  [Platform.YOUTUBE]: 'youtube',
  [Platform.X_TWITTER]: 'twitter',
};

const ORDERED_PLATFORMS: readonly AITargetPlatform[] = [
  'linkedin',
  'instagram',
  'youtube',
  'twitter',
];

interface PlatformLivePost {
  externalId: string;
  title: string | null;
  contentPreview: string;
  /** Full caption/description from the platform API (AI Studio remix source). */
  contentFull: string;
  externalUrl: string | null;
  publishedAt: string; // ISO string
  mediaType: PlatformMediaType | null;
  thumbnailUrl: string | null;
  likesCount: number | null;
  commentsCount: number | null;
  sharesCount: number | null;
  savesCount: number | null;
  viewCount: number | null;
  metricReach: number | null;
  /** Content length in seconds (YouTube) when the platform reports it. */
  durationSec: number | null;
}

interface CachedPlatformFeed {
  followersCount: number | null;
  fetchedAt: string;
  posts: PlatformLivePost[];
  /** YouTube channel lifetime totals / Instagram lifetime media count. */
  channelViewsTotal: number | null;
  contentCountTotal: number | null;
  /** Instagram Stories aggregates (Graph API /me/stories). */
  storyCount: number | null;
  storyReach: number | null;
  storyViews: number | null;
  /** Set when the platform denied the audience-count scope (LinkedIn). */
  audienceNotice: string | null;
  /** Human-readable live-fetch failure (never cached as a successful feed). */
  fetchError: string | null;
}

type FollowerHistoryMap = Record<string, number>;

interface DbPublishedPostRow {
  id: string;
  platform: Platform;
  title: string | null;
  content: string;
  externalPostId: string | null;
  externalUrl: string | null;
  publishAt: Date | null;
  updatedAt: Date;
  likesCount: number | null;
  commentsCount: number | null;
  sharesCount: number | null;
  viewCount: number | null;
  analyticsSyncedAt: Date | null;
}

/** Parse ISO-8601 duration (PT1M30S) to seconds; null when unparseable. */
function parseIsoDurationSeconds(value?: string): number | null {
  if (!value) return null;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(value);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

function normalizeInstagramMediaType(
  mediaType?: string,
  mediaProductType?: string,
): PlatformMediaType {
  const product = mediaProductType?.toUpperCase();
  if (product === 'REELS' || product === 'REEL' || product === 'CLIPS') return 'REEL';
  if (product === 'STORY' || product === 'STORIES') return 'STORY';
  if (product === 'CAROUSEL_ALBUM' || product === 'CAROUSEL') return 'CAROUSEL_ALBUM';
  if (product === 'VIDEO') return 'VIDEO';
  if (product === 'FEED') return 'POST';
  switch (mediaType?.toUpperCase()) {
    case 'VIDEO':
      return 'VIDEO';
    case 'CAROUSEL_ALBUM':
      return 'CAROUSEL_ALBUM';
    default:
      return 'IMAGE';
  }
}

const MEDIA_TYPE_LABELS: Record<PlatformMediaType, string> = {
  IMAGE: 'Posts (photo)',
  VIDEO: 'Videos',
  REEL: 'Reels',
  CAROUSEL_ALBUM: 'Carousels',
  STORY: 'Stories',
  SHORT: 'Shorts',
  VIDEO_POST: 'Videos',
  POST: 'Posts',
};

const AUDIENCE_BY_PLATFORM: Record<
  AITargetPlatform,
  { kind: PlatformAudienceKind; label: string }
> = {
  linkedin: { kind: 'CONNECTIONS', label: 'Connections' },
  instagram: { kind: 'FOLLOWERS', label: 'Followers' },
  youtube: { kind: 'SUBSCRIBERS', label: 'Subscribers' },
  twitter: { kind: 'FOLLOWERS', label: 'Followers' },
};

const emptyFeed = (fetchedAt: string): CachedPlatformFeed => ({
  followersCount: null,
  fetchedAt,
  posts: [],
  channelViewsTotal: null,
  contentCountTotal: null,
  storyCount: null,
  storyReach: null,
  storyViews: null,
  audienceNotice: null,
  fetchError: null,
});

function platformFetchError(providerLabel: string, status: number): string {
  if (status === 401) {
    return `${providerLabel} rejected the stored connection token (HTTP 401) — it has likely expired. Reconnect ${providerLabel} in Integrations to refresh live data.`;
  }
  if (status === 403) {
    return `${providerLabel} API denied access (HTTP 403) — a required scope may be missing or not yet granted. Reconnect ${providerLabel} in Integrations and try Sync Metrics again.`;
  }
  if (status === 429) {
    return `${providerLabel} API rate limit reached (HTTP 429). Wait a minute and press Sync Metrics again.`;
  }
  return `${providerLabel} API returned HTTP ${status} while fetching live report data. Press Sync Metrics to retry.`;
}

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly socialService: SocialService,
    private readonly redis: RedisService,
  ) {}

  /**
   * Builds the T8 Platform Report directly from connected social platform APIs
   * (YouTube Data API v3 & Instagram Graph API) with 5-minute Redis feed caching,
   * and falls back to synced DB posts for LinkedIn (where self-serve feed read
   * scopes are restricted). X (Twitter) is paused as Coming Soon.
   */
  async getPlatformReport(
    userId: string,
    query: PlatformReportQueryDto,
  ): Promise<DashboardPlatformReportResponse> {
    const timezone = this.resolveSafeTimezone(query.timezone);
    const range: PlatformReportRange = query.range ?? '365d';
    const forceRefresh = Boolean(query.refresh);
    const { startDate, endDate, windowStartUtc, windowEndUtc, todayDateStr } =
      this.resolveDateWindow(range, query.startDate, query.endDate, timezone);

    if (isDemoReportUser(userId)) {
      return buildDemoPlatformReport({
        range,
        startDate,
        endDate,
        timezone,
        platformFilter: query.platform,
      });
    }

    const [accounts, dbPosts] = await Promise.all([
      this.prisma.socialAccount.findMany({
        where: { userId },
        select: { id: true, provider: true, providerId: true, name: true, avatar: true },
      }),
      this.prisma.socialPost.findMany({
        where: {
          userId,
          status: PostStatus.PUBLISHED,
        },
        select: {
          id: true,
          platform: true,
          title: true,
          content: true,
          externalPostId: true,
          externalUrl: true,
          publishAt: true,
          updatedAt: true,
          likesCount: true,
          commentsCount: true,
          sharesCount: true,
          viewCount: true,
          analyticsSyncedAt: true,
        },
      }),
    ]);

    const accountByPlatform = new Map<
      AITargetPlatform,
      {
        id: string;
        provider: Platform;
        providerId: string;
        name: string | null;
        avatar: string | null;
      }
    >();
    for (const acc of accounts) {
      const mapped = PRISMA_TO_AI_PLATFORM[acc.provider];
      if (mapped && !accountByPlatform.has(mapped)) {
        accountByPlatform.set(mapped, acc);
      }
    }

    // Index DB posts by externalPostId so live platform posts can link back to AI Studio if created here
    const dbPostIdByExternalId = new Map<string, string>();
    const linkedInDbPosts: DbPublishedPostRow[] = [];
    for (const row of dbPosts) {
      if (row.externalPostId) {
        dbPostIdByExternalId.set(`${row.platform}:${row.externalPostId}`, row.id);
      }
      if (row.platform === Platform.LINKEDIN) {
        linkedInDbPosts.push(row);
      }
    }

    // Fetch live platform feeds in parallel for connected accounts
    const liveFeeds = await Promise.all(
      ORDERED_PLATFORMS.map(async (platformKey) => {
        const acc = accountByPlatform.get(platformKey);
        if (!acc || platformKey === 'twitter' || platformKey === 'linkedin') {
          return {
            platformKey,
            followersCount: null as number | null,
            followerDelta: null as number | null,
            fetchedAt: null as string | null,
            posts: [] as PlatformLivePost[],
            insightsDetail: this.emptyInsightsDetail(
              platformKey === 'linkedin' ? 'LinkedIn Platform Report is under development.' : null,
            ),
            feed: emptyFeed(new Date().toISOString()),
          };
        }

        const feed = await this.getAccountPlatformFeed(
          acc.id,
          acc.provider,
          acc.providerId,
          linkedInDbPosts,
          forceRefresh,
        );
        const [followerDelta, insightsDetail] = await Promise.all([
          this.recordAndComputeFollowerDelta(
            acc.id,
            feed.followersCount,
            startDate,
            endDate,
            todayDateStr,
          ),
          this.getAccountInsightsDetail(acc.id, acc.provider, startDate, endDate, forceRefresh),
        ]);

        return {
          platformKey,
          followersCount: feed.followersCount,
          followerDelta,
          fetchedAt: feed.fetchedAt,
          posts: feed.posts,
          insightsDetail,
          feed,
        };
      }),
    );

    const feedByPlatform = new Map(liveFeeds.map((entry) => [entry.platformKey, entry]));

    const postsByPlatform = new Map<AITargetPlatform, RankedPostItem[]>();
    const rawEngagementByPlatform = new Map<AITargetPlatform, number>();
    const reachSumByPlatform = new Map<AITargetPlatform, number | null>();

    for (const platformKey of ORDERED_PLATFORMS) {
      postsByPlatform.set(platformKey, []);
      rawEngagementByPlatform.set(platformKey, 0);
      reachSumByPlatform.set(platformKey, null);

      if (platformKey === 'twitter' || platformKey === 'linkedin') continue;

      const feed = feedByPlatform.get(platformKey);
      const prismaProvider = accountByPlatform.get(platformKey)?.provider;
      if (!feed) continue;

      const list = postsByPlatform.get(platformKey)!;

      for (const livePost of feed.posts) {
        const pubDate = new Date(livePost.publishedAt);
        if (Number.isNaN(pubDate.getTime())) continue;
        if (pubDate < windowStartUtc || pubDate > windowEndUtc) continue;

        const dateKey = this.formatDateInTimezone(pubDate, timezone);
        if (dateKey < startDate || dateKey > endDate) continue;

        const dbPostId = prismaProvider
          ? (dbPostIdByExternalId.get(`${prismaProvider}:${livePost.externalId}`) ?? null)
          : null;

        list.push(this.toRankedPost(livePost, platformKey, dbPostId, feed.fetchedAt, 0));

        const eng =
          (livePost.likesCount ?? 0) +
          (livePost.commentsCount ?? 0) +
          (livePost.sharesCount ?? 0) +
          (livePost.savesCount ?? 0);
        rawEngagementByPlatform.set(
          platformKey,
          (rawEngagementByPlatform.get(platformKey) ?? 0) + eng,
        );

        if (livePost.viewCount !== null) {
          reachSumByPlatform.set(
            platformKey,
            (reachSumByPlatform.get(platformKey) ?? 0) + livePost.viewCount,
          );
        }
      }
    }

    const platformReports: PlatformAccountReport[] = ORDERED_PLATFORMS.map((platformKey) => {
      const acc = accountByPlatform.get(platformKey);
      const isComingSoon = platformKey === 'twitter';
      const platformPosts = this.sortRankedPosts(postsByPlatform.get(platformKey) ?? []);
      const top3 = platformPosts.slice(0, 3).map((item, idx) => ({ ...item, rank: idx + 1 }));
      const postsPublished = platformPosts.length;
      const totalEngagement = rawEngagementByPlatform.get(platformKey) ?? 0;
      const feed = feedByPlatform.get(platformKey);
      const postViewsSum = reachSumByPlatform.get(platformKey) ?? null;
      const baseInsights = feed?.insightsDetail ?? this.emptyInsightsDetail(null);

      const feedPosts = feed?.posts ?? [];
      const inWindowPosts = feedPosts.filter((livePost) => {
        const pubDate = new Date(livePost.publishedAt);
        if (Number.isNaN(pubDate.getTime())) return false;
        const dateKey = this.formatDateInTimezone(pubDate, timezone);
        return dateKey >= startDate && dateKey <= endDate;
      });

      const mediaBreakdown = this.buildMediaBreakdown(inWindowPosts);
      const savesTotal = this.sumNullable(inWindowPosts.map((x) => x.savesCount));
      const sharesTotal = this.sumNullable(inWindowPosts.map((x) => x.sharesCount));
      const reactionsTotal = this.sumNullable(inWindowPosts.map((x) => x.likesCount));
      const commentsTotal = this.sumNullable(inWindowPosts.map((x) => x.commentsCount));
      const durations = inWindowPosts
        .map((x) => x.durationSec)
        .filter((v): v is number => typeof v === 'number' && v > 0);
      const avgContentDurationSec =
        durations.length > 0
          ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
          : null;
      const dailySeries = this.buildDailySeries(
        inWindowPosts,
        timezone,
        startDate,
        endDate,
        baseInsights.dailySeries,
        feed?.followersCount ?? null,
        baseInsights.subscribersGained !== null || baseInsights.subscribersLost !== null
          ? (baseInsights.subscribersGained ?? 0) - (baseInsights.subscribersLost ?? 0)
          : null,
      );

      const effectiveViews = baseInsights.views ?? postViewsSum;
      const effectiveReach = postViewsSum ?? baseInsights.views;
      const engagementRatePct =
        effectiveViews && effectiveViews > 0
          ? Math.round((totalEngagement / effectiveViews) * 10000) / 100
          : null;

      // YouTube reports gained/lost per window via Analytics API — that is the
      // real platform delta; cached baselines are only a fallback for IG/LinkedIn.
      const platformReportedDelta =
        baseInsights.subscribersGained !== null || baseInsights.subscribersLost !== null
          ? (baseInsights.subscribersGained ?? 0) - (baseInsights.subscribersLost ?? 0)
          : null;
      const audienceMeta = AUDIENCE_BY_PLATFORM[platformKey];
      const scopeNotice =
        [
          feed?.feed?.fetchError ?? null,
          baseInsights.scopeNotice,
          platformKey === 'linkedin' && (feed?.followersCount ?? null) === null && acc
            ? (feed?.feed?.audienceNotice ?? null)
            : null,
        ]
          .filter((v): v is string => Boolean(v))
          .join(' ') || null;

      return {
        platform: platformKey,
        connected: Boolean(acc) && !isComingSoon,
        comingSoon: isComingSoon,
        accountName: acc?.name ?? null,
        accountAvatar: acc?.avatar ?? null,
        postsPublished,
        totalEngagement,
        avgEngagementPerPost:
          postsPublished > 0 ? Math.round((totalEngagement / postsPublished) * 10) / 10 : null,
        accountReach: effectiveReach,
        followersCount: feed?.followersCount ?? null,
        audienceKind: audienceMeta.kind,
        audienceLabel: audienceMeta.label,
        followerDelta: platformReportedDelta ?? feed?.followerDelta ?? null,
        insights: {
          ...baseInsights,
          views: effectiveViews,
          engagementRatePct,
          scopeNotice: platformKey === 'twitter' ? null : scopeNotice,
          savesTotal: platformKey === 'instagram' ? savesTotal : (baseInsights.savesTotal ?? null),
          sharesTotal: sharesTotal ?? baseInsights.sharesTotal,
          commentsTotal: commentsTotal ?? baseInsights.commentsTotal ?? null,
          reactionsTotal: reactionsTotal ?? baseInsights.reactionsTotal ?? null,
          avgContentDurationSec:
            avgContentDurationSec ?? baseInsights.avgContentDurationSec ?? null,
          channelViewsTotal: feed?.feed?.channelViewsTotal ?? null,
          channelVideoCount:
            platformKey === 'youtube' ? (feed?.feed?.contentCountTotal ?? null) : null,
          mediaCountTotal:
            platformKey === 'instagram' ? (feed?.feed?.contentCountTotal ?? null) : null,
          storyCount: feed?.feed?.storyCount ?? null,
          storyReach: feed?.feed?.storyReach ?? null,
          storyViews: feed?.feed?.storyViews ?? null,
          mediaBreakdown,
          dailySeries,
          audienceDeltaSource:
            platformReportedDelta !== null
              ? 'platform'
              : feed?.followerDelta !== null && feed?.followerDelta !== undefined
                ? 'cache'
                : 'unavailable',
        },
        topPosts: top3,
      };
    });

    const filteredPool: RankedPostItem[] = [];
    for (const platformKey of ORDERED_PLATFORMS) {
      if (query.platform && platformKey !== query.platform) continue;
      if (platformKey === 'twitter' || platformKey === 'linkedin') continue;
      filteredPool.push(...(postsByPlatform.get(platformKey) ?? []));
    }

    const topPosts = this.sortRankedPosts(filteredPool)
      .slice(0, 10)
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    const scopedPlatforms = query.platform
      ? platformReports.filter((p) => p.platform === query.platform)
      : platformReports.filter((p) => !p.comingSoon && p.platform !== 'linkedin');

    let totalReach: number | null = null;
    let netFollowers: number | null = null;
    let totalPosts = 0;
    let sumEngagement = 0;

    for (const p of scopedPlatforms) {
      totalPosts += p.postsPublished;
      sumEngagement += p.totalEngagement;
      if (p.accountReach !== null) {
        totalReach = (totalReach ?? 0) + p.accountReach;
      }
      if (p.followerDelta !== null) {
        netFollowers = (netFollowers ?? 0) + p.followerDelta;
      }
    }

    const avgEngagement =
      totalPosts > 0 ? Math.round((sumEngagement / totalPosts) * 10) / 10 : null;

    const insights = this.buildActionableInsights(platformReports, topPosts);

    return {
      range,
      startDate,
      endDate,
      timezone,
      generatedAt: new Date().toISOString(),
      kpis: {
        totalReach,
        netFollowers,
        totalPosts,
        avgEngagement,
      },
      insights,
      topPosts,
      platforms: platformReports,
    };
  }

  private async getAccountPlatformFeed(
    accountId: string,
    provider: Platform,
    providerId: string,
    linkedInDbPosts: DbPublishedPostRow[],
    forceRefresh: boolean,
  ): Promise<CachedPlatformFeed> {
    const cacheKey = `dashboard:platform-feed:v2:${accountId}`;

    if (!forceRefresh) {
      const cached = await this.redis.getObject<CachedPlatformFeed>(cacheKey).catch(() => null);
      if (cached && Array.isArray(cached.posts)) {
        return cached;
      }
    }

    let feed: CachedPlatformFeed;

    if (provider === Platform.YOUTUBE) {
      feed = await this.fetchYouTubeLiveFeed(accountId);
    } else if (provider === Platform.INSTAGRAM) {
      feed = await this.fetchInstagramLiveFeed(accountId);
    } else if (provider === Platform.LINKEDIN) {
      feed = await this.fetchLinkedInFeed(accountId, providerId, linkedInDbPosts);
    } else {
      feed = emptyFeed(new Date().toISOString());
    }

    // Never cache a failed/empty fetch as if it were real data — a transient
    // 401/quota error would otherwise blank the platform for the whole TTL.
    if (!feed.fetchError || feed.posts.length > 0) {
      await this.redis.setObject(cacheKey, feed, PLATFORM_FEED_CACHE_TTL_SECONDS).catch(() => {});
    }

    return feed;
  }

  /**
   * Fetches channel subscribers + lifetime totals and paginates the uploads
   * playlist (up to 150 videos) with live statistics directly from the
   * YouTube Data API v3. Shorts (<=60s or #Shorts) are classified separately
   * from regular videos so the report can break them out.
   */
  private async fetchYouTubeLiveFeed(accountId: string): Promise<CachedPlatformFeed> {
    const fetchedAt = new Date().toISOString();
    const feed = emptyFeed(fetchedAt);
    try {
      const { accessToken } = await this.socialService.getDecryptedTokens(accountId);
      const headers = { Authorization: `Bearer ${accessToken}` };

      const channelRes = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=statistics,contentDetails&mine=true',
        { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (!channelRes.ok) {
        this.logger.warn(
          `YouTube channels API returned HTTP ${channelRes.status} for account ${accountId}`,
        );
        feed.fetchError = platformFetchError('YouTube', channelRes.status);
        return feed;
      }

      const channelData = (await channelRes.json()) as {
        items?: Array<{
          statistics?: {
            subscriberCount?: string;
            hiddenSubscriberCount?: boolean;
            viewCount?: string;
            videoCount?: string;
          };
          contentDetails?: { relatedPlaylists?: { uploads?: string } };
        }>;
      };
      const channel = channelData.items?.[0];
      const stats = channel?.statistics;
      const toNum = (v?: string): number | null => {
        if (v === undefined) return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
      };
      feed.followersCount =
        stats && !stats.hiddenSubscriberCount ? toNum(stats.subscriberCount) : null;
      feed.channelViewsTotal = toNum(stats?.viewCount);
      feed.contentCountTotal = toNum(stats?.videoCount);

      const uploadsPlaylistId = channel?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploadsPlaylistId) return feed;

      const videoIds: string[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 3; page += 1) {
        const playlistUrl = new URL('https://www.googleapis.com/youtube/v3/playlistItems');
        playlistUrl.searchParams.set('part', 'contentDetails');
        playlistUrl.searchParams.set('playlistId', uploadsPlaylistId);
        playlistUrl.searchParams.set('maxResults', '50');
        if (pageToken) playlistUrl.searchParams.set('pageToken', pageToken);
        const playlistRes = await fetch(playlistUrl.toString(), {
          headers,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!playlistRes.ok) break;
        const playlistData = (await playlistRes.json()) as {
          items?: Array<{ contentDetails?: { videoId?: string } }>;
          nextPageToken?: string;
        };
        for (const item of playlistData.items ?? []) {
          if (item.contentDetails?.videoId) videoIds.push(item.contentDetails.videoId);
        }
        pageToken = playlistData.nextPageToken;
        if (!pageToken) break;
      }
      if (videoIds.length === 0) return feed;

      const posts: PlatformLivePost[] = [];
      for (let i = 0; i < videoIds.length; i += 50) {
        const batch = videoIds.slice(i, i + 50);
        const videosRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(batch.join(','))}`,
          { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (!videosRes.ok) continue;
        const videosData = (await videosRes.json()) as {
          items?: Array<{
            id?: string;
            snippet?: {
              title?: string;
              description?: string;
              publishedAt?: string;
              thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
            };
            statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
            contentDetails?: { duration?: string };
          }>;
        };
        for (const video of videosData.items ?? []) {
          if (!video.id) continue;
          const durationSec = parseIsoDurationSeconds(video.contentDetails?.duration);
          const isShort =
            (durationSec !== null && durationSec <= 60) ||
            /#shorts\b/i.test(video.snippet?.title ?? '') ||
            /#shorts\b/i.test(video.snippet?.description ?? '');
          posts.push({
            externalId: video.id,
            title: video.snippet?.title ?? null,
            contentPreview: this.buildPreview(
              video.snippet?.title || video.snippet?.description || 'YouTube video',
              video.snippet?.title ?? null,
            ),
            contentFull: (video.snippet?.description || video.snippet?.title || '').slice(0, 8000),
            externalUrl: `https://www.youtube.com/watch?v=${video.id}`,
            publishedAt: video.snippet?.publishedAt ?? fetchedAt,
            mediaType: isShort ? 'SHORT' : 'VIDEO_POST',
            thumbnailUrl:
              video.snippet?.thumbnails?.medium?.url ??
              video.snippet?.thumbnails?.default?.url ??
              null,
            likesCount: toNum(video.statistics?.likeCount),
            commentsCount: toNum(video.statistics?.commentCount),
            sharesCount: null,
            savesCount: null,
            viewCount: toNum(video.statistics?.viewCount),
            metricReach: null,
            durationSec,
          });
        }
      }

      feed.posts = posts;
      return feed;
    } catch (err: unknown) {
      this.logger.warn(
        `YouTube live feed fetch failed for account ${accountId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      feed.fetchError = `YouTube live data could not be fetched (${err instanceof Error ? err.message : String(err)}). Press Sync Metrics to retry.`;
      return feed;
    }
  }

  /**
   * Fetches followers + lifetime media count and paginates account media
   * (up to 150) from the Instagram Graph API, enriching the 30 most recent
   * items with per-media insights (reach/views/shares/saves). Stories are
   * fetched separately from /me/stories with their own insights so Reels,
   * Posts, Carousels and Stories break out in the report.
   */
  private async fetchInstagramLiveFeed(accountId: string): Promise<CachedPlatformFeed> {
    const fetchedAt = new Date().toISOString();
    const feed = emptyFeed(fetchedAt);
    try {
      const { accessToken } = await this.socialService.getDecryptedTokens(accountId);
      const tokenQs = encodeURIComponent(accessToken);

      const profileRes = await fetch(
        `https://graph.instagram.com/me?fields=id,username,followers_count,media_count&access_token=${tokenQs}`,
        { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (profileRes.ok) {
        const profileData = (await profileRes.json()) as {
          followers_count?: number;
          media_count?: number;
        };
        if (typeof profileData.followers_count === 'number')
          feed.followersCount = profileData.followers_count;
        if (typeof profileData.media_count === 'number')
          feed.contentCountTotal = profileData.media_count;
      }

      // Media with cursor pagination (up to 3 pages x 50).
      interface IgMedia {
        id: string;
        caption?: string;
        media_type?: string;
        media_product_type?: string;
        thumbnail_url?: string;
        permalink?: string;
        timestamp?: string;
        like_count?: number;
        comments_count?: number;
      }
      const media: IgMedia[] = [];
      let after: string | undefined;
      for (let page = 0; page < 3; page += 1) {
        const url = new URL('https://graph.instagram.com/me/media');
        url.searchParams.set(
          'fields',
          'id,caption,media_type,media_product_type,thumbnail_url,permalink,timestamp,like_count,comments_count',
        );
        url.searchParams.set('limit', '50');
        url.searchParams.set('access_token', accessToken);
        if (after) url.searchParams.set('after', after);
        const mediaRes = await fetch(url.toString(), {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!mediaRes.ok) {
          this.logger.warn(
            `Instagram media API returned HTTP ${mediaRes.status} for account ${accountId}`,
          );
          if (media.length === 0)
            feed.fetchError = platformFetchError('Instagram', mediaRes.status);
          break;
        }
        const mediaData = (await mediaRes.json()) as {
          data?: IgMedia[];
          paging?: { cursors?: { after?: string } };
        };
        media.push(...(mediaData.data ?? []));
        after = mediaData.paging?.cursors?.after;
        if (!after || (mediaData.data ?? []).length === 0) break;
      }

      const posts: PlatformLivePost[] = [];
      for (let i = 0; i < media.length; i += 5) {
        const batch = media.slice(i, i + 5);
        const batchPosts = await Promise.all(
          batch.map(async (item): Promise<PlatformLivePost> => {
            const mediaType = normalizeInstagramMediaType(item.media_type, item.media_product_type);
            let sharesCount: number | null = null;
            let savesCount: number | null = null;
            let viewCount: number | null = null;
            let metricReach: number | null = null;
            // Per-media insights are quota-heavy; enrich the 30 most recent only.
            if (posts.length + batch.indexOf(item) < 30) {
              const ins = await this.fetchInstagramMediaInsights(accessToken, item.id, mediaType);
              sharesCount = ins.shares;
              savesCount = ins.saves;
              viewCount = ins.views;
              metricReach = ins.reach;
            }
            return {
              externalId: item.id,
              title: null,
              contentPreview: this.buildPreview(item.caption || `${mediaType} post`, null),
              contentFull: (item.caption ?? '').slice(0, 8000),
              externalUrl: item.permalink ?? null,
              publishedAt: item.timestamp ?? fetchedAt,
              mediaType,
              thumbnailUrl: item.thumbnail_url ?? null,
              likesCount: typeof item.like_count === 'number' ? item.like_count : null,
              commentsCount: typeof item.comments_count === 'number' ? item.comments_count : null,
              sharesCount,
              savesCount,
              viewCount,
              metricReach,
              durationSec: null,
            };
          }),
        );
        posts.push(...batchPosts);
      }
      feed.posts = posts;

      // Stories (24h Graph API window) with reach/views insights.
      try {
        const storiesRes = await fetch(
          `https://graph.instagram.com/me/stories?fields=id,media_type,timestamp&limit=20&access_token=${tokenQs}`,
          { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (storiesRes.ok) {
          const storiesData = (await storiesRes.json()) as {
            data?: Array<{ id?: string }>;
          };
          const stories = (storiesData.data ?? []).filter((st) => Boolean(st.id));
          feed.storyCount = stories.length;
          let reachSum: number | null = null;
          let viewsSum: number | null = null;
          for (const story of stories.slice(0, 10)) {
            const ins = await this.fetchInstagramMediaInsights(
              accessToken,
              story.id as string,
              'STORY',
            );
            if (ins.reach !== null) reachSum = (reachSum ?? 0) + ins.reach;
            const sv = ins.views ?? ins.reach;
            if (sv !== null) viewsSum = (viewsSum ?? 0) + sv;
          }
          feed.storyReach = reachSum;
          feed.storyViews = viewsSum;
        }
      } catch {
        // Stories are best-effort enrichment.
      }

      return feed;
    } catch (err: unknown) {
      this.logger.warn(
        `Instagram live feed fetch failed for account ${accountId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      feed.fetchError = `Instagram live data could not be fetched (${err instanceof Error ? err.message : String(err)}). Press Sync Metrics to retry.`;
      return feed;
    }
  }

  private async fetchInstagramMediaInsights(
    accessToken: string,
    mediaId: string,
    mediaType: PlatformMediaType,
  ): Promise<{
    reach: number | null;
    views: number | null;
    shares: number | null;
    saves: number | null;
  }> {
    const result = {
      reach: null as number | null,
      views: null as number | null,
      shares: null as number | null,
      saves: null as number | null,
    };
    const wantsViews = mediaType === 'REEL' || mediaType === 'VIDEO' || mediaType === 'VIDEO_POST';
    const metricSets = wantsViews
      ? ['reach,likes,comments,shares,saved,views', 'reach,likes,comments,shares,saved']
      : ['reach,likes,comments,shares,saved'];
    for (const metrics of metricSets) {
      try {
        const res = await fetch(
          `https://graph.instagram.com/${encodeURIComponent(mediaId)}/insights?metric=${metrics}&access_token=${encodeURIComponent(accessToken)}`,
          { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (!res.ok) continue;
        const data = (await res.json()) as {
          data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
        };
        for (const metric of data.data ?? []) {
          const value = metric.values?.[0]?.value;
          if (typeof value !== 'number') continue;
          if (metric.name === 'reach') result.reach = value;
          else if (metric.name === 'views') result.views = value;
          else if (metric.name === 'shares') result.shares = value;
          else if (metric.name === 'saved') result.saves = value;
        }
        return result;
      } catch {
        // Try the next metric set / give up best-effort.
      }
    }
    return result;
  }

  /**
   * LinkedIn report data, live-first:
   * 1) 1st-degree connections via networkSizes (needs `r_1st_connections_size`;
   *    when the scope is missing the report shows a reconnect notice).
   * 2) Author posts via ugcPosts?q=authors (needs partner read scopes; 403 for
   *    standard apps) enriched with live share statistics.
   * 3) Fallback: Aayeshol-published LinkedIn posts enriched with the same live
   *    statistics — so counts still come from LinkedIn, only the list is ours.
   */
  private async fetchLinkedInFeed(
    accountId: string,
    providerId: string,
    linkedInDbPosts: DbPublishedPostRow[],
  ): Promise<CachedPlatformFeed> {
    const fetchedAt = new Date().toISOString();
    const feed = emptyFeed(fetchedAt);

    let accessToken: string | null = null;
    try {
      const tokens = await this.socialService.getDecryptedTokens(accountId);
      accessToken = tokens.accessToken;
    } catch {
      accessToken = null;
    }

    const headers = {
      Authorization: `Bearer ${accessToken ?? ''}`,
      'X-Restli-Protocol-Version': '2.0.0',
    };

    const personUrn = providerId.startsWith('urn:') ? providerId : `urn:li:person:${providerId}`;
    if (accessToken && providerId) {
      const netUrls = [
        `https://api.linkedin.com/v2/networkSizes/${encodeURIComponent(personUrn)}?edgeType=FirstDegreeConnection`,
        `https://api.linkedin.com/v2/networkSizes/${encodeURIComponent(personUrn)}`,
      ];
      for (const netUrl of netUrls) {
        if (feed.followersCount !== null) break;
        try {
          const netRes = await fetch(netUrl, {
            headers,
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          });
          if (netRes.ok) {
            const netData = (await netRes.json()) as { firstDegreeSize?: number };
            if (
              typeof netData.firstDegreeSize === 'number' &&
              Number.isFinite(netData.firstDegreeSize)
            ) {
              feed.followersCount = netData.firstDegreeSize;
            }
          }
        } catch {
          // Restricted scope or timeout — notice below explains the fix.
        }
      }
    }
    if (feed.followersCount === null) {
      feed.audienceNotice =
        'Connections count needs the r_1st_connections_size scope: enable it in your LinkedIn Developer Portal app, set LINKEDIN_EXTRA_SCOPES=r_1st_connections_size in env, and reconnect LinkedIn.';
    }

    const enrich = async (
      urn: string,
      fallback: Pick<
        PlatformLivePost,
        'likesCount' | 'commentsCount' | 'sharesCount' | 'viewCount'
      >,
    ): Promise<
      Pick<PlatformLivePost, 'likesCount' | 'commentsCount' | 'sharesCount' | 'viewCount'>
    > => {
      const out = { ...fallback };
      if (!accessToken) return out;
      try {
        const res = await fetch(`https://api.linkedin.com/v2/ugcPosts/${encodeURIComponent(urn)}`, {
          headers,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            statistics?: {
              totalShareStatistics?: {
                shareCount?: number;
                commentCount?: number;
                likeCount?: number;
                impressionCount?: number;
              };
            };
          };
          const st = data.statistics?.totalShareStatistics;
          if (st) {
            if (typeof st.likeCount === 'number') out.likesCount = st.likeCount;
            if (typeof st.commentCount === 'number') out.commentsCount = st.commentCount;
            if (typeof st.shareCount === 'number') out.sharesCount = st.shareCount;
            if (typeof st.impressionCount === 'number') out.viewCount = st.impressionCount;
          }
        }
      } catch {
        // Best-effort fallback to stored metrics.
      }
      return out;
    };

    // 2) Live author posts (partner read scope). 403 => DB fallback below.
    let liveListDenied = false;
    if (accessToken && providerId) {
      try {
        const listRes = await fetch(
          `https://api.linkedin.com/v2/ugcPosts?q=authors&authors=List(${encodeURIComponent(personUrn)})&count=30`,
          { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (!listRes.ok) liveListDenied = true;
        if (listRes.ok) {
          const listData = (await listRes.json()) as {
            elements?: Array<{
              id?: string;
              createdTime?: number;
              lastModifiedTime?: number;
              specificContent?: Record<string, { shareCommentary?: { text?: string } }>;
            }>;
          };
          const elements = listData.elements ?? [];
          if (elements.length > 0) {
            feed.posts = await Promise.all(
              elements.map(async (el) => {
                const text =
                  el.specificContent?.['com.linkedin.ugc.ShareContent']?.shareCommentary?.text ??
                  '';
                const stats = await enrich(el.id ?? '', {
                  likesCount: null,
                  commentsCount: null,
                  sharesCount: null,
                  viewCount: null,
                });
                const ts = el.createdTime ?? el.lastModifiedTime;
                return {
                  externalId: el.id ?? '',
                  title: null,
                  contentPreview: this.buildPreview(text || 'LinkedIn post', null),
                  contentFull: text.slice(0, 8000),
                  externalUrl: null,
                  publishedAt: ts ? new Date(ts).toISOString() : fetchedAt,
                  mediaType: 'POST' as PlatformMediaType,
                  thumbnailUrl: null,
                  likesCount: stats.likesCount,
                  commentsCount: stats.commentsCount,
                  sharesCount: stats.sharesCount,
                  savesCount: null,
                  viewCount: stats.viewCount,
                  metricReach: null,
                  durationSec: null,
                } satisfies PlatformLivePost;
              }),
            );
            return feed;
          }
        }
      } catch {
        // Fall through to DB fallback.
      }
    }

    // 2b) New REST Posts API — also partner-gated, but cheap to try; some apps
    // with Member Data Portal approval can read through it.
    let restListDenied = false;
    if (accessToken && providerId && feed.posts.length === 0) {
      try {
        const restRes = await fetch(
          `https://api.linkedin.com/rest/posts?q=author&author=${encodeURIComponent(personUrn)}&count=30`,
          {
            headers: { ...headers, 'Linkedin-Version': '202401' },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          },
        );
        if (restRes.ok) {
          const restData = (await restRes.json()) as {
            elements?: Array<{ urn?: string; commentary?: string; createdAt?: number }>;
          };
          const elements = restData.elements ?? [];
          if (elements.length > 0) {
            feed.posts = await Promise.all(
              elements.map(async (el) => {
                const stats = await enrich(el.urn ?? '', {
                  likesCount: null,
                  commentsCount: null,
                  sharesCount: null,
                  viewCount: null,
                });
                return {
                  externalId: el.urn ?? '',
                  title: null,
                  contentPreview: this.buildPreview(el.commentary || 'LinkedIn post', null),
                  contentFull: (el.commentary ?? '').slice(0, 8000),
                  externalUrl: null,
                  publishedAt: el.createdAt ? new Date(el.createdAt).toISOString() : fetchedAt,
                  mediaType: 'POST' as PlatformMediaType,
                  thumbnailUrl: null,
                  likesCount: stats.likesCount,
                  commentsCount: stats.commentsCount,
                  sharesCount: stats.sharesCount,
                  savesCount: null,
                  viewCount: stats.viewCount,
                  metricReach: null,
                  durationSec: null,
                } satisfies PlatformLivePost;
              }),
            );
            return feed;
          }
          restListDenied = true;
        } else {
          restListDenied = true;
        }
      } catch {
        restListDenied = true;
      }
    }

    if (liveListDenied || restListDenied) {
      feed.fetchError =
        'LinkedIn post list needs partner approval (r_member_social) — showing live stats for Aayeshol-published posts only.';
    }

    // 3) Fallback list: our published posts, metrics still fetched live above.
    feed.posts = await Promise.all(
      linkedInDbPosts.slice(0, 30).map(async (row) => {
        const urn = row.externalPostId
          ? row.externalPostId.startsWith('urn:')
            ? row.externalPostId
            : `urn:li:share:${row.externalPostId}`
          : '';
        const stats = await enrich(urn, {
          likesCount: row.likesCount,
          commentsCount: row.commentsCount,
          sharesCount: row.sharesCount,
          viewCount: row.viewCount,
        });
        return {
          externalId: row.externalPostId ?? row.id,
          title: row.title,
          contentPreview: this.buildPreview(row.content, row.title),
          contentFull: row.content.slice(0, 8000),
          externalUrl: row.externalUrl,
          publishedAt: (row.publishAt ?? row.updatedAt).toISOString(),
          mediaType: 'POST' as PlatformMediaType,
          thumbnailUrl: null,
          likesCount: stats.likesCount,
          commentsCount: stats.commentsCount,
          sharesCount: stats.sharesCount,
          savesCount: null,
          viewCount: stats.viewCount,
          metricReach: null,
          durationSec: null,
        } satisfies PlatformLivePost;
      }),
    );

    return feed;
  }

  private async recordAndComputeFollowerDelta(
    accountId: string,
    followersCount: number | null,
    startDateStr: string,
    endDateStr: string,
    todayDateStr: string,
  ): Promise<number | null> {
    if (followersCount === null) return null;

    const historyKey = `dashboard:follower-history:${accountId}`;
    const history =
      (await this.redis.getObject<FollowerHistoryMap>(historyKey).catch(() => null)) ?? {};

    history[todayDateStr] = followersCount;

    const cutoff = this.shiftDateKey(todayDateStr, -120);
    const pruned: FollowerHistoryMap = {};
    for (const [dayKey, count] of Object.entries(history)) {
      if (dayKey >= cutoff && typeof count === 'number') {
        pruned[dayKey] = count;
      }
    }
    await this.redis.setObject(historyKey, pruned, FOLLOWER_HISTORY_TTL_SECONDS).catch(() => {});

    const candidateDates = Object.keys(pruned)
      .filter((d) => d >= startDateStr && d <= endDateStr && d < todayDateStr)
      .sort();

    if (candidateDates.length === 0) return null;

    const baselineCount = pruned[candidateDates[0]];
    return typeof baselineCount === 'number' ? followersCount - baselineCount : null;
  }

  private toRankedPost(
    post: PlatformLivePost,
    platform: AITargetPlatform,
    dbPostId: string | null,
    syncedAt: string | null,
    rank: number,
  ): RankedPostItem {
    const likes = post.likesCount ?? 0;
    const comments = post.commentsCount ?? 0;
    const shares = post.sharesCount ?? 0;
    const saves = post.savesCount ?? 0;
    const views = post.viewCount ?? post.metricReach ?? 0;
    const rawScore = likes + comments * 2 + shares * 3 + saves * 2 + views * 0.1;

    return {
      rank,
      id: post.externalId,
      dbPostId,
      platform,
      title: post.title,
      contentPreview: post.contentPreview,
      content: post.contentFull || post.contentPreview,
      externalUrl: post.externalUrl,
      publishAt: post.publishedAt,
      mediaType: post.mediaType,
      thumbnailUrl: post.thumbnailUrl,
      likesCount: post.likesCount,
      commentsCount: post.commentsCount,
      sharesCount: post.sharesCount,
      savesCount: post.savesCount,
      viewCount: post.viewCount ?? post.metricReach,
      engagementScore: Math.round(rawScore * 10) / 10,
      analyticsSyncedAt: syncedAt,
    };
  }

  private sortRankedPosts(items: RankedPostItem[]): RankedPostItem[] {
    return [...items].sort((a, b) => {
      if (b.engagementScore !== a.engagementScore) {
        return b.engagementScore - a.engagementScore;
      }
      const likesDiff = (b.likesCount ?? 0) - (a.likesCount ?? 0);
      if (likesDiff !== 0) return likesDiff;
      const viewsDiff = (b.viewCount ?? 0) - (a.viewCount ?? 0);
      if (viewsDiff !== 0) return viewsDiff;
      return new Date(b.publishAt ?? 0).getTime() - new Date(a.publishAt ?? 0).getTime();
    });
  }

  private buildPreview(htmlOrText: string, title: string | null): string {
    const plain = htmlOrText
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
    const chosen = plain || title?.trim() || 'Published post';
    return chosen.length > 140 ? `${chosen.slice(0, 137)}...` : chosen;
  }

  private resolveSafeTimezone(timezone?: string): string {
    const candidate = timezone?.trim() || 'UTC';
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      return 'UTC';
    }
  }

  private formatDateInTimezone(date: Date, timezone: string): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const month = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
  }

  private shiftDateKey(dateKey: string, deltaDays: number): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
    return dt.toISOString().slice(0, 10);
  }

  private resolveDateWindow(
    range: PlatformReportRange,
    customStart?: string,
    customEnd?: string,
    timezone = 'UTC',
  ): {
    startDate: string;
    endDate: string;
    todayDateStr: string;
    windowStartUtc: Date;
    windowEndUtc: Date;
  } {
    const now = new Date();
    const todayDateStr = this.formatDateInTimezone(now, timezone);

    let startDate: string;
    let endDate: string;

    if (range === 'custom') {
      if (!customStart || !customEnd) {
        throw new BadRequestException(
          'startDate and endDate are required when range is set to custom.',
        );
      }
      if (customStart > customEnd) {
        throw new BadRequestException('startDate must be before or equal to endDate.');
      }
      const startMs = Date.parse(`${customStart}T00:00:00.000Z`);
      const endMs = Date.parse(`${customEnd}T00:00:00.000Z`);
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
        throw new BadRequestException('Invalid custom date range.');
      }
      const spanDays = Math.round((endMs - startMs) / 86_400_000) + 1;
      if (spanDays > MAX_CUSTOM_RANGE_DAYS) {
        throw new BadRequestException(
          `Custom date range cannot exceed ${MAX_CUSTOM_RANGE_DAYS} days.`,
        );
      }
      startDate = customStart;
      endDate = customEnd;
    } else {
      const days = RANGE_DAYS[range];
      endDate = todayDateStr;
      startDate = this.shiftDateKey(todayDateStr, -(days - 1));
    }

    const windowStartUtc = new Date(`${startDate}T00:00:00.000Z`);
    windowStartUtc.setUTCHours(windowStartUtc.getUTCHours() - 14);
    const windowEndUtc = new Date(`${endDate}T23:59:59.999Z`);
    windowEndUtc.setUTCHours(windowEndUtc.getUTCHours() + 14);

    return {
      startDate,
      endDate,
      todayDateStr,
      windowStartUtc,
      windowEndUtc,
    };
  }

  private emptyInsightsDetail(scopeNotice: string | null): PlatformInsightsDetail {
    return {
      views: null,
      profileVisits: null,
      followersReachedPct: null,
      nonFollowersReachedPct: null,
      watchTimeMinutes: null,
      avgViewDurationSec: null,
      avgContentDurationSec: null,
      subscribersGained: null,
      subscribersLost: null,
      searchAppearances: null,
      engagementRatePct: null,
      scopeNotice,
      savesTotal: null,
      sharesTotal: null,
      commentsTotal: null,
      reactionsTotal: null,
      channelViewsTotal: null,
      channelVideoCount: null,
      mediaCountTotal: null,
      storyCount: null,
      storyReach: null,
      storyViews: null,
      mediaBreakdown: [],
      dailySeries: [],
      audienceDeltaSource: 'unavailable',
    };
  }

  private sumNullable(values: Array<number | null>): number | null {
    let total: number | null = null;
    for (const v of values) {
      if (typeof v === 'number' && Number.isFinite(v)) total = (total ?? 0) + v;
    }
    return total;
  }

  private buildMediaBreakdown(posts: PlatformLivePost[]): PlatformMediaBreakdownItem[] {
    const byType = new Map<PlatformMediaType, PlatformMediaBreakdownItem>();
    for (const post of posts) {
      const type = post.mediaType ?? 'POST';
      const item =
        byType.get(type) ??
        ({
          mediaType: type,
          label: MEDIA_TYPE_LABELS[type],
          count: 0,
          likes: 0,
          comments: 0,
          shares: 0,
          saves: 0,
          views: 0,
        } satisfies PlatformMediaBreakdownItem);
      item.count += 1;
      item.likes += post.likesCount ?? 0;
      item.comments += post.commentsCount ?? 0;
      item.shares += post.sharesCount ?? 0;
      item.saves += post.savesCount ?? 0;
      item.views += post.viewCount ?? post.metricReach ?? 0;
      byType.set(type, item);
    }
    return [...byType.values()].sort((a, b) => b.count - a.count);
  }

  /**
   * Day-wise series from live posts in the window; weekly buckets for long
   * ranges (>120 days). Audience gained/lost points come from the platform
   * (YouTube Analytics `dimensions=day`); audience totals are only the current
   * live count on the final bucket (platforms expose no historical totals).
   */
  private buildDailySeries(
    posts: PlatformLivePost[],
    timezone: string,
    startDate: string,
    endDate: string,
    platformPoints: PlatformDailyPoint[],
    currentAudience: number | null,
    windowNetAudienceDelta: number | null,
  ): PlatformDailyPoint[] {
    const spanDays =
      Math.round(
        (Date.parse(`${endDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) /
          86_400_000,
      ) + 1;
    const bucketDays = spanDays > 120 ? 7 : 1;
    const bucketOf = (dateKey: string): string => {
      if (bucketDays === 1) return dateKey;
      const offset = Math.round(
        (Date.parse(`${dateKey}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) /
          86_400_000,
      );
      return this.shiftDateKey(startDate, Math.floor(offset / bucketDays) * bucketDays);
    };

    const buckets = new Map<string, PlatformDailyPoint>();
    const ensure = (dateKey: string): PlatformDailyPoint => {
      const existing = buckets.get(dateKey);
      if (existing) return existing;
      const point: PlatformDailyPoint = {
        date: dateKey,
        posts: 0,
        engagement: 0,
        views: 0,
        audienceCount: null,
        audienceGained: null,
        audienceLost: null,
      };
      buckets.set(dateKey, point);
      return point;
    };

    for (const post of posts) {
      const pubDate = new Date(post.publishedAt);
      if (Number.isNaN(pubDate.getTime())) continue;
      const point = ensure(bucketOf(this.formatDateInTimezone(pubDate, timezone)));
      point.posts += 1;
      point.engagement +=
        (post.likesCount ?? 0) +
        (post.commentsCount ?? 0) +
        (post.sharesCount ?? 0) +
        (post.savesCount ?? 0);
      point.views += post.viewCount ?? post.metricReach ?? 0;
    }

    for (const platformPoint of platformPoints ?? []) {
      const point = ensure(bucketOf(platformPoint.date));
      if ((platformPoint.views ?? 0) > 0) point.views = platformPoint.views ?? point.views;
      if (platformPoint.audienceGained !== null)
        point.audienceGained = (point.audienceGained ?? 0) + platformPoint.audienceGained;
      if (platformPoint.audienceLost !== null)
        point.audienceLost = (point.audienceLost ?? 0) + platformPoint.audienceLost;
    }

    const sorted = [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length > 0 && currentAudience !== null) {
      sorted[sorted.length - 1]!.audienceCount = currentAudience;
      if (windowNetAudienceDelta !== null) {
        sorted[0]!.audienceCount = currentAudience - windowNetAudienceDelta;
      }
    }
    return sorted;
  }

  private async getAccountInsightsDetail(
    accountId: string,
    provider: Platform,
    startDate: string,
    endDate: string,
    forceRefresh: boolean,
  ): Promise<PlatformInsightsDetail> {
    if (provider === Platform.LINKEDIN) {
      // No extra notice here — the feed-level notices (partner post list /
      // connections scope) already explain the limits without stacking.
      return this.emptyInsightsDetail(null);
    }

    if (provider !== Platform.YOUTUBE && provider !== Platform.INSTAGRAM) {
      return this.emptyInsightsDetail(null);
    }

    const cacheKey = `dashboard:insights:v2:${accountId}:${startDate}:${endDate}`;
    if (!forceRefresh) {
      const cached = await this.redis.getObject<PlatformInsightsDetail>(cacheKey).catch(() => null);
      if (cached && typeof cached === 'object') {
        return { ...this.emptyInsightsDetail(null), ...cached };
      }
    }

    const detail =
      provider === Platform.YOUTUBE
        ? await this.fetchYouTubeAnalytics(accountId, startDate, endDate)
        : await this.fetchInstagramInsights(accountId, startDate, endDate);

    await this.redis.setObject(cacheKey, detail, PLATFORM_FEED_CACHE_TTL_SECONDS).catch(() => {});

    return detail;
  }

  private async fetchYouTubeAnalytics(
    accountId: string,
    startDate: string,
    endDate: string,
  ): Promise<PlatformInsightsDetail> {
    try {
      const { accessToken } = await this.socialService.getDecryptedTokens(accountId);
      const url = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
      url.searchParams.set('ids', 'channel==MINE');
      url.searchParams.set('startDate', startDate);
      url.searchParams.set('endDate', endDate);
      url.searchParams.set(
        'metrics',
        'views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost',
      );

      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (!res.ok) {
        let notice: string | null = null;
        try {
          const errJson = (await res.json()) as {
            error?: {
              message?: string;
              errors?: Array<{ reason?: string; message?: string }>;
            };
          };
          const reason = errJson.error?.errors?.[0]?.reason ?? '';
          const msg = `${errJson.error?.message ?? ''} ${errJson.error?.errors?.[0]?.message ?? ''}`;
          if (/has not been used in application/i.test(msg)) {
            notice =
              'YouTube Analytics API is not enabled in your Google Cloud project — enable "YouTube Analytics API" in Google Cloud Console (APIs & Services → Library), then press Sync Metrics.';
          } else if (/quota/i.test(msg) || /quota/i.test(reason)) {
            notice = 'YouTube Analytics quota limit reached for today — press Sync Metrics later.';
          } else if (
            res.status === 401 ||
            /insufficient/i.test(msg) ||
            reason === 'insufficientPermissions'
          ) {
            notice =
              'Watch Time, Avg View Duration & subscriber history need the yt-analytics.readonly scope — reconnect YouTube in Integrations to grant it.';
          } else if (res.status === 403) {
            notice =
              'YouTube Analytics access denied (403) — reconnect YouTube in Integrations; if it persists, enable the YouTube Analytics API in your Google Cloud project.';
          }
        } catch {
          if (res.status === 401 || res.status === 403) {
            notice =
              'Watch Time, Avg View Duration & subscriber history need the yt-analytics.readonly scope — reconnect YouTube in Integrations to grant it.';
          }
        }
        return this.emptyInsightsDetail(notice);
      }

      const data = (await res.json()) as {
        rows?: Array<Array<number | string>>;
      };
      const row = data.rows?.[0];
      if (!row) {
        return this.emptyInsightsDetail(null);
      }

      const numOrNull = (val: number | string | undefined): number | null => {
        if (val === undefined) return null;
        const n = Number(val);
        return Number.isFinite(n) ? n : null;
      };

      // Day series from the platform itself (real daily views + subscriber
      // gained/lost for any requested range — no DB/cache dependency).
      const dailySeries: PlatformDailyPoint[] = [];
      try {
        const dayUrl = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
        dayUrl.searchParams.set('ids', 'channel==MINE');
        dayUrl.searchParams.set('startDate', startDate);
        dayUrl.searchParams.set('endDate', endDate);
        dayUrl.searchParams.set(
          'metrics',
          'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
        );
        dayUrl.searchParams.set('dimensions', 'day');
        dayUrl.searchParams.set('sort', 'day');
        const dayRes = await fetch(dayUrl.toString(), {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (dayRes.ok) {
          const dayData = (await dayRes.json()) as { rows?: Array<Array<number | string>> };
          for (const r of dayData.rows ?? []) {
            dailySeries.push({
              date: String(r[0] ?? ''),
              posts: 0,
              engagement: 0,
              views: numOrNull(r[1]) ?? 0,
              audienceCount: null,
              audienceGained: numOrNull(r[3]),
              audienceLost: numOrNull(r[4]),
            });
          }
        }
      } catch {
        // Totals above still apply; series stays posts-based.
      }

      return {
        ...this.emptyInsightsDetail(null),
        views: numOrNull(row[0]),
        watchTimeMinutes: numOrNull(row[1]),
        avgViewDurationSec: numOrNull(row[2]),
        subscribersGained: numOrNull(row[3]),
        subscribersLost: numOrNull(row[4]),
        dailySeries,
        audienceDeltaSource: 'platform',
      };
    } catch {
      return this.emptyInsightsDetail(null);
    }
  }

  private async fetchInstagramInsights(
    accountId: string,
    startDate: string,
    endDate: string,
  ): Promise<PlatformInsightsDetail> {
    try {
      const { accessToken } = await this.socialService.getDecryptedTokens(accountId);
      // Instagram /me/insights supports max ~30d window per request; clamp since to max 30d before endDate
      const endSec = Math.floor(Date.parse(`${endDate}T23:59:59.000Z`) / 1000);
      const minSince = endSec - 30 * 86_400;
      const requestedSince = Math.floor(Date.parse(`${startDate}T00:00:00.000Z`) / 1000);
      const sinceSec = Math.max(requestedSince, minSince);

      const [accountRes, followTypeRes] = await Promise.all([
        fetch(
          `https://graph.instagram.com/me/insights?metric=reach,profile_views,views&period=day&since=${sinceSec}&until=${endSec}&access_token=${encodeURIComponent(accessToken)}`,
          { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        ),
        fetch(
          `https://graph.instagram.com/me/insights?metric=reach&metric_type=total_value&breakdown=follow_type&since=${sinceSec}&until=${endSec}&access_token=${encodeURIComponent(accessToken)}`,
          { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        ),
      ]);

      if (accountRes.status === 400 || accountRes.status === 401 || accountRes.status === 403) {
        return this.emptyInsightsDetail(
          'Reconnect Instagram in Integrations to grant Insights access (Views, Profile Visits & Follower Reach).',
        );
      }

      let views: number | null = null;
      let profileVisits: number | null = null;
      let followersReachedPct: number | null = null;
      let nonFollowersReachedPct: number | null = null;

      if (accountRes.ok) {
        const accountData = (await accountRes.json()) as {
          data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
        };
        for (const metric of accountData.data ?? []) {
          const sum = (metric.values ?? []).reduce(
            (acc, v) => acc + (typeof v.value === 'number' ? v.value : 0),
            0,
          );
          if (metric.name === 'views') views = sum;
          if (metric.name === 'profile_views') profileVisits = sum;
          if (metric.name === 'reach' && views === null) views = sum;
        }
      }

      if (followTypeRes.ok) {
        const ftData = (await followTypeRes.json()) as {
          data?: Array<{
            total_value?: {
              breakdowns?: Array<{
                results?: Array<{ dimension_values?: string[]; value?: number }>;
              }>;
            };
          }>;
        };
        const results = ftData.data?.[0]?.total_value?.breakdowns?.[0]?.results ?? [];
        let followerReach = 0;
        let nonFollowerReach = 0;
        for (const item of results) {
          const dim = item.dimension_values?.[0]?.toUpperCase();
          const val = typeof item.value === 'number' ? item.value : 0;
          if (dim === 'FOLLOWER') followerReach += val;
          if (dim === 'NON_FOLLOWER') nonFollowerReach += val;
        }
        const total = followerReach + nonFollowerReach;
        if (total > 0) {
          followersReachedPct = Math.round((followerReach / total) * 100);
          nonFollowersReachedPct = 100 - followersReachedPct;
        }
      }

      return {
        ...this.emptyInsightsDetail(null),
        views,
        profileVisits,
        followersReachedPct,
        nonFollowersReachedPct,
      };
    } catch {
      return this.emptyInsightsDetail(null);
    }
  }

  private buildActionableInsights(
    platforms: PlatformAccountReport[],
    topPosts: RankedPostItem[],
  ): ActionableInsight[] {
    const result: ActionableInsight[] = [];

    const winner = topPosts[0];
    if (winner) {
      result.push({
        id: 'top-winner',
        type: 'winner',
        platform: winner.platform,
        title: `Replicate your #1 ${winner.platform.toUpperCase()} hook`,
        detail: `"${winner.contentPreview.slice(0, 72)}${winner.contentPreview.length > 72 ? '...' : ''}" scored ${winner.engagementScore.toFixed(1)} pts. Generate a fresh variation in AI Studio.`,
        metricLabel: `${winner.engagementScore.toFixed(1)} score`,
        ctaLabel: 'Remix in AI Studio',
        ctaHref: winner.dbPostId
          ? `/dashboard/ai-studio?postId=${encodeURIComponent(winner.dbPostId)}`
          : '/dashboard/ai-studio',
      });
    }

    const activeWithAvg = platforms
      .filter((p) => p.connected && !p.comingSoon && (p.avgEngagementPerPost ?? 0) > 0)
      .sort((a, b) => (b.avgEngagementPerPost ?? 0) - (a.avgEngagementPerPost ?? 0));

    if (activeWithAvg.length >= 2) {
      const best = activeWithAvg[0]!;
      const second = activeWithAvg[1]!;
      const ratio = (
        best.avgEngagementPerPost! / Math.max(0.1, second.avgEngagementPerPost!)
      ).toFixed(1);
      result.push({
        id: 'channel-efficiency',
        type: 'opportunity',
        platform: best.platform,
        title: `${best.platform.charAt(0).toUpperCase() + best.platform.slice(1)} leads engagement efficiency`,
        detail: `Averaging ${best.avgEngagementPerPost!.toFixed(1)} interactions/post (${ratio}× higher than ${second.platform}). Prioritize this channel for your next launch.`,
        metricLabel: `${best.avgEngagementPerPost!.toFixed(1)} avg/post`,
      });
    }

    const idleConnected = platforms.find(
      (p) => p.connected && !p.comingSoon && p.platform !== 'linkedin' && p.postsPublished === 0,
    );
    if (idleConnected) {
      result.push({
        id: `idle-${idleConnected.platform}`,
        type: 'cadence',
        platform: idleConnected.platform,
        title: `No published ${idleConnected.platform} posts in this range`,
        detail: `Your ${idleConnected.platform} account is connected but has 0 posts in this window. Schedule 2–3 posts to build consistent reach.`,
        ctaLabel: 'Create Post',
        ctaHref: '/dashboard/ai-studio',
      });
    }

    const needsReconnect = platforms.find(
      (p) =>
        p.connected &&
        (p.platform === 'youtube' || p.platform === 'instagram') &&
        p.insights.scopeNotice,
    );
    if (needsReconnect) {
      result.push({
        id: `scope-${needsReconnect.platform}`,
        type: 'permission',
        platform: needsReconnect.platform,
        title: `Unlock deeper ${needsReconnect.platform} analytics`,
        detail: needsReconnect.insights.scopeNotice!,
        ctaLabel: 'Reconnect',
        ctaHref: '/dashboard/integrations',
      });
    }

    return result.slice(0, 4);
  }
}
