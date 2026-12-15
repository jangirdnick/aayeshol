import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveService } from '../../drive/drive.service.js';
import type { SocialService } from '../../social/social.service.js';
import { InstagramPublisherService } from './instagram.publisher.js';

describe('InstagramPublisherService', () => {
  let service: InstagramPublisherService;
  let configService: { get: ReturnType<typeof vi.fn> };
  let socialService: { getDecryptedTokens: ReturnType<typeof vi.fn> };
  let driveService: { getAuthorizedFileMetadata: ReturnType<typeof vi.fn> };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === 'API_PUBLIC_URL') return 'https://api.aayeshol.example';
        if (key === 'JWT_SECRET') return 'test-secret';
        return undefined;
      }),
    };
    socialService = {
      getDecryptedTokens: vi.fn().mockResolvedValue({ accessToken: 'ig-token-123' }),
    };
    driveService = {
      getAuthorizedFileMetadata: vi.fn().mockResolvedValue({ category: 'image' }),
    };

    service = new InstagramPublisherService(
      configService as unknown as ConfigService,
      socialService as unknown as SocialService,
      driveService as unknown as DriveService,
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('publishes a single image and persists its Instagram permalink', async () => {
    const fetchMock = vi
      .fn()
      // 1. Create single image container
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'cont-single-1' }), { status: 200 }))
      // 2. Publish container
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ig-post-1' }), { status: 200 }))
      // 3. Fetch permalink
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ permalink: 'https://www.instagram.com/p/ABC123/' }), {
          status: 200,
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await service.publish({
      userId: 'user-1',
      accountId: 'acc-ig',
      providerId: 'ig-user-1',
      formattedText: 'Single image caption',
      mediaUrls: ['https://cdn.example.com/photo1.jpg'],
      driveFileIds: [],
    });

    expect(result).toEqual({
      externalPostId: 'ig-post-1',
      externalUrl: 'https://www.instagram.com/p/ABC123/',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('succeeds gracefully without externalUrl when permalink lookup fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'cont-1' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ig-post-2' }), { status: 200 }))
      .mockResolvedValueOnce(new Response('Permalinks unavailable', { status: 500 }));
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await service.publish({
      userId: 'user-1',
      accountId: 'acc-ig',
      providerId: 'ig-user-1',
      formattedText: 'Graceful permalink test',
      mediaUrls: ['https://cdn.example.com/photo1.jpg'],
      driveFileIds: [],
    });

    expect(result).toEqual({
      externalPostId: 'ig-post-2',
      externalUrl: undefined,
    });
  });

  it('publishes all selected Drive images as an Instagram Carousel and saves permalink', async () => {
    const fetchMock = vi
      .fn()
      // Child 1
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'child-1' }), { status: 200 }))
      // Child 2
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'child-2' }), { status: 200 }))
      // Child 3 (URL image)
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'child-3' }), { status: 200 }))
      // Parent CAROUSEL container
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'carousel-1' }), { status: 200 }))
      // Wait for carousel status
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status_code: 'FINISHED' }), { status: 200 }),
      )
      // media_publish
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'ig-carousel-live-1' }), { status: 200 }),
      )
      // Permalink lookup
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ permalink: 'https://www.instagram.com/p/CAROUSEL99/' }), {
          status: 200,
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await service.publish({
      userId: 'user-1',
      accountId: 'acc-ig',
      providerId: 'ig-user-1',
      formattedText: 'Carousel caption',
      mediaUrls: ['https://cdn.example.com/extra.jpg'],
      driveFileIds: ['driveFileId_11111', 'driveFileId_22222'],
    });

    expect(driveService.getAuthorizedFileMetadata).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      externalPostId: 'ig-carousel-live-1',
      externalUrl: 'https://www.instagram.com/p/CAROUSEL99/',
    });

    // Verify parent carousel creation payload includes all 3 children
    const carouselCall = fetchMock.mock.calls[3];
    const carouselBody = String((carouselCall[1] as RequestInit).body);
    expect(carouselBody).toContain('media_type=CAROUSEL');
    expect(carouselBody).toContain('children=child-1%2Cchild-2%2Cchild-3');
  });

  it('rejects more than 10 media items for Instagram Carousel', async () => {
    driveService.getAuthorizedFileMetadata.mockResolvedValue({ category: 'image' });

    await expect(
      service.publish({
        userId: 'user-1',
        accountId: 'acc-ig',
        providerId: 'ig-user-1',
        formattedText: 'Too many',
        mediaUrls: [],
        driveFileIds: Array.from({ length: 11 }, (_, i) => `driveFileId_${i}`),
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
