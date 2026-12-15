import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  AITargetPlatform,
  CalendarDayPostsResponse,
  CalendarDaySummary,
  CalendarOverviewResponse,
  CalendarStatusCounts,
  DashboardDailyActivityPoint,
  DashboardHeatmapDay,
  DashboardHourlyBucket,
  DashboardPlatformBreakdown,
  DashboardSummaryResponse,
  PlatformCalendarStats,
  PostThreadDetailResponse,
  PublishItemResult,
  PublishPostItemPayload,
  PublishPostsResponse,
  SocialPostSummary,
  AiStudioContext,
} from '@aayeshol/types';
import type { Queue } from 'bullmq';
import { AI_PLATFORM_TO_PRISMA, PRISMA_TO_AI_PLATFORM } from '../drafts/drafts.constants.js';
import { Platform, PostStatus } from '../generated/prisma/enums.js';
import type { SocialPost } from '../generated/prisma/client.js';
import { MailService } from '../infrastructure/mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  IMMEDIATE_PUBLISH_THRESHOLD_MS,
  SOCIAL_PUBLISH_JOB_NAME,
  SOCIAL_PUBLISHING_QUEUE,
  type ScheduledPostJobData,
} from './posts.constants.js';
import type { PublishPostsDto } from './dto/publish.dto.js';
import type {
  CalendarDayQueryDto,
  CalendarOverviewQueryDto,
  DashboardSummaryQueryDto,
  UpdatePostDto,
} from './dto/calendar.dto.js';
import { InstagramPublisherService } from './publishers/instagram.publisher.js';
import { LinkedInPublisherService } from './publishers/linkedin.publisher.js';
import type { SocialPlatformPublisher } from './publishers/publisher.interface.js';
import { XPublisherService } from './publishers/x.publisher.js';
import { YoutubePublisherService } from './publishers/youtube.publisher.js';
import { formatQuillHtmlForSocial } from './utils/rich-text-formatter.util.js';

interface ConnectedAccountRef {
  id: string;
  provider: Platform;
  providerId: string;
}

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);
  private readonly inFlightItemKeys = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly xPublisher: XPublisherService,
    private readonly linkedInPublisher: LinkedInPublisherService,
    private readonly instagramPublisher: InstagramPublisherService,
    private readonly youtubePublisher: YoutubePublisherService,
    @InjectQueue(SOCIAL_PUBLISHING_QUEUE)
    private readonly publishQueue: Queue<ScheduledPostJobData>,
  ) {}

  private getPublisherForPlatform(platform: Platform): SocialPlatformPublisher {
    switch (platform) {
      case Platform.X_TWITTER:
        return this.xPublisher;
      case Platform.LINKEDIN:
        return this.linkedInPublisher;
      case Platform.INSTAGRAM:
        return this.instagramPublisher;
      case Platform.YOUTUBE:
        return this.youtubePublisher;
      default:
        throw new BadRequestException(`Unsupported publishing platform: ${platform}`);
    }
  }

  private async resolveConnectedAccounts(
    userId: string,
    platforms: AITargetPlatform[],
  ): Promise<Map<Platform, ConnectedAccountRef>> {
    const prismaPlatforms = [...new Set(platforms.map((p) => AI_PLATFORM_TO_PRISMA[p]))];
    const accounts = await this.prisma.socialAccount.findMany({
      where: { userId, provider: { in: prismaPlatforms } },
      select: { id: true, provider: true, providerId: true },
    });

    const map = new Map<Platform, ConnectedAccountRef>();
    for (const acc of accounts) {
      if (!map.has(acc.provider)) {
        map.set(acc.provider, acc);
      }
    }

    const missing = platforms.filter((p) => !map.has(AI_PLATFORM_TO_PRISMA[p]));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Connect your ${missing.join(', ')} account(s) in Integrations before publishing.`,
      );
    }

    return map;
  }

  private parseScheduledDate(raw?: string): Date | null {
    if (!raw || !raw.trim()) return null;
    const parsed = new Date(raw.trim());
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid scheduledAt timestamp: ${raw}`);
    }
    return parsed;
  }

  private async notifyUserOutcome(
    userId: string,
    platform: Platform,
    outcome: 'PUBLISHED' | 'FAILED',
    errorMsg?: string,
  ): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, name: true },
      });
      if (!user?.email) return;

      const subject =
        outcome === 'PUBLISHED'
          ? `Aayeshol: Your ${platform} post is live`
          : `Aayeshol: Scheduled ${platform} post failed`;

      const html =
        outcome === 'PUBLISHED'
          ? `<p>Hi ${user.name || 'Creator'},</p><p>Your post on <strong>${platform}</strong> was published successfully.</p>`
          : `<p>Hi ${user.name || 'Creator'},</p><p>Publishing to <strong>${platform}</strong> failed.</p><p>Reason: ${errorMsg ?? 'Unknown error'}</p>`;

      await this.mailService.sendEmail(user.email, subject, html);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to send post outcome email for user ${userId}: ${msg}`);
    }
  }

  private toSummary(row: SocialPost): SocialPostSummary {
    const aiPlatform = PRISMA_TO_AI_PLATFORM[row.platform] ?? 'twitter';
    return {
      id: row.id,
      platform: aiPlatform,
      title: row.title,
      content: row.content,
      mediaUrls: row.mediaUrls,
      driveFileIds: row.driveFileIds,
      status: row.status,
      publishAt: row.publishAt ? row.publishAt.toISOString() : null,
      externalPostId: row.externalPostId ?? null,
      externalUrl: row.externalUrl ?? null,
      failedReason: row.failedReason,
      threadGroupId: row.threadGroupId,
      threadOrder: row.threadOrder,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      likesCount: row.likesCount ?? null,
      commentsCount: row.commentsCount ?? null,
      sharesCount: row.sharesCount ?? null,
      viewCount: row.viewCount ?? null,
      analyticsSyncedAt: row.analyticsSyncedAt ? row.analyticsSyncedAt.toISOString() : null,
      ai_studio_context:
        ((row as { aiStudioContext?: unknown }).aiStudioContext as AiStudioContext | null) ??
        undefined,
    };
  }

  /**
   * Executes a single SocialPost publication against the connected platform adapter
   * (used both for immediate Live posts and BullMQ background worker jobs).
   */
  async executePostPublication(
    postId: string,
    userId: string,
    replyToExternalId?: string,
  ): Promise<{ externalPostId: string; externalUrl?: string }> {
    const post = await this.prisma.socialPost.findFirst({
      where: { id: postId, userId },
      include: {
        account: {
          select: { id: true, provider: true, providerId: true },
        },
      },
    });

    if (!post) {
      throw new NotFoundException(`SocialPost ${postId} not found.`);
    }

    await this.prisma.socialPost.update({
      where: { id: post.id },
      data: { status: PostStatus.PUBLISHING, failedReason: null },
    });

    try {
      const formattedText = formatQuillHtmlForSocial(post.content);
      const publisher = this.getPublisherForPlatform(post.platform);
      const output = await publisher.publish({
        userId,
        accountId: post.account.id,
        providerId: post.account.providerId,
        formattedText,
        title: post.title,
        mediaUrls: post.mediaUrls,
        driveFileIds: post.driveFileIds,
        replyToExternalId,
      });

      await this.prisma.socialPost.update({
        where: { id: post.id },
        data: {
          status: PostStatus.PUBLISHED,
          publishAt: post.publishAt ?? new Date(),
          externalPostId: output.externalPostId,
          externalUrl: output.externalUrl ?? null,
          failedReason: null,
        },
      });

      void this.notifyUserOutcome(userId, post.platform, 'PUBLISHED');
      return output;
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      await this.prisma.socialPost.update({
        where: { id: post.id },
        data: {
          status: PostStatus.FAILED,
          failedReason: reason,
        },
      });
      void this.notifyUserOutcome(userId, post.platform, 'FAILED', reason);
      throw error;
    }
  }

  private async persistOrClaimPostRecord(params: {
    userId: string;
    accountId: string;
    platform: Platform;
    item: PublishPostItemPayload;
    title: string | null;
    formattedText: string;
    mediaUrls: string[];
    driveFileIds: string[];
    scheduledDate: Date | null;
    isScheduled: boolean;
    now: number;
    threadGroupId: string;
    threadOrder: number;
  }): Promise<SocialPost> {
    const {
      userId,
      accountId,
      platform,
      item,
      title,
      formattedText,
      mediaUrls,
      driveFileIds,
      scheduledDate,
      isScheduled,
      now,
      threadGroupId,
      threadOrder,
    } = params;

    const targetStatus = isScheduled ? PostStatus.SCHEDULED : PostStatus.PUBLISHING;
    const publishAt = scheduledDate ?? new Date(now);
    const candidateId = item.id?.trim();

    return this.prisma.$transaction(async (tx) => {
      if (candidateId) {
        const existing = await tx.socialPost.findFirst({
          where: { id: candidateId, userId },
          select: { id: true, status: true, threadGroupId: true },
        });

        if (existing) {
          if (existing.status === PostStatus.PUBLISHED) {
            throw new ConflictException('This post has already been published.');
          }
          if (existing.status === PostStatus.PUBLISHING) {
            throw new ConflictException('This post is currently being published. Please wait.');
          }

          const claimed = await tx.socialPost.updateMany({
            where: {
              id: existing.id,
              userId,
              status: { in: [PostStatus.FAILED, PostStatus.DRAFT, PostStatus.SCHEDULED] },
            },
            data: {
              accountId,
              platform,
              status: targetStatus,
              title,
              content: formattedText,
              mediaUrls,
              driveFileIds,
              publishAt,
              threadGroupId: existing.threadGroupId ?? threadGroupId,
              threadOrder,
              failedReason: null,
              externalPostId: null,
              externalUrl: null,
            },
          });

          if (claimed.count === 0) {
            throw new ConflictException('This post is currently being published. Please wait.');
          }

          const updated = await tx.socialPost.findFirst({
            where: { id: existing.id, userId },
          });
          if (!updated) {
            throw new NotFoundException(`SocialPost ${existing.id} not found.`);
          }
          return updated;
        }
      }

      return tx.socialPost.create({
        data: {
          userId,
          accountId,
          platform,
          status: targetStatus,
          title,
          content: formattedText,
          mediaUrls,
          driveFileIds,
          publishAt,
          threadGroupId,
          threadOrder,
        },
      });
    });
  }

  /**
   * Unified entry point for both Live and Scheduled publishing.
   * - No `scheduledAt` (or <= now + 15s): executes Live immediately, preserving rich text & thread chaining.
   * - Future `scheduledAt`: persists SocialPost as SCHEDULED and enqueues a delayed BullMQ job.
   * - Retries (`item.id` matching an existing FAILED/DRAFT/SCHEDULED SocialPost): atomically reuses & updates
   *   the existing DB record instead of creating duplicate failed-post rows.
   */
  async publishOrSchedule(userId: string, dto: PublishPostsDto): Promise<PublishPostsResponse> {
    const activeEntries: Array<{
      platform: AITargetPlatform;
      items: PublishPostItemPayload[];
    }> = [];

    for (const platform of dto.platforms) {
      const rawItems = dto.posts[platform] ?? [];
      const nonEmpty = rawItems.filter(
        (item) =>
          Boolean(item) &&
          (formatQuillHtmlForSocial(item.content).length > 0 ||
            Boolean(item.mediaUrl?.trim()) ||
            Boolean(item.driveFileIds?.length)),
      );
      if (nonEmpty.length > 0) {
        activeEntries.push({ platform, items: nonEmpty });
      }
    }

    if (activeEntries.length === 0) {
      throw new BadRequestException(
        'Cannot publish empty posts. Write content or attach media for at least one platform.',
      );
    }

    const activePlatforms = activeEntries.map((entry) => entry.platform);
    const accountMap = await this.resolveConnectedAccounts(userId, activePlatforms);
    const threadGroupId = randomUUID();
    const results: PublishItemResult[] = [];

    let liveCount = 0;
    let scheduledCount = 0;
    let failedCount = 0;

    for (const entry of activeEntries) {
      const prismaPlatform = AI_PLATFORM_TO_PRISMA[entry.platform];
      const account = accountMap.get(prismaPlatform)!;
      let previousTweetId: string | undefined;

      for (let idx = 0; idx < entry.items.length; idx++) {
        const item = entry.items[idx];
        const formattedText = formatQuillHtmlForSocial(item.content);
        const mediaUrls = item.mediaUrl?.trim() ? [item.mediaUrl.trim()] : [];
        const driveFileIds = Array.isArray(item.driveFileIds) ? item.driveFileIds : [];
        const scheduledDate = this.parseScheduledDate(item.scheduledAt);
        const now = Date.now();
        const isScheduled = Boolean(
          scheduledDate && scheduledDate.getTime() > now + IMMEDIATE_PUBLISH_THRESHOLD_MS,
        );

        const candidateKey = item.id?.trim() ? `${userId}:${item.id.trim()}` : null;
        if (candidateKey) {
          if (this.inFlightItemKeys.has(candidateKey)) {
            failedCount += 1;
            results.push({
              postId: item.id!.trim(),
              platform: entry.platform,
              mode: isScheduled ? 'SCHEDULED' : 'LIVE',
              status: 'FAILED',
              error: 'This post is already being published. Please wait.',
            });
            continue;
          }
          this.inFlightItemKeys.add(candidateKey);
        }

        try {
          const postRecord = await this.persistOrClaimPostRecord({
            userId,
            accountId: account.id,
            platform: prismaPlatform,
            item,
            title: item.title?.trim() || dto.title?.trim() || null,
            formattedText,
            mediaUrls,
            driveFileIds,
            scheduledDate,
            isScheduled,
            now,
            threadGroupId,
            threadOrder: idx,
          });

          if (isScheduled && scheduledDate) {
            const jobId = `social-post-${postRecord.id}`;
            const oldJob = await this.publishQueue.getJob(jobId);
            if (oldJob) {
              await oldJob.remove();
            }

            const delayMs = Math.max(0, scheduledDate.getTime() - Date.now());
            await this.publishQueue.add(
              SOCIAL_PUBLISH_JOB_NAME,
              { postId: postRecord.id, userId },
              {
                jobId,
                delay: delayMs,
                attempts: 3,
                backoff: { type: 'exponential', delay: 30_000 },
                removeOnComplete: 100,
                removeOnFail: 200,
              },
            );

            scheduledCount += 1;
            results.push({
              postId: postRecord.id,
              platform: entry.platform,
              mode: 'SCHEDULED',
              status: 'SCHEDULED',
              scheduledAt: scheduledDate.toISOString(),
            });
          } else {
            try {
              const output = await this.executePostPublication(
                postRecord.id,
                userId,
                entry.platform === 'twitter' ? previousTweetId : undefined,
              );
              if (entry.platform === 'twitter') {
                previousTweetId = output.externalPostId;
              }
              liveCount += 1;
              results.push({
                postId: postRecord.id,
                platform: entry.platform,
                mode: 'LIVE',
                status: 'PUBLISHED',
                externalPostId: output.externalPostId,
                externalUrl: output.externalUrl,
              });
            } catch (error: unknown) {
              failedCount += 1;
              const errMsg = error instanceof Error ? error.message : String(error);
              results.push({
                postId: postRecord.id,
                platform: entry.platform,
                mode: 'LIVE',
                status: 'FAILED',
                error: errMsg,
              });
            }
          }
        } catch (error: unknown) {
          failedCount += 1;
          const errMsg = error instanceof Error ? error.message : String(error);
          results.push({
            postId: item.id?.trim() || '',
            platform: entry.platform,
            mode: isScheduled ? 'SCHEDULED' : 'LIVE',
            status: 'FAILED',
            error: errMsg,
          });
        } finally {
          if (candidateKey) {
            this.inFlightItemKeys.delete(candidateKey);
          }
        }
      }
    }

    this.logger.log(
      `User ${userId} processed publish group ${threadGroupId}: live=${liveCount}, scheduled=${scheduledCount}, failed=${failedCount}`,
    );

    return {
      threadGroupId,
      liveCount,
      scheduledCount,
      failedCount,
      results,
    };
  }

  async getPosts(userId: string, status?: PostStatus): Promise<SocialPostSummary[]> {
    const rows = await this.prisma.socialPost.findMany({
      where: {
        userId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { threadOrder: 'asc' }],
    });

    return rows.map((row) => this.toSummary(row));
  }

  private resolveSafeTimezone(rawTimezone?: string): string {
    const candidate = rawTimezone?.trim() || 'Asia/Kolkata';
    try {
      Intl.DateTimeFormat('en-CA', { timeZone: candidate });
      return candidate;
    } catch {
      return 'UTC';
    }
  }

  private formatDateInTimezone(date: Date, timeZone: string): string {
    // Deterministic YYYY-MM-DD via formatToParts. (Locale string formatting
    // such as en-CA is NOT guaranteed to yield ISO order in every ICU build,
    // which silently corrupted calendar month/day keys in production.)
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const year = parts.find((part) => part.type === 'year')?.value ?? '0000';
    const month = parts.find((part) => part.type === 'month')?.value ?? '01';
    const day = parts.find((part) => part.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
  }

  private createEmptyStatusCounts(): CalendarStatusCounts {
    return {
      DRAFT: 0,
      SCHEDULED: 0,
      PUBLISHING: 0,
      PUBLISHED: 0,
      FAILED: 0,
      total: 0,
    };
  }

  private createEmptyPlatformStats(): PlatformCalendarStats {
    return {
      twitter: this.createEmptyStatusCounts(),
      linkedin: this.createEmptyStatusCounts(),
      instagram: this.createEmptyStatusCounts(),
      youtube: this.createEmptyStatusCounts(),
    };
  }

  private incrementStatusCount(counts: CalendarStatusCounts, status: PostStatus): void {
    if (status === PostStatus.DRAFT) counts.DRAFT += 1;
    else if (status === PostStatus.SCHEDULED) counts.SCHEDULED += 1;
    else if (status === PostStatus.PUBLISHING) counts.PUBLISHING += 1;
    else if (status === PostStatus.PUBLISHED) counts.PUBLISHED += 1;
    else if (status === PostStatus.FAILED) counts.FAILED += 1;
    counts.total += 1;
  }

  /**
   * Returns data-driven calendar month bounds and per-day status bookmark counts.
   * Past months with zero posts are never fabricated or included in `months`.
   */
  async getCalendarOverview(
    userId: string,
    query: CalendarOverviewQueryDto,
  ): Promise<CalendarOverviewResponse> {
    const tz = this.resolveSafeTimezone(query.timezone);
    const rows = await this.prisma.socialPost.findMany({
      where: { userId },
      select: {
        id: true,
        platform: true,
        status: true,
        publishAt: true,
        createdAt: true,
      },
      orderBy: [{ publishAt: 'asc' }, { createdAt: 'asc' }],
    });

    const platformStatsAllTime = this.createEmptyPlatformStats();
    const platformStatsMonth = this.createEmptyPlatformStats();

    if (rows.length === 0) {
      const currentMonth = this.formatDateInTimezone(new Date(), tz).slice(0, 7);
      return {
        months: [],
        activeMonth: currentMonth,
        earliestDate: null,
        latestDate: null,
        days: [],
        totals: this.createEmptyStatusCounts(),
        platformStatsAllTime,
        platformStatsMonth,
      };
    }

    const monthSet = new Set<string>();
    const perDateMap = new Map<string, CalendarStatusCounts>();
    const rowDates: Array<{
      dateStr: string;
      status: PostStatus;
      aiPlatform: AITargetPlatform | undefined;
    }> = [];

    let earliestDate: string | null = null;
    let latestDate: string | null = null;

    for (const row of rows) {
      const effectiveDate = row.publishAt ?? row.createdAt;
      const dateStr = this.formatDateInTimezone(effectiveDate, tz);
      const monthStr = dateStr.slice(0, 7);
      const aiPlatform = PRISMA_TO_AI_PLATFORM[row.platform];

      monthSet.add(monthStr);
      rowDates.push({ dateStr, status: row.status, aiPlatform });

      if (aiPlatform) {
        this.incrementStatusCount(platformStatsAllTime[aiPlatform], row.status);
      }

      if (!earliestDate || dateStr < earliestDate) earliestDate = dateStr;
      if (!latestDate || dateStr > latestDate) latestDate = dateStr;
    }

    const months = Array.from(monthSet).sort();
    const currentMonth = this.formatDateInTimezone(new Date(), tz).slice(0, 7);
    // Default to the current month; if it has no posts, snap to the nearest
    // upcoming month (or the latest past month) instead of jumping to the
    // furthest future month in the list.
    const nearestMonth = months.find((m) => m >= currentMonth) ?? months[months.length - 1];
    const defaultActive = months.includes(currentMonth) ? currentMonth : nearestMonth;
    const activeMonth = query.month && months.includes(query.month) ? query.month : defaultActive;

    const totals = this.createEmptyStatusCounts();
    for (const entry of rowDates) {
      if (!entry.dateStr.startsWith(activeMonth)) continue;
      let dayCounts = perDateMap.get(entry.dateStr);
      if (!dayCounts) {
        dayCounts = this.createEmptyStatusCounts();
        perDateMap.set(entry.dateStr, dayCounts);
      }
      this.incrementStatusCount(dayCounts, entry.status);
      this.incrementStatusCount(totals, entry.status);
      if (entry.aiPlatform) {
        this.incrementStatusCount(platformStatsMonth[entry.aiPlatform], entry.status);
      }
    }

    const days: CalendarDaySummary[] = Array.from(perDateMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counts]) => ({ date, counts }));

    return {
      months,
      activeMonth,
      earliestDate,
      latestDate,
      days,
      totals,
      platformStatsAllTime,
      platformStatsMonth,
    };
  }

  /**
   * Returns paginated posts for a specific YYYY-MM-DD calendar date in the user's timezone,
   * powering infinite scroll inside the calendar date popup.
   */
  async getCalendarDayPosts(
    userId: string,
    query: CalendarDayQueryDto,
  ): Promise<CalendarDayPostsResponse> {
    const tz = this.resolveSafeTimezone(query.timezone);
    const limit = query.limit ?? 15;
    const offset = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;

    // Wide +/- 36h UTC pre-filter captures all timezone offsets cleanly while keeping DB scan small
    const dayUtcAnchor = new Date(`${query.date}T00:00:00.000Z`).getTime();
    const windowStart = new Date(dayUtcAnchor - 36 * 60 * 60 * 1000);
    const windowEnd = new Date(dayUtcAnchor + 60 * 60 * 60 * 1000);

    const candidates = await this.prisma.socialPost.findMany({
      where: {
        userId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.platform ? { platform: AI_PLATFORM_TO_PRISMA[query.platform] } : {}),
        OR: [
          { publishAt: { gte: windowStart, lte: windowEnd } },
          { publishAt: null, createdAt: { gte: windowStart, lte: windowEnd } },
        ],
      },
      orderBy: [{ publishAt: 'asc' }, { createdAt: 'desc' }, { threadOrder: 'asc' }, { id: 'asc' }],
    });

    const normalizedSearch = query.search?.trim().toLowerCase() ?? '';
    const matching = candidates.filter((row) => {
      const effectiveDate = row.publishAt ?? row.createdAt;
      if (this.formatDateInTimezone(effectiveDate, tz) !== query.date) return false;
      if (!normalizedSearch) return true;
      const haystack = `${row.title ?? ''} ${row.content}`.toLowerCase();
      return haystack.includes(normalizedSearch);
    });

    const sortDir = query.sort === 'desc' ? -1 : 1;
    matching.sort((a, b) => {
      const timeA = (a.publishAt ?? a.createdAt).getTime();
      const timeB = (b.publishAt ?? b.createdAt).getTime();
      if (timeA !== timeB) return (timeA - timeB) * sortDir;
      if (a.threadOrder !== b.threadOrder) return a.threadOrder - b.threadOrder;
      return a.id.localeCompare(b.id);
    });

    const slice = matching.slice(offset, offset + limit);
    const nextOffset = offset + slice.length;
    const hasMore = nextOffset < matching.length;

    return {
      date: query.date,
      items: slice.map((row) => this.toSummary(row)),
      nextCursor: hasMore ? String(nextOffset) : null,
      hasMore,
      totalCount: matching.length,
    };
  }

  /**
   * Fetches a single SocialPost plus all sibling thread posts sharing the same threadGroupId.
   */
  async getPostThreadDetail(userId: string, postId: string): Promise<PostThreadDetailResponse> {
    const post = await this.prisma.socialPost.findFirst({
      where: { id: postId, userId },
    });

    if (!post) {
      throw new NotFoundException('Post not found.');
    }

    const threadRows = post.threadGroupId
      ? await this.prisma.socialPost.findMany({
          where: { userId, threadGroupId: post.threadGroupId },
          orderBy: [{ threadOrder: 'asc' }, { createdAt: 'asc' }],
        })
      : [post];

    return {
      post: this.toSummary(post),
      threadPosts: threadRows.map((row) => this.toSummary(row)),
    };
  }

  /**
   * Updates an editable (DRAFT, SCHEDULED, or FAILED) SocialPost and synchronizes its BullMQ job.
   */
  async updatePost(userId: string, postId: string, dto: UpdatePostDto): Promise<SocialPostSummary> {
    const existing = await this.prisma.socialPost.findFirst({
      where: { id: postId, userId },
    });

    if (!existing) {
      throw new NotFoundException('Post not found.');
    }

    if (existing.status === PostStatus.PUBLISHED || existing.status === PostStatus.PUBLISHING) {
      throw new BadRequestException(
        'Published posts cannot be edited in place. Load it in AI Studio to create a new post.',
      );
    }

    const nextScheduledAt =
      dto.scheduledAt !== undefined ? this.parseScheduledDate(dto.scheduledAt) : existing.publishAt;

    let nextStatus = existing.status;
    if (dto.scheduledAt !== undefined) {
      if (
        nextScheduledAt &&
        nextScheduledAt.getTime() > Date.now() + IMMEDIATE_PUBLISH_THRESHOLD_MS
      ) {
        nextStatus = PostStatus.SCHEDULED;
      } else if (!nextScheduledAt) {
        nextStatus = PostStatus.DRAFT;
      }
    }

    const updated = await this.prisma.socialPost.update({
      where: { id: postId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() || null } : {}),
        ...(dto.content !== undefined ? { content: dto.content } : {}),
        ...(dto.mediaUrl !== undefined
          ? { mediaUrls: dto.mediaUrl.trim() ? [dto.mediaUrl.trim()] : [] }
          : {}),
        ...(dto.driveFileIds !== undefined ? { driveFileIds: dto.driveFileIds } : {}),
        ...(dto.scheduledAt !== undefined ? { publishAt: nextScheduledAt } : {}),
        status: nextStatus,
        failedReason: null,
      },
    });

    // Synchronize BullMQ delayed job when schedule or status changes
    const existingJob = await this.publishQueue.getJob(`social-post-${postId}`);
    if (existingJob) {
      await existingJob.remove();
    }

    if (nextStatus === PostStatus.SCHEDULED && nextScheduledAt) {
      const delayMs = Math.max(0, nextScheduledAt.getTime() - Date.now());
      await this.publishQueue.add(
        SOCIAL_PUBLISH_JOB_NAME,
        { postId: updated.id, userId },
        {
          jobId: `social-post-${updated.id}`,
          delay: delayMs,
          attempts: 3,
          backoff: { type: 'exponential', delay: 30_000 },
          removeOnComplete: 100,
          removeOnFail: 200,
        },
      );
    }

    this.logger.log(`User ${userId} updated post ${postId} (status=${nextStatus})`);
    return this.toSummary(updated);
  }

  async cancelScheduledPost(
    userId: string,
    postId: string,
  ): Promise<{ id: string; deleted: true; cancelled: boolean }> {
    const existing = await this.prisma.socialPost.findFirst({
      where: { id: postId, userId },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new NotFoundException('Post not found.');
    }

    if (existing.status === PostStatus.PUBLISHING) {
      throw new BadRequestException('Cannot delete a post while it is currently publishing.');
    }

    const job = await this.publishQueue.getJob(`social-post-${postId}`);
    if (job) {
      await job.remove();
    }

    await this.prisma.socialPost.delete({ where: { id: postId } });
    this.logger.log(`User ${userId} deleted post ${postId} (previous status: ${existing.status})`);

    return {
      id: postId,
      deleted: true,
      cancelled: existing.status === PostStatus.SCHEDULED,
    };
  }

  private getHourAndWeekdayInTimezone(date: Date, tz: string): { hour: number; weekday: string } {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      hour12: false,
      weekday: 'short',
    }).formatToParts(date);

    const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
    const weekdayPart = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hourNum = Number.parseInt(hourPart, 10) % 24;
    return { hour: Number.isNaN(hourNum) ? 0 : hourNum, weekday: weekdayPart };
  }

  /**
   * Returns real-time dashboard analytics, 5-status totals, 12-month heatmap + hourly peaks,
   * platform breakdown, and recent posts for the authenticated user.
   */
  async getDashboardSummary(
    userId: string,
    query: DashboardSummaryQueryDto,
  ): Promise<DashboardSummaryResponse> {
    const rangeDays = query.days ?? 14;
    const tz = this.resolveSafeTimezone(query.timezone);
    const now = Date.now();
    const next24h = now + 24 * 60 * 60 * 1000;

    // Build chronological YYYY-MM-DD buckets ending today in the user's timezone
    const bucketMap = new Map<string, DashboardDailyActivityPoint>();
    for (let offset = rangeDays - 1; offset >= 0; offset--) {
      const dateStr = this.formatDateInTimezone(new Date(now - offset * 86_400_000), tz);
      if (!bucketMap.has(dateStr)) {
        bucketMap.set(dateStr, {
          date: dateStr,
          published: 0,
          scheduled: 0,
          publishing: 0,
          draft: 0,
          failed: 0,
        });
      }
    }

    const rows = await this.prisma.socialPost.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }],
    });

    // Extend 12-month heatmap end to include future scheduled posts (e.g. 2027), capped at +365d ahead
    const maxFutureCap = now + 365 * 86_400_000;
    let heatmapEnd = now;
    for (const row of rows) {
      const t = (row.publishAt ?? row.createdAt).getTime();
      if (t > heatmapEnd && t <= maxFutureCap) {
        heatmapEnd = t;
      }
    }

    // Build 365-day (12-month) heatmap buckets ending at heatmapEnd
    const heatmapMap = new Map<string, DashboardHeatmapDay>();
    const dayHourCounts = new Map<string, Map<number, number>>();
    for (let offset = 364; offset >= 0; offset--) {
      const dateStr = this.formatDateInTimezone(new Date(heatmapEnd - offset * 86_400_000), tz);
      if (!heatmapMap.has(dateStr)) {
        heatmapMap.set(dateStr, {
          date: dateStr,
          count: 0,
          published: 0,
          scheduled: 0,
          publishing: 0,
          draft: 0,
          failed: 0,
          peakHour: null,
        });
      }
    }

    const hourlyCounts = Array.from({ length: 24 }, (_, hour): DashboardHourlyBucket => ({
      hour,
      count: 0,
    }));
    const slotCounts = new Map<string, { dayLabel: string; hour: number; count: number }>();

    const platformMap = new Map<AITargetPlatform, DashboardPlatformBreakdown>();
    const orderedPlatforms: AITargetPlatform[] = ['linkedin', 'instagram', 'youtube', 'twitter'];
    for (const p of orderedPlatforms) {
      platformMap.set(p, {
        platform: p,
        published: 0,
        scheduled: 0,
        publishing: 0,
        draft: 0,
        failed: 0,
        total: 0,
      });
    }

    const totals = {
      published: 0,
      scheduled: 0,
      publishing: 0,
      draft: 0,
      failed: 0,
      upcoming24h: 0,
    };

    for (const row of rows) {
      const aiPlatform = PRISMA_TO_AI_PLATFORM[row.platform];
      const platformEntry = aiPlatform ? platformMap.get(aiPlatform) : undefined;

      if (row.status === PostStatus.PUBLISHED) {
        totals.published += 1;
        if (platformEntry) platformEntry.published += 1;
      } else if (row.status === PostStatus.SCHEDULED) {
        totals.scheduled += 1;
        if (platformEntry) platformEntry.scheduled += 1;
        const pubTime = row.publishAt?.getTime();
        if (pubTime && pubTime >= now && pubTime <= next24h) {
          totals.upcoming24h += 1;
        }
      } else if (row.status === PostStatus.PUBLISHING) {
        totals.publishing += 1;
        if (platformEntry) platformEntry.publishing += 1;
      } else if (row.status === PostStatus.DRAFT) {
        totals.draft += 1;
        if (platformEntry) platformEntry.draft += 1;
      } else if (row.status === PostStatus.FAILED) {
        totals.failed += 1;
        if (platformEntry) platformEntry.failed += 1;
      }

      if (platformEntry) {
        platformEntry.total += 1;
      }

      const effectiveDate = row.publishAt ?? row.createdAt;
      const dateKey = this.formatDateInTimezone(effectiveDate, tz);
      const { hour, weekday } = this.getHourAndWeekdayInTimezone(effectiveDate, tz);

      const bucket = bucketMap.get(dateKey);
      if (bucket) {
        if (row.status === PostStatus.PUBLISHED) bucket.published += 1;
        else if (row.status === PostStatus.SCHEDULED) bucket.scheduled += 1;
        else if (row.status === PostStatus.PUBLISHING) bucket.publishing += 1;
        else if (row.status === PostStatus.DRAFT) bucket.draft += 1;
        else if (row.status === PostStatus.FAILED) bucket.failed += 1;
      }

      const heatDay = heatmapMap.get(dateKey);
      if (heatDay) {
        heatDay.count += 1;
        if (row.status === PostStatus.PUBLISHED) heatDay.published += 1;
        else if (row.status === PostStatus.SCHEDULED) heatDay.scheduled += 1;
        else if (row.status === PostStatus.PUBLISHING) heatDay.publishing += 1;
        else if (row.status === PostStatus.DRAFT) heatDay.draft += 1;
        else if (row.status === PostStatus.FAILED) heatDay.failed += 1;

        let hourMap = dayHourCounts.get(dateKey);
        if (!hourMap) {
          hourMap = new Map<number, number>();
          dayHourCounts.set(dateKey, hourMap);
        }
        hourMap.set(hour, (hourMap.get(hour) ?? 0) + 1);

        hourlyCounts[hour].count += 1;
        const slotKey = `${weekday}-${hour}`;
        const existingSlot = slotCounts.get(slotKey);
        if (existingSlot) {
          existingSlot.count += 1;
        } else {
          slotCounts.set(slotKey, { dayLabel: weekday, hour, count: 1 });
        }
      }
    }

    for (const [dateKey, heatDay] of heatmapMap.entries()) {
      const hourMap = dayHourCounts.get(dateKey);
      if (hourMap) {
        let bestHour: number | null = null;
        let bestCount = 0;
        for (const [h, c] of hourMap.entries()) {
          if (c > bestCount) {
            bestCount = c;
            bestHour = h;
          }
        }
        heatDay.peakHour = bestHour;
      }
    }

    let peakWindow: { dayLabel: string | null; hour: number | null; count: number } = {
      dayLabel: null,
      hour: null,
      count: 0,
    };
    for (const slot of slotCounts.values()) {
      if (slot.count > peakWindow.count) {
        peakWindow = slot;
      }
    }

    return {
      rangeDays,
      timezone: tz,
      totals,
      dailyActivity: Array.from(bucketMap.values()),
      heatmapDays: Array.from(heatmapMap.values()),
      hourlyActivity: hourlyCounts,
      peakWindow,
      platformBreakdown: orderedPlatforms.map((p) => platformMap.get(p)!),
      recentPosts: rows.slice(0, 6).map((row) => this.toSummary(row)),
    };
  }
}
