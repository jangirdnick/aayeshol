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
          this.logger.warn(
            `Analytics sync failed for post ${post.id} (${post.platform}): ${err instanceof Error ? err.message : String(err)}`,
          );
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
    };
    if (platform === Platform.YOUTUBE) {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(externalPostId)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      );
      if (!res.ok) throw new Error(`YouTube statistics HTTP ${res.status}`);
      const data = (await res.json()) as { items?: Array<{ statistics?: Record<string, string> }> };
      const stats = data.items?.[0]?.statistics;
      if (!stats) return empty;
      const num = (v?: string) => (v !== undefined ? Number(v) : null);
      return {
        viewCount: num(stats.viewCount),
        likesCount: num(stats.likeCount),
        commentsCount: num(stats.commentCount),
        sharesCount: null,
      };
    }
    if (platform === Platform.INSTAGRAM) {
      const mediaId = externalPostId.split(':').pop() ?? externalPostId;
      const res = await fetch(
        `https://graph.instagram.com/${encodeURIComponent(mediaId)}?fields=like_count,comments_count&access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (!res.ok) throw new Error(`Instagram media HTTP ${res.status}`);
      const data = (await res.json()) as { like_count?: number; comments_count?: number };
      return {
        likesCount: data.like_count ?? null,
        commentsCount: data.comments_count ?? null,
        sharesCount: null,
        viewCount: null,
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
          totalShareStatistics?: { shareCount?: number; commentCount?: number; likeCount?: number };
        };
      };
      const st = data.statistics?.totalShareStatistics;
      return {
        sharesCount: st?.shareCount ?? null,
        commentsCount: st?.commentCount ?? null,
        likesCount: st?.likeCount ?? null,
        viewCount: null,
      };
    }
    return empty;
  }
}
