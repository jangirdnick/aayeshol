import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MailService } from '../infrastructure/mail/mail.service.js';
import type { SocialService } from './social.service.js';
import { Platform } from '../generated/prisma/enums.js';
import { SocialTokenRefreshService } from './social-token-refresh.service.js';

describe('SocialTokenRefreshService (T9 provider filtering)', () => {
  let service: SocialTokenRefreshService;
  let prisma: { socialToken: { findMany: ReturnType<typeof vi.fn> } };
  let config: ConfigService;
  let socialService: {
    getDecryptedTokens: ReturnType<typeof vi.fn>;
    updateRefreshedAccessToken: ReturnType<typeof vi.fn>;
  };
  let mailService: { sendEmail: ReturnType<typeof vi.fn> };
  let fetchMock: ReturnType<typeof vi.fn>;

  const envMap: Record<string, string> = {
    YOUTUBE_CLIENT_ID: 'yt-client-id',
    YOUTUBE_CLIENT_SECRET: 'yt-client-secret',
    TWITTER_CLIENT_ID: 'x-client-id',
    TWITTER_CLIENT_SECRET: 'x-client-secret',
  };

  beforeEach(() => {
    prisma = {
      socialToken: {
        findMany: vi.fn(),
      },
    };

    config = {
      get: vi.fn((key: string) => envMap[key]),
    } as unknown as ConfigService;

    socialService = {
      getDecryptedTokens: vi.fn(),
      updateRefreshedAccessToken: vi.fn().mockResolvedValue(undefined),
    };

    mailService = {
      sendEmail: vi.fn().mockResolvedValue(undefined),
    };

    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    service = new SocialTokenRefreshService(
      prisma as unknown as PrismaService,
      config,
      socialService as unknown as SocialService,
      mailService as unknown as MailService,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('auto-refreshes YOUTUBE and skips X_TWITTER while Coming Soon', async () => {
    const expiry = new Date(Date.now() + 3600_000);
    prisma.socialToken.findMany.mockResolvedValue([
      {
        tokenExpiry: expiry,
        socialAccount: {
          id: 'acc-yt',
          provider: Platform.YOUTUBE,
          user: { id: 'u1', name: 'Nick', email: 'nick@example.com' },
        },
      },
      {
        tokenExpiry: expiry,
        socialAccount: {
          id: 'acc-x',
          provider: Platform.X_TWITTER,
          user: { id: 'u1', name: 'Nick', email: 'nick@example.com' },
        },
      },
    ]);

    socialService.getDecryptedTokens.mockResolvedValueOnce({
      accessToken: 'yt-old',
      refreshToken: 'yt-refresh',
    });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'yt-new', expires_in: 3600 }),
    });

    const result = await service.runSweep();

    expect(result).toEqual({ refreshed: 1, alerted: 0, failed: 0 });
    expect(socialService.updateRefreshedAccessToken).toHaveBeenCalledTimes(1);
    expect(socialService.updateRefreshedAccessToken).toHaveBeenCalledWith('acc-yt', 'yt-new', 3600);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://oauth2.googleapis.com/token');
    expect(mailService.sendEmail).not.toHaveBeenCalled();
  });

  it('skips auto-refresh for LINKEDIN and INSTAGRAM with debug log and sends T3b expiry alerts', async () => {
    const expiry = new Date(Date.now() + 24 * 3600_000);
    prisma.socialToken.findMany.mockResolvedValue([
      {
        tokenExpiry: expiry,
        socialAccount: {
          id: 'acc-li',
          provider: Platform.LINKEDIN,
          user: { id: 'u1', name: 'Nick', email: 'nick@example.com' },
        },
      },
      {
        tokenExpiry: expiry,
        socialAccount: {
          id: 'acc-ig',
          provider: Platform.INSTAGRAM,
          user: { id: 'u1', name: 'Nick', email: 'nick@example.com' },
        },
      },
    ]);

    const debugSpy = vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});

    const first = await service.runSweep();
    const second = await service.runSweep();

    expect(first).toEqual({ refreshed: 0, alerted: 2, failed: 0 });
    // Deduplicated per account + expiry
    expect(second).toEqual({ refreshed: 0, alerted: 0, failed: 0 });
    expect(socialService.getDecryptedTokens).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mailService.sendEmail).toHaveBeenCalledTimes(2);
    expect(debugSpy).toHaveBeenCalledWith(
      expect.stringContaining('Skipping auto-refresh for LINKEDIN account acc-li'),
    );
    expect(debugSpy).toHaveBeenCalledWith(
      expect.stringContaining('Skipping auto-refresh for INSTAGRAM account acc-ig'),
    );
  });

  it('counts failure and alerts when an eligible provider lacks a refresh token', async () => {
    const expiry = new Date(Date.now() + 3600_000);
    prisma.socialToken.findMany.mockResolvedValue([
      {
        tokenExpiry: expiry,
        socialAccount: {
          id: 'acc-yt-no-rt',
          provider: Platform.YOUTUBE,
          user: { id: 'u1', name: 'Nick', email: 'nick@example.com' },
        },
      },
    ]);

    socialService.getDecryptedTokens.mockResolvedValueOnce({
      accessToken: 'yt-old',
      refreshToken: null,
    });

    const result = await service.runSweep();

    expect(result).toEqual({ refreshed: 0, alerted: 1, failed: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mailService.sendEmail).toHaveBeenCalledTimes(1);
  });
});
