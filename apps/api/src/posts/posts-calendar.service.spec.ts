import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { MailService } from '../infrastructure/mail/mail.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PostsService } from './posts.service.js';
import type { InstagramPublisherService } from './publishers/instagram.publisher.js';
import type { LinkedInPublisherService } from './publishers/linkedin.publisher.js';
import type { XPublisherService } from './publishers/x.publisher.js';
import type { YoutubePublisherService } from './publishers/youtube.publisher.js';

describe('PostsService Calendar & Single-Post APIs', () => {
  let service: PostsService;
  let prisma: {
    socialPost: {
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let publishQueue: {
    add: ReturnType<typeof vi.fn>;
    getJob: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      socialPost: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
    };
    publishQueue = { add: vi.fn(), getJob: vi.fn().mockResolvedValue(null) };

    service = new PostsService(
      prisma as unknown as PrismaService,
      { sendEmail: vi.fn() } as unknown as MailService,
      { publish: vi.fn() } as unknown as XPublisherService,
      { publish: vi.fn() } as unknown as LinkedInPublisherService,
      { publish: vi.fn() } as unknown as InstagramPublisherService,
      { publish: vi.fn() } as unknown as YoutubePublisherService,
      publishQueue as unknown as Queue,
    );
  });

  it('builds months strictly from real user posts and snaps empty requested month to latest active month', async () => {
    prisma.socialPost.findMany.mockResolvedValueOnce([
      {
        id: 'p1',
        platform: 'X_TWITTER',
        status: 'DRAFT',
        publishAt: null,
        createdAt: new Date('2026-11-15T10:00:00.000Z'),
      },
      {
        id: 'p2',
        platform: 'LINKEDIN',
        status: 'SCHEDULED',
        publishAt: new Date('2026-12-11T14:00:00.000Z'),
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
      },
      {
        id: 'p3',
        platform: 'LINKEDIN',
        status: 'PUBLISHED',
        publishAt: new Date('2026-12-11T16:00:00.000Z'),
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
      },
    ]);

    const res = await service.getCalendarOverview('user-1', {
      month: '2026-01', // Past empty month — must NOT be rendered!
      timezone: 'UTC',
    });

    expect(res.months).toEqual(['2026-11', '2026-12']);
    expect(res.activeMonth).toBe('2026-12');
    expect(res.platformStatsAllTime.twitter.DRAFT).toBe(1);
    expect(res.platformStatsAllTime.linkedin.total).toBe(2);
    expect(res.platformStatsMonth.twitter.total).toBe(0);
    expect(res.platformStatsMonth.linkedin.total).toBe(2);
    expect(res.earliestDate).toBe('2026-11-15');
    expect(res.latestDate).toBe('2026-12-11');
    expect(res.totals).toEqual({
      DRAFT: 0,
      SCHEDULED: 1,
      PUBLISHING: 0,
      PUBLISHED: 1,
      FAILED: 0,
      total: 2,
    });
    expect(res.days).toEqual([
      {
        date: '2026-12-11',
        counts: { DRAFT: 0, SCHEDULED: 1, PUBLISHING: 0, PUBLISHED: 1, FAILED: 0, total: 2 },
      },
    ]);
  });

  it('returns paginated posts with nextCursor and hasMore for calendar day popup', async () => {
    const baseDate = new Date('2026-12-11T12:00:00.000Z');
    prisma.socialPost.findMany.mockResolvedValueOnce([
      {
        id: 'p1',
        platform: 'X_TWITTER',
        title: 'T1',
        content: 'One',
        mediaUrls: [],
        driveFileIds: [],
        status: 'SCHEDULED',
        publishAt: baseDate,
        externalPostId: null,
        externalUrl: null,
        failedReason: null,
        threadGroupId: 'grp-1',
        threadOrder: 0,
        createdAt: baseDate,
        updatedAt: baseDate,
      },
      {
        id: 'p2',
        platform: 'LINKEDIN',
        title: 'L1',
        content: 'Two',
        mediaUrls: [],
        driveFileIds: [],
        status: 'DRAFT',
        publishAt: null,
        externalPostId: null,
        externalUrl: null,
        failedReason: null,
        threadGroupId: null,
        threadOrder: 0,
        createdAt: baseDate,
        updatedAt: baseDate,
      },
    ]);

    const page1 = await service.getCalendarDayPosts('user-1', {
      date: '2026-12-11',
      timezone: 'UTC',
      limit: 1,
    });

    expect(page1.items).toHaveLength(1);
    expect(page1.totalCount).toBe(2);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('1');
  });

  it('enforces userId ownership on getPostThreadDetail and blocks mutating PUBLISHED posts', async () => {
    prisma.socialPost.findFirst.mockResolvedValueOnce(null);
    await expect(service.getPostThreadDetail('user-1', 'foreign-post')).rejects.toThrow(
      NotFoundException,
    );

    prisma.socialPost.findFirst.mockResolvedValueOnce({
      id: 'pub-1',
      userId: 'user-1',
      status: 'PUBLISHED',
    });
    await expect(service.updatePost('user-1', 'pub-1', { content: 'Edited' })).rejects.toThrow(
      BadRequestException,
    );
  });
});
