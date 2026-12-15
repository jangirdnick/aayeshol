import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SocialService } from '../social/social.service.js';
import { Platform, PostStatus } from '../generated/prisma/enums.js';

const DAY_MS = 24 * 3600_000;
const FETCH_TIMEOUT_MS = 10_000;

interface Metrics {
  likesCount: number | null;
  commentsCount: number | null;
  sharesCount: number | null;
  viewCount: number | null;
  savesCount: number | null;
  mediaType: string | null;
}

/** Parse an ISO-8601 duration (PT1M30S / PT45S / PT2H) into seconds. */
function parseIsoDurationSeconds(value?: string): number | null {
  if (!value) return null;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(value);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

function normalizeInstagramMediaType(mediaType?: string, mediaProductType?: string): string | null {
  const product = mediaProductType?.toUpperCase();
  if (product === 'REELS' || product === 'REEL') return 'REEL';
  if (product === 'STORY' || product === 'STORIES') return 'STORY';
  if (product === 'CAROUSEL_ALBUM' || product === 'CAROUSEL') return 'CAROUSEL_ALBUM';
  if (product === 'CLIPS' || product === 'VIDEO') return 'VIDEO';
  switch (mediaType?.toUpperCase()) {
    case 'VIDEO':
      return 'VIDEO';
    case 'CAROUSEL_ALBUM':
      return 'CAROUSEL_ALBUM';
    case 'IMAGE':
      return 'IMAGE';
    default:
      return product ?? mediaType?.toUpperCase() ?? null;
  }
}

/**
 * T4: Post-publish analytics sync.
 *
 * Daily background sweep (plus on-demand manual sync) refreshes engagement
 * metrics for PUBLISHED posts that have an external ID:
 * - YouTube: videos.statistics (views/likes/comments)
 * - Instagram: media insights fields (likes/comments)
 * - LinkedIn: ugcPosts statistics (best-effort; nulls when unavailable)
 * X is skipped (platform not in use). Failures per post are logged and never
 * fail the sweep.
 */
@Injectable()
export class AnalyticsSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AnalyticsSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly socialService: SocialService,
  ) {}

  onModuleInit(): void {
    this.initialTimer = setTimeout(() => void this.syncAllUsers(), 120_000);
    this.initialTimer.unref();
    this.timer = setInterval(() => void this.syncAllUsers(), DAY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.initialTimer) clearTimeout(this.initialTimer);
    if (this.timer) clearInterval(this.timer);
  }

  async syncAllUsers(): Promise<{ synced: number; failed: number }> {
    if (this.running) return { synced: 0, failed: 0 };
    this.running = true;
    let synced = 0;
    let failed = 0;
    try {
      const since = new Date(Date.now() - 30 * DAY_MS);
      const posts = await this.prisma.socialPost.findMany({
        where: {
          status: PostStatus.PUBLISHED,
          externalPostId: { not: null },
          platform: { in: [Platform.YOUTUBE, Platform.INSTAGRAM, Platform.LINKEDIN] },
          OR: [
            { analyticsSyncedAt: null },
            { analyticsSyncedAt: { lt: new Date(Date.now() - 3600_000) } },
          ],
          publishAt: { gte: since },
        },
        select: { id: true, platform: true, externalPostId: true, accountId: true },
        take: 200,
      });
      for (const post of posts) {
        try {
          const metrics = await this.fetchMetrics(
            post.platform,
            post.accountId,
            post.externalPostId ?? '',
          );
          await this.prisma.socialPost.update({
            where: { id: post.id },
            data: { ...metrics, analyticsSyncedAt: new Date() },
          });
          synced++;
        } catch (err: unknown) {
          failed++;
          const msg = err instanceof Error ? err.message : String(err);
          const isPermanentNotFound =
            /HTTP (400|404)/.test(msg) &&
            /does not exist|unsupported get request|IGApiException/i.test(msg);

          if (isPermanentNotFound) {
            // Mark synced so deleted/inaccessible IG posts are not retried on every sweep
            await this.prisma.socialPost
              .update({ where: { id: post.id }, data: { analyticsSyncedAt: new Date() } })
              .catch(() => {});
            this.logger.debug(
              `Skipping deleted/inaccessible ${post.platform} post ${post.id}: ${msg}`,
            );
          } else {
            this.logger.warn(
              `Analytics sync failed for post ${post.id} (${post.platform}): ${msg}`,
            );
          }
        }
      }
    } finally {
      this.running = false;
    }
    if (synced || failed)
      this.logger.log(`Analytics sweep done: synced=${synced} failed=${failed}`);
    return { synced, failed };
  }

  async syncUserAnalytics(userId: string): Promise<{ synced: number; failed: number }> {
    if (this.running) return { synced: 0, failed: 0 };
    this.running = true;
    let synced = 0;
    let failed = 0;
    try {
      const posts = await this.prisma.socialPost.findMany({
        where: { userId, status: PostStatus.PUBLISHED, externalPostId: { not: null } },
        select: { id: true, platform: true, externalPostId: true, accountId: true },
        orderBy: { publishAt: 'desc' },
        take: 100,
      });
      for (const post of posts) {
        try {
          const metrics = await this.fetchMetrics(
            post.platform,
            post.accountId,
            post.externalPostId ?? '',
          );
          await this.prisma.socialPost.update({
            where: { id: post.id },
            data: { ...metrics, analyticsSyncedAt: new Date() },
          });
          synced++;
        } catch {
          failed++;
        }
      }
    } finally {
      this.running = false;
    }
    return { synced, failed };
  }

  private async fetchMetrics(
    platform: Platform,
    accountId: string,
    externalPostId: string,
  ): Promise<Metrics> {
    const { accessToken } = await this.socialService.getDecryptedTokens(accountId);
    const empty: Metrics = {
      likesCount: null,
      commentsCount: null,
      sharesCount: null,
      viewCount: null,
      savesCount: null,
      mediaType: null,
    };
    if (platform === Platform.YOUTUBE) {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails,snippet&id=${encodeURIComponent(externalPostId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      );
      if (!res.ok) throw new Error(`YouTube statistics HTTP ${res.status}`);
      const data = (await res.json()) as {
        items?: Array<{
          statistics?: Record<string, string>;
          contentDetails?: { duration?: string };
          snippet?: { title?: string };
        }>;
      };
      const item = data.items?.[0];
      const stats = item?.statistics;
      if (!stats) return empty;
      const num = (v?: string) => (v !== undefined ? Number(v) : null);
      const durationSec = parseIsoDurationSeconds(item?.contentDetails?.duration);
      const isShort =
        (durationSec !== null && durationSec <= 60) ||
        /#shorts\b/i.test(item?.snippet?.title ?? '');
      return {
        viewCount: num(stats.viewCount),
        likesCount: num(stats.likeCount),
        commentsCount: num(stats.commentCount),
        sharesCount: null,
        savesCount: null,
        mediaType: isShort ? 'SHORT' : 'VIDEO_POST',
      };
    }
    if (platform === Platform.INSTAGRAM) {
      const mediaId = externalPostId.split(':').pop() ?? externalPostId;
      const res = await fetch(
        `https://graph.instagram.com/${encodeURIComponent(mediaId)}?fields=like_count,comments_count,media_type,media_product_type&access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(
          `Instagram media HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
        );
      }
      const data = (await res.json()) as {
        like_count?: number;
        comments_count?: number;
        media_type?: string;
        media_product_type?: string;
      };
      // Per-media insights: reach/views/shares/saves. `views` is only valid
      // for VIDEO/REELS — sending it for photos makes Graph return HTTP 400,
      // so pick the metric set by media type and retry reduced on failure.
      let sharesCount: number | null = null;
      let savesCount: number | null = null;
      let viewCount: number | null = null;
      const mediaType = normalizeInstagramMediaType(data.media_type, data.media_product_type);
      const metricSets =
        mediaType === 'VIDEO' || mediaType === 'REEL'
          ? ['reach,likes,comments,shares,saved,views', 'reach,likes,comments']
          : ['reach,likes,comments,shares,saved', 'reach,likes,comments'];
      let insightsLastStatus: number | null = null;
      for (const metrics of metricSets) {
        try {
          const insightsRes = await fetch(
            `https://graph.instagram.com/${encodeURIComponent(mediaId)}/insights?metric=${metrics}&access_token=${encodeURIComponent(accessToken)}`,
            { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
          );
          if (!insightsRes.ok) {
            insightsLastStatus = insightsRes.status;
            continue;
          }
          const insights = (await insightsRes.json()) as {
            data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
          };
          for (const metric of insights.data ?? []) {
            const value = metric.values?.[0]?.value;
            if (typeof value !== 'number') continue;
            if (metric.name === 'shares') sharesCount = value;
            else if (metric.name === 'saved') savesCount = value;
            else if (metric.name === 'views') viewCount = value;
            else if (metric.name === 'reach' && viewCount === null && mediaType === 'VIDEO')
              viewCount = value;
          }
          break;
        } catch {
          // Try the reduced metric set / give up best-effort.
        }
      }
      if (
        insightsLastStatus !== null &&
        sharesCount === null &&
        savesCount === null &&
        viewCount === null
      ) {
        this.logger.debug(
          `IG insights unavailable for media ${mediaId} (HTTP ${insightsLastStatus})`,
        );
      }
      return {
        likesCount: data.like_count ?? null,
        commentsCount: data.comments_count ?? null,
        sharesCount,
        viewCount,
        savesCount,
        mediaType,
      };
    }
    if (platform === Platform.LINKEDIN) {
      const urn = externalPostId.startsWith('urn:')
        ? externalPostId
        : `urn:li:share:${externalPostId}`;
      const res = await fetch(`https://api.linkedin.com/v2/ugcPosts/${encodeURIComponent(urn)}`, {
        headers: { Authorization: `Bearer ${accessToken}`, 'X-Restli-Protocol-Version': '2.0.0' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) return empty;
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
      return {
        sharesCount: st?.shareCount ?? null,
        commentsCount: st?.commentCount ?? null,
        likesCount: st?.likeCount ?? null,
        viewCount: st?.impressionCount ?? null,
        savesCount: null,
        mediaType: 'POST',
      };
    }
    return empty;
  }
}
