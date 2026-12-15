import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { Platform } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SocialService } from '../social/social.service.js';
import type { RedisService } from '../infrastructure/redis/redis.service.js';
import { DashboardService } from './dashboard.service.js';

describe('DashboardService (T8 Live Platform Report)', () => {
  let service: DashboardService;
  let prisma: {
    socialAccount: { findMany: ReturnType<typeof vi.fn> };
    socialPost: { findMany: ReturnType<typeof vi.fn> };
  };
  let socialService: { getDecryptedTokens: ReturnType<typeof vi.fn> };
  let redis: {
    getObject: ReturnType<typeof vi.fn>;
    setObject: ReturnType<typeof vi.fn>;
  };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    prisma = {
      socialAccount: { findMany: vi.fn().mockResolvedValue([]) },
      socialPost: { findMany: vi.fn().mockResolvedValue([]) },
    };
    socialService = {
      getDecryptedTokens: vi.fn().mockResolvedValue({ accessToken: 'tok', refreshToken: null }),
    };
    redis = {
      getObject: vi.fn().mockResolvedValue(null),
      setObject: vi.fn().mockResolvedValue(undefined),
    };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    service = new DashboardService(
      prisma as unknown as PrismaService,
      socialService as unknown as SocialService,
      redis as unknown as RedisService,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('fetches live YouTube & Instagram feeds directly from platform APIs and ranks Top 10', async () => {
    const nowIso = new Date().toISOString();
    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-yt', provider: Platform.YOUTUBE, name: 'Nick YT', avatar: null },
      { id: 'acc-ig', provider: Platform.INSTAGRAM, name: '@nick', avatar: null },
    ]);
    prisma.socialPost.findMany.mockResolvedValue([
      {
        id: 'db-yt-1',
        platform: Platform.YOUTUBE,
        title: 'Video 1',
        content: 'Video 1',
        externalPostId: 'yt-vid-1',
        externalUrl: 'https://youtube.com/watch?v=yt-vid-1',
        publishAt: new Date(nowIso),
        updatedAt: new Date(nowIso),
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        viewCount: 0,
        analyticsSyncedAt: null,
      },
    ]);

    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('youtube/v3/channels')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                statistics: { subscriberCount: '4200' },
                contentDetails: { relatedPlaylists: { uploads: 'UU123' } },
              },
            ],
          }),
        };
      }
      if (url.includes('youtube/v3/playlistItems')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { contentDetails: { videoId: 'yt-vid-1' } },
              { contentDetails: { videoId: 'yt-vid-2' } },
            ],
          }),
        };
      }
      if (url.includes('youtube/v3/videos')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: 'yt-vid-1',
                snippet: { title: 'YT One', description: 'First', publishedAt: nowIso },
                statistics: { viewCount: '1000', likeCount: '80', commentCount: '10' },
              },
              {
                id: 'yt-vid-2',
                snippet: { title: 'YT Two', description: 'Second', publishedAt: nowIso },
                statistics: { viewCount: '500', likeCount: '20', commentCount: '2' },
              },
            ],
          }),
        };
      }
      if (url.includes('graph.instagram.com/me?fields=')) {
        return {
          ok: true,
          json: async () => ({ id: 'ig-1', username: 'nick', followers_count: 1500 }),
        };
      }
      if (url.includes('graph.instagram.com/me/media')) {
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                id: 'ig-m-1',
                caption: 'IG Reel',
                media_type: 'VIDEO',
                permalink: 'https://instagram.com/p/abc',
                timestamp: nowIso,
                like_count: 250,
                comments_count: 25,
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404 };
    });

    const report = await service.getPlatformReport('user-1', { range: '30d', timezone: 'UTC' });

    // IG Reel: 250 + 25*2 = 300; YT One: 80 + 10*2 + 1000*0.1 = 200; YT Two: 20 + 2*2 + 500*0.1 = 74
    expect(report.topPosts).toHaveLength(3);
    expect(report.topPosts[0]).toMatchObject({
      rank: 1,
      id: 'ig-m-1',
      platform: 'instagram',
      engagementScore: 300,
    });
    expect(report.topPosts[1]).toMatchObject({
      rank: 2,
      id: 'yt-vid-1',
      dbPostId: 'db-yt-1',
      platform: 'youtube',
      engagementScore: 200,
    });

    const yt = report.platforms.find((p) => p.platform === 'youtube');
    const ig = report.platforms.find((p) => p.platform === 'instagram');
    expect(yt?.followersCount).toBe(4200);
    expect(yt?.accountReach).toBe(1500);
    expect(ig?.followersCount).toBe(1500);
    expect(report.kpis.totalPosts).toBe(3);
  });

  it('computes follower delta from Redis baseline snapshot when cached feed is used', async () => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const pastDate = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);

    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-ig', provider: Platform.INSTAGRAM, name: '@nick', avatar: null },
    ]);

    redis.getObject.mockImplementation(async (key: string) => {
      if (key === 'dashboard:platform-feed:v2:acc-ig') {
        return {
          followersCount: 1250,
          fetchedAt: new Date().toISOString(),
          posts: [],
        };
      }
      if (key === 'dashboard:follower-history:acc-ig') {
        return { [pastDate]: 1200, [todayKey]: 1245 };
      }
      if (key.startsWith('dashboard:insights:v2:acc-ig:')) {
        return {
          views: 3400,
          profileVisits: 120,
          followersReachedPct: 64,
          nonFollowersReachedPct: 36,
          watchTimeMinutes: null,
          avgViewDurationSec: null,
          subscribersGained: null,
          subscribersLost: null,
          searchAppearances: null,
          engagementRatePct: null,
          scopeNotice: null,
        };
      }
      return null;
    });

    const report = await service.getPlatformReport('user-1', { range: '7d', timezone: 'UTC' });
    const ig = report.platforms.find((p) => p.platform === 'instagram');

    expect(ig?.followersCount).toBe(1250);
    expect(ig?.followerDelta).toBe(50);
    expect(ig?.insights.profileVisits).toBe(120);
    expect(ig?.insights.followersReachedPct).toBe(64);
    expect(ig?.insights.nonFollowersReachedPct).toBe(36);
    expect(report.kpis.netFollowers).toBe(50);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('breaks Instagram down by media type with per-media insights and story aggregates', async () => {
    const nowIso = new Date().toISOString();
    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-ig', provider: Platform.INSTAGRAM, name: '@nick', avatar: null },
    ]);
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes('/me/stories')) {
        return { ok: true, json: async () => ({ data: [{ id: 'story-1' }, { id: 'story-2' }] }) };
      }
      if (u.includes('/insights?metric=')) {
        const id = u.split('graph.instagram.com/')[1]?.split('/')[0];
        const metrics =
          id === 'ig-reel'
            ? [
                { name: 'reach', values: [{ value: 900 }] },
                { name: 'views', values: [{ value: 1200 }] },
                { name: 'shares', values: [{ value: 40 }] },
                { name: 'saved', values: [{ value: 75 }] },
              ]
            : [
                { name: 'reach', values: [{ value: 300 }] },
                { name: 'shares', values: [{ value: 5 }] },
                { name: 'saved', values: [{ value: 10 }] },
              ];
        return { ok: true, json: async () => ({ data: metrics }) };
      }
      if (u.includes('graph.instagram.com/me?fields=')) {
        return {
          ok: true,
          json: async () => ({
            id: 'ig-1',
            username: 'nick',
            followers_count: 2000,
            media_count: 42,
          }),
        };
      }
      if (u.includes('graph.instagram.com/me/media')) {
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                id: 'ig-reel',
                caption: 'Reel one',
                media_type: 'VIDEO',
                media_product_type: 'REELS',
                permalink: 'https://instagram.com/reel/a',
                timestamp: nowIso,
                like_count: 100,
                comments_count: 10,
              },
              {
                id: 'ig-photo',
                caption: 'Photo one',
                media_type: 'IMAGE',
                media_product_type: 'FEED',
                permalink: 'https://instagram.com/p/b',
                timestamp: nowIso,
                like_count: 50,
                comments_count: 5,
              },
            ],
          }),
        };
      }
      if (u.includes('graph.instagram.com/me/insights')) {
        return { ok: true, json: async () => ({ data: [] }) };
      }
      return { ok: false, status: 404 };
    });

    const report = await service.getPlatformReport('user-1', { range: '30d', timezone: 'UTC' });
    const ig = report.platforms.find((x) => x.platform === 'instagram');
    expect(ig?.followersCount).toBe(2000);
    expect(ig?.insights.mediaCountTotal).toBe(42);
    expect(ig?.insights.storyCount).toBe(2);
    expect(ig?.insights.savesTotal).toBe(85);
    expect(ig?.insights.sharesTotal).toBe(45);
    const reel = ig?.insights.mediaBreakdown.find((b) => b.mediaType === 'REEL');
    const post = ig?.insights.mediaBreakdown.find((b) => b.mediaType === 'POST');
    expect(reel).toMatchObject({ count: 1, likes: 100, saves: 75, views: 1200 });
    expect(post).toMatchObject({ count: 1, likes: 50 });
    const top = ig?.topPosts[0];
    expect(top?.mediaType).toBe('REEL');
    expect(top?.savesCount).toBe(75);
    expect(top?.content).toBe('Reel one');
  });

  it('classifies YouTube Shorts and uses platform-reported subscriber delta + day series', async () => {
    const nowIso = new Date().toISOString();
    prisma.socialAccount.findMany.mockResolvedValue([
      { id: 'acc-yt', provider: Platform.YOUTUBE, name: 'Nick YT', avatar: null },
    ]);
    fetchMock.mockImplementation(async (url: string) => {
      const u = String(url);
      if (u.includes('youtubeanalytics.googleapis.com') && u.includes('dimensions=day')) {
        return {
          ok: true,
          json: async () => ({
            rows: [
              [nowIso.slice(0, 10), 500, 3000, 12, 2],
              [nowIso.slice(0, 10), 500, 3000, 12, 2],
            ],
          }),
        };
      }
      if (u.includes('youtubeanalytics.googleapis.com')) {
        return { ok: true, json: async () => ({ rows: [[1000, 6000, 180, 24, 4]] }) };
      }
      if (u.includes('youtube/v3/channels')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                statistics: { subscriberCount: '5000', viewCount: '90000', videoCount: '17' },
                contentDetails: { relatedPlaylists: { uploads: 'UU1' } },
              },
            ],
          }),
        };
      }
      if (u.includes('youtube/v3/playlistItems')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { contentDetails: { videoId: 'short-1' } },
              { contentDetails: { videoId: 'vid-1' } },
            ],
          }),
        };
      }
      if (u.includes('youtube/v3/videos')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: 'short-1',
                snippet: { title: 'Quick tip #Shorts', description: 'desc', publishedAt: nowIso },
                statistics: { viewCount: '800', likeCount: '60', commentCount: '3' },
                contentDetails: { duration: 'PT30S' },
              },
              {
                id: 'vid-1',
                snippet: { title: 'Long video', description: 'desc2', publishedAt: nowIso },
                statistics: { viewCount: '200', likeCount: '10', commentCount: '1' },
                contentDetails: { duration: 'PT12M30S' },
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404 };
    });

    const report = await service.getPlatformReport('user-1', { range: '30d', timezone: 'UTC' });
    const yt = report.platforms.find((x) => x.platform === 'youtube');
    expect(yt?.followersCount).toBe(5000);
    expect(yt?.audienceKind).toBe('SUBSCRIBERS');
    expect(yt?.followerDelta).toBe(20);
    expect(yt?.insights.audienceDeltaSource).toBe('platform');
    expect(yt?.insights.channelViewsTotal).toBe(90000);
    expect(yt?.insights.reactionsTotal).toBe(70);
    expect(yt?.insights.commentsTotal).toBe(4);
    expect(yt?.insights.avgContentDurationSec).toBe(390);
    expect(yt?.insights.channelVideoCount).toBe(17);
    const short = yt?.insights.mediaBreakdown.find((b) => b.mediaType === 'SHORT');
    const video = yt?.insights.mediaBreakdown.find((b) => b.mediaType === 'VIDEO_POST');
    expect(short).toMatchObject({ count: 1, views: 800 });
    expect(video).toMatchObject({ count: 1, views: 200 });
    expect(yt?.topPosts[0]?.mediaType).toBe('SHORT');
    const seriesPoint = yt?.insights.dailySeries.find((d) => d.audienceGained !== null);
    expect(seriesPoint?.audienceGained).toBe(24);
    expect(seriesPoint?.audienceLost).toBe(4);
  });

  it('marks LinkedIn as under development in Platform Report without fetching or surfacing LinkedIn posts', async () => {
    const nowIso = new Date().toISOString();
    prisma.socialAccount.findMany.mockResolvedValue([
      {
        id: 'acc-li',
        provider: Platform.LINKEDIN,
        providerId: 'li-user-1',
        name: 'Nick Li',
        avatar: null,
      },
    ]);
    prisma.socialPost.findMany.mockResolvedValue([
      {
        id: 'db-li-1',
        platform: Platform.LINKEDIN,
        title: 'Launch',
        content: 'We launched',
        externalPostId: 'share123',
        externalUrl: 'https://linkedin.com/feed/update/urn:li:share:share123',
        publishAt: new Date(nowIso),
        updatedAt: new Date(nowIso),
        likesCount: 42,
        commentsCount: 7,
        sharesCount: 3,
        viewCount: 1500,
        analyticsSyncedAt: null,
      },
    ]);

    const report = await service.getPlatformReport('user-1', { range: '30d', timezone: 'UTC' });
    const li = report.platforms.find((x) => x.platform === 'linkedin');

    expect(li?.postsPublished).toBe(0);
    expect(li?.followersCount).toBeNull();
    expect(li?.accountReach).toBeNull();
    expect(li?.topPosts).toEqual([]);
    expect(li?.insights.scopeNotice).toBe('LinkedIn Platform Report is under development.');
    expect(report.topPosts).toEqual([]);
    expect(report.kpis.totalPosts).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects invalid custom date range requests', async () => {
    await expect(service.getPlatformReport('user-1', { range: 'custom' })).rejects.toThrow(
      BadRequestException,
    );

    await expect(
      service.getPlatformReport('user-1', {
        range: 'custom',
        startDate: '2026-12-15',
        endDate: '2026-12-10',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
