import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DraftsService } from './drafts.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

describe('DraftsService (SocialPost DRAFT)', () => {
  let service: DraftsService;
  let prisma: {
    socialAccount: { findMany: ReturnType<typeof vi.fn> };
    socialPost: {
      create: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    prisma = {
      socialAccount: {
        findMany: vi.fn(),
      },
      socialPost: {
        create: vi.fn(),
        findMany: vi.fn(),
        findFirst: vi.fn(),
        deleteMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
    };
    service = new DraftsService(prisma as unknown as PrismaService);
  });

  it('rejects saving a draft when any target platform is not connected', async () => {
    prisma.socialAccount.findMany.mockResolvedValueOnce([{ id: 'acc-x', provider: 'X_TWITTER' }]);

    await expect(
      service.createDraft('user-1', {
        platforms: ['twitter', 'linkedin'],
        posts: {
          twitter: [{ id: 't1', content: 'Tweet 1' }],
          linkedin: [{ id: 'l1', content: 'LinkedIn post' }],
        },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('saves multi-thread draft rows into SocialPost with status DRAFT and connected accountId', async () => {
    const now = new Date('2026-12-11T06:00:00.000Z');
    prisma.socialAccount.findMany.mockResolvedValueOnce([{ id: 'acc-x', provider: 'X_TWITTER' }]);
    prisma.socialPost.create
      .mockResolvedValueOnce({
        id: 'sp-1',
        title: 'Thread',
        content: 'Tweet 1',
        mediaUrls: [],
        driveFileIds: [],
        platform: 'X_TWITTER',
        status: 'DRAFT',
        publishAt: null,
        threadGroupId: 'grp-1',
        threadOrder: 0,
        failedReason: null,
        createdAt: now,
        updatedAt: now,
        userId: 'user-1',
        accountId: 'acc-x',
      })
      .mockResolvedValueOnce({
        id: 'sp-2',
        title: 'Thread',
        content: 'Tweet 2',
        mediaUrls: [],
        driveFileIds: [],
        platform: 'X_TWITTER',
        status: 'DRAFT',
        publishAt: null,
        threadGroupId: 'grp-1',
        threadOrder: 1,
        failedReason: null,
        createdAt: now,
        updatedAt: now,
        userId: 'user-1',
        accountId: 'acc-x',
      });

    const result = await service.createDraft('user-1', {
      title: 'Thread',
      platforms: ['twitter'],
      posts: {
        twitter: [
          { id: 't1', content: 'Tweet 1' },
          { id: 't2', content: 'Tweet 2' },
        ],
      },
    });

    expect(result.platforms).toEqual(['twitter']);
    expect(result.posts.twitter).toHaveLength(2);
    expect(prisma.socialPost.create).toHaveBeenCalledTimes(2);
  });

  it('throws NotFoundException when draft does not exist', async () => {
    prisma.socialPost.findMany.mockResolvedValueOnce([]);
    await expect(service.getDraftById('user-1', 'missing')).rejects.toThrow(NotFoundException);
  });

  it('deletes all SocialPost draft rows in a thread group', async () => {
    prisma.socialPost.findFirst.mockResolvedValueOnce({ id: 'sp-1' });
    prisma.socialPost.deleteMany.mockResolvedValueOnce({ count: 2 });

    const res = await service.deleteDraft('user-1', 'grp-1');
    expect(res).toEqual({ id: 'grp-1', deleted: true });
    expect(prisma.socialPost.deleteMany).toHaveBeenCalledTimes(1);
  });
});
