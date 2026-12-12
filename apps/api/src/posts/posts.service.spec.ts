import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { MailService } from '../infrastructure/mail/mail.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PostsService } from './posts.service.js';
import type { InstagramPublisherService } from './publishers/instagram.publisher.js';
import type { LinkedInPublisherService } from './publishers/linkedin.publisher.js';
import type { XPublisherService } from './publishers/x.publisher.js';
import type { YoutubePublisherService } from './publishers/youtube.publisher.js';
import { SOCIAL_PUBLISH_JOB_NAME } from './posts.constants.js';

describe('PostsService (Live + BullMQ Scheduled Publishing)', () => {
  let service: PostsService;
  let prisma: {
    socialAccount: { findMany: ReturnType<typeof vi.fn> };
    socialPost: {
      create: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    user: { findUnique: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let mailService: { sendEmail: ReturnType<typeof vi.fn> };
  let xPublisher: { publish: ReturnType<typeof vi.fn> };
  let linkedInPublisher: { publish: ReturnType<typeof vi.fn> };
  let instagramPublisher: { publish: ReturnType<typeof vi.fn> };
  let youtubePublisher: { publish: ReturnType<typeof vi.fn> };
  let publishQueue: {
    add: ReturnType<typeof vi.fn>;
    getJob: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      socialAccount: { findMany: vi.fn() },
      socialPost: {
        create: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi.fn(),
        delete: vi.fn(),
      },
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    mailService = { sendEmail: vi.fn().mockResolvedValue(undefined) };
    xPublisher = { publish: vi.fn() };
    linkedInPublisher = { publish: vi.fn() };
    instagramPublisher = { publish: vi.fn() };
    youtubePublisher = { publish: vi.fn() };
    publishQueue = { add: vi.fn().mockResolvedValue({ id: 'job-1' }), getJob: vi.fn() };

    service = new PostsService(
      prisma as unknown as PrismaService,
      mailService as unknown as MailService,
      xPublisher as unknown as XPublisherService,
      linkedInPublisher as unknown as LinkedInPublisherService,
      instagramPublisher as unknown as InstagramPublisherService,
      youtubePublisher as unknown as YoutubePublisherService,
      publishQueue as unknown as Queue,
    );
  });

  it('rejects publishing when a target social account is not connected', async () => {
    prisma.socialAccount.findMany.mockResolvedValueOnce([]);

    await expect(
      service.publishOrSchedule('user-1', {
        platforms: ['twitter'],
        posts: { twitter: [{ content: '<p>Hello X!</p>' }] },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('publishes posts immediately (LIVE) when scheduledAt is omitted and chains Twitter threads', async () => {
    prisma.socialAccount.findMany.mockResolvedValueOnce([
      { id: 'acc-x', provider: 'X_TWITTER', providerId: 'x-user-1' },
    ]);

    prisma.socialPost.create
      .mockResolvedValueOnce({ id: 'sp-1', platform: 'X_TWITTER' })
      .mockResolvedValueOnce({ id: 'sp-2', platform: 'X_TWITTER' });

    prisma.socialPost.findFirst
      .mockResolvedValueOnce({
        id: 'sp-1',
        userId: 'user-1',
        platform: 'X_TWITTER',
        content: 'Tweet 1',
        title: null,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: new Date(),
        account: { id: 'acc-x', provider: 'X_TWITTER', providerId: 'x-user-1' },
      })
      .mockResolvedValueOnce({
        id: 'sp-2',
        userId: 'user-1',
        platform: 'X_TWITTER',
        content: 'Tweet 2',
        title: null,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: new Date(),
        account: { id: 'acc-x', provider: 'X_TWITTER', providerId: 'x-user-1' },
      });

    prisma.socialPost.update.mockResolvedValue({});
    xPublisher.publish
      .mockResolvedValueOnce({
        externalPostId: 'tw-101',
        externalUrl: 'https://x.com/i/web/status/tw-101',
      })
      .mockResolvedValueOnce({
        externalPostId: 'tw-102',
        externalUrl: 'https://x.com/i/web/status/tw-102',
      });

    const res = await service.publishOrSchedule('user-1', {
      platforms: ['twitter'],
      posts: {
        twitter: [{ content: '<p>Tweet 1</p>' }, { content: '<p>Tweet 2</p>' }],
      },
    });

    expect(res.liveCount).toBe(2);
    expect(res.scheduledCount).toBe(0);
    expect(res.failedCount).toBe(0);
    expect(xPublisher.publish).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ replyToExternalId: 'tw-101' }),
    );
    expect(publishQueue.add).not.toHaveBeenCalled();
  });

  it('enqueues delayed BullMQ job (SCHEDULED) when scheduledAt is in the future', async () => {
    const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    prisma.socialAccount.findMany.mockResolvedValueOnce([
      { id: 'acc-li', provider: 'LINKEDIN', providerId: 'li-sub-1' },
    ]);
    prisma.socialPost.create.mockResolvedValueOnce({ id: 'sp-li-1', platform: 'LINKEDIN' });

    const res = await service.publishOrSchedule('user-1', {
      platforms: ['linkedin'],
      posts: {
        linkedin: [
          { content: '<p><strong>Deep Dive</strong> on queues</p>', scheduledAt: futureIso },
        ],
      },
    });

    expect(res.scheduledCount).toBe(1);
    expect(res.liveCount).toBe(0);
    expect(publishQueue.add).toHaveBeenCalledWith(
      SOCIAL_PUBLISH_JOB_NAME,
      { postId: 'sp-li-1', userId: 'user-1' },
      expect.objectContaining({ jobId: 'social-post-sp-li-1' }),
    );
    expect(linkedInPublisher.publish).not.toHaveBeenCalled();
  });

  it('reuses existing SocialPost record on repeated failed retries instead of creating duplicates', async () => {
    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-ig', provider: 'INSTAGRAM', providerId: 'ig-1' },
    ]);

    // Attempt 1: brand-new post (client UUID not in DB) -> creates sp-ig-1
    prisma.socialPost.findFirst
      .mockResolvedValueOnce(null) // persistOrClaimPostRecord check
      .mockResolvedValueOnce({
        id: 'sp-ig-1',
        userId: 'user-1',
        platform: 'INSTAGRAM',
        content: 'My caption',
        title: null,
        mediaUrls: ['https://cdn.example.com/v.mp4'],
        driveFileIds: [],
        publishAt: new Date(),
        account: { id: 'acc-ig', provider: 'INSTAGRAM', providerId: 'ig-1' },
      });
    prisma.socialPost.create.mockResolvedValueOnce({ id: 'sp-ig-1', platform: 'INSTAGRAM' });
    instagramPublisher.publish.mockRejectedValueOnce(new Error('Media ID is not available'));

    const attempt1 = await service.publishOrSchedule('user-1', {
      platforms: ['instagram'],
      posts: {
        instagram: [
          { id: 'client-uuid-1', content: 'My caption', mediaUrl: 'https://cdn.example.com/v.mp4' },
        ],
      },
    });
    expect(attempt1.failedCount).toBe(1);
    expect(attempt1.results[0]?.postId).toBe('sp-ig-1');
    expect(prisma.socialPost.create).toHaveBeenCalledTimes(1);

    // Attempt 2 & 3 (retries with persisted postId 'sp-ig-1'): updates existing row, no new create()
    for (const shouldSucceed of [false, true]) {
      prisma.socialPost.findFirst
        .mockResolvedValueOnce({ id: 'sp-ig-1', status: 'FAILED', threadGroupId: 'tg-1' })
        .mockResolvedValueOnce({
          id: 'sp-ig-1',
          userId: 'user-1',
          platform: 'INSTAGRAM',
          status: 'PUBLISHING',
        })
        .mockResolvedValueOnce({
          id: 'sp-ig-1',
          userId: 'user-1',
          platform: 'INSTAGRAM',
          content: 'My caption',
          title: null,
          mediaUrls: ['https://cdn.example.com/v.mp4'],
          driveFileIds: [],
          publishAt: new Date(),
          account: { id: 'acc-ig', provider: 'INSTAGRAM', providerId: 'ig-1' },
        });
      prisma.socialPost.updateMany.mockResolvedValueOnce({ count: 1 });

      if (shouldSucceed) {
        instagramPublisher.publish.mockResolvedValueOnce({ externalPostId: 'ig-live-99' });
      } else {
        instagramPublisher.publish.mockRejectedValueOnce(new Error('Still failing'));
      }

      const retryRes = await service.publishOrSchedule('user-1', {
        platforms: ['instagram'],
        posts: {
          instagram: [
            { id: 'sp-ig-1', content: 'My caption', mediaUrl: 'https://cdn.example.com/v.mp4' },
          ],
        },
      });

      expect(retryRes.results[0]?.postId).toBe('sp-ig-1');
      expect(retryRes.results[0]?.status).toBe(shouldSucceed ? 'PUBLISHED' : 'FAILED');
    }

    // Total DB inserts across 3 attempts = 1!
    expect(prisma.socialPost.create).toHaveBeenCalledTimes(1);
    expect(prisma.socialPost.updateMany).toHaveBeenCalledTimes(2);
  });

  it('prevents duplicate DB inserts on concurrent requests for the same post', async () => {
    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-ig', provider: 'INSTAGRAM', providerId: 'ig-1' },
    ]);

    let resolvePublish!: (val: { externalPostId: string }) => void;
    const slowPublish = new Promise<{ externalPostId: string }>((resolve) => {
      resolvePublish = resolve;
    });

    prisma.socialPost.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'sp-ig-conc',
      userId: 'user-1',
      platform: 'INSTAGRAM',
      content: 'Concurrent test',
      title: null,
      mediaUrls: ['https://cdn.example.com/img.jpg'],
      driveFileIds: [],
      publishAt: new Date(),
      account: { id: 'acc-ig', provider: 'INSTAGRAM', providerId: 'ig-1' },
    });
    prisma.socialPost.create.mockResolvedValueOnce({ id: 'sp-ig-conc', platform: 'INSTAGRAM' });
    instagramPublisher.publish.mockReturnValueOnce(slowPublish);

    const p1 = service.publishOrSchedule('user-1', {
      platforms: ['instagram'],
      posts: {
        instagram: [
          {
            id: 'same-client-uuid',
            content: 'Concurrent test',
            mediaUrl: 'https://cdn.example.com/img.jpg',
          },
        ],
      },
    });
    const p2 = service.publishOrSchedule('user-1', {
      platforms: ['instagram'],
      posts: {
        instagram: [
          {
            id: 'same-client-uuid',
            content: 'Concurrent test',
            mediaUrl: 'https://cdn.example.com/img.jpg',
          },
        ],
      },
    });

    // Wait a microtask tick then resolve the slow publisher
    await new Promise((r) => setTimeout(r, 10));
    resolvePublish({ externalPostId: 'ig-ok' });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.liveCount).toBe(1);
    expect(r2.failedCount).toBe(1);
    expect(r2.results[0]?.error).toContain('already being published');
    expect(prisma.socialPost.create).toHaveBeenCalledTimes(1);
  });

  it('creates separate DB records for genuinely new posts even with identical content', async () => {
    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-li', provider: 'LINKEDIN', providerId: 'li-1' },
    ]);

    prisma.socialPost.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'sp-li-a',
        userId: 'user-1',
        platform: 'LINKEDIN',
        content: 'Same text',
        title: null,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: new Date(),
        account: { id: 'acc-li', provider: 'LINKEDIN', providerId: 'li-1' },
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'sp-li-b',
        userId: 'user-1',
        platform: 'LINKEDIN',
        content: 'Same text',
        title: null,
        mediaUrls: [],
        driveFileIds: [],
        publishAt: new Date(),
        account: { id: 'acc-li', provider: 'LINKEDIN', providerId: 'li-1' },
      });

    prisma.socialPost.create
      .mockResolvedValueOnce({ id: 'sp-li-a', platform: 'LINKEDIN' })
      .mockResolvedValueOnce({ id: 'sp-li-b', platform: 'LINKEDIN' });
    linkedInPublisher.publish.mockResolvedValue({ externalPostId: 'urn:li:share:1' });

    const first = await service.publishOrSchedule('user-1', {
      platforms: ['linkedin'],
      posts: { linkedin: [{ id: 'new-uuid-1', content: 'Same text' }] },
    });
    const second = await service.publishOrSchedule('user-1', {
      platforms: ['linkedin'],
      posts: { linkedin: [{ id: 'new-uuid-2', content: 'Same text' }] },
    });

    expect(first.results[0]?.postId).toBe('sp-li-a');
    expect(second.results[0]?.postId).toBe('sp-li-b');
    expect(prisma.socialPost.create).toHaveBeenCalledTimes(2);
  });
});
