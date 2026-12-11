import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  AITargetPlatform,
  PublishItemResult,
  PublishPostItemPayload,
  PublishPostsResponse,
  SocialPostSummary,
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

  /**
   * Unified entry point for both Live and Scheduled publishing.
   * - No `scheduledAt` (or <= now + 15s): executes Live immediately, preserving rich text & thread chaining.
   * - Future `scheduledAt`: persists SocialPost as SCHEDULED and enqueues a delayed BullMQ job.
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

        const created = await this.prisma.socialPost.create({
          data: {
            userId,
            accountId: account.id,
            platform: prismaPlatform,
            status: isScheduled ? PostStatus.SCHEDULED : PostStatus.PUBLISHING,
            title: item.title?.trim() || dto.title?.trim() || null,
            content: formattedText,
            mediaUrls,
            driveFileIds,
            publishAt: scheduledDate ?? new Date(now),
            threadGroupId,
            threadOrder: idx,
          },
        });

        if (isScheduled && scheduledDate) {
          const delayMs = Math.max(0, scheduledDate.getTime() - Date.now());
          await this.publishQueue.add(
            SOCIAL_PUBLISH_JOB_NAME,
            { postId: created.id, userId },
            {
              jobId: `social-post-${created.id}`,
              delay: delayMs,
              attempts: 3,
              backoff: { type: 'exponential', delay: 30_000 },
              removeOnComplete: 100,
              removeOnFail: 200,
            },
          );

          scheduledCount += 1;
          results.push({
            postId: created.id,
            platform: entry.platform,
            mode: 'SCHEDULED',
            status: 'SCHEDULED',
            scheduledAt: scheduledDate.toISOString(),
          });
        } else {
          try {
            const output = await this.executePostPublication(
              created.id,
              userId,
              entry.platform === 'twitter' ? previousTweetId : undefined,
            );
            if (entry.platform === 'twitter') {
              previousTweetId = output.externalPostId;
            }
            liveCount += 1;
            results.push({
              postId: created.id,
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
              postId: created.id,
              platform: entry.platform,
              mode: 'LIVE',
              status: 'FAILED',
              error: errMsg,
            });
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

  async cancelScheduledPost(
    userId: string,
    postId: string,
  ): Promise<{ id: string; cancelled: true }> {
    const existing = await this.prisma.socialPost.findFirst({
      where: { id: postId, userId },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new NotFoundException('Post not found.');
    }

    if (existing.status !== PostStatus.SCHEDULED) {
      throw new BadRequestException('Only scheduled posts can be cancelled.');
    }

    const job = await this.publishQueue.getJob(`social-post-${postId}`);
    if (job) {
      await job.remove();
    }

    await this.prisma.socialPost.delete({ where: { id: postId } });
    this.logger.log(`User ${userId} cancelled scheduled post ${postId}`);

    return { id: postId, cancelled: true };
  }
}
