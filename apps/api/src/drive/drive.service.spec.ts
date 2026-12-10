import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import * as fs from 'node:fs/promises';
import { DriveTempStorageService } from './drive-temp-storage.service.js';
import { DriveService } from './drive.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { SocialService } from '../social/social.service.js';

describe('Phase 1 — DriveTempStorageService & DriveService', () => {
  let configService: ConfigService;
  let tempStorage: DriveTempStorageService;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        const env: Record<string, string> = {
          YOUTUBE_CLIENT_ID: 'yt-client-id',
          YOUTUBE_CLIENT_SECRET: 'yt-client-secret',
          DRIVE_TEMP_TTL_MS: '10000',
        };
        return env[key];
      }),
    } as unknown as ConfigService;

    tempStorage = new DriveTempStorageService(configService);
  });

  afterEach(async () => {
    await tempStorage.onModuleDestroy();
    vi.restoreAllMocks();
  });

  it('writes temp buffer to disk and deletes file immediately on cleanup()', async () => {
    const { filePath, cleanup } = await tempStorage.writeTempBuffer(
      Buffer.from('hello-png'),
      '.png',
    );

    expect(tempStorage.getActiveCount()).toBe(1);
    const content = await fs.readFile(filePath, 'utf8');
    expect(content).toBe('hello-png');

    await cleanup();
    expect(tempStorage.getActiveCount()).toBe(0);
    await expect(fs.access(filePath)).rejects.toThrow();
  });

  it('rejects unauthenticated/unconnected Drive access with ForbiddenException', async () => {
    const prisma = {
      socialAccount: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const socialService = {} as SocialService;
    const driveService = new DriveService(prisma, socialService, tempStorage, configService);

    await expect(driveService.listMediaFiles('user-1', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects Drive API 403 insufficient permissions with ForbiddenException', async () => {
    const prisma = {
      socialAccount: {
        findFirst: vi.fn().mockResolvedValue({ id: 'acc-1' }),
      },
    } as unknown as PrismaService;

    const socialService = {
      getDecryptedTokens: vi.fn().mockResolvedValue({
        accessToken: 'valid-token',
        refreshToken: null,
        tokenExpiry: new Date(Date.now() + 3600_000),
      }),
    } as unknown as SocialService;

    const driveService = new DriveService(prisma, socialService, tempStorage, configService);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 403 }));

    await expect(driveService.listMediaFiles('user-1', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('validates file metadata and rejects unsupported MIME types or oversized files', async () => {
    const prisma = {
      socialAccount: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'acc-1',
          tokenData: { scope: 'https://www.googleapis.com/auth/drive.readonly' },
        }),
      },
    } as unknown as PrismaService;

    const socialService = {
      getDecryptedTokens: vi.fn().mockResolvedValue({
        accessToken: 'valid-token',
        refreshToken: null,
        tokenExpiry: new Date(Date.now() + 3600_000),
      }),
    } as unknown as SocialService;

    const driveService = new DriveService(prisma, socialService, tempStorage, configService);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'driveFileId12345',
          name: 'archive.zip',
          mimeType: 'application/zip',
          size: '1024',
        }),
        { status: 200 },
      ),
    );

    await expect(
      driveService.getAuthorizedFileMetadata('user-1', 'driveFileId12345'),
    ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'driveFileId12345',
          name: 'huge.mp4',
          mimeType: 'video/mp4',
          size: String(50 * 1024 * 1024),
        }),
        { status: 200 },
      ),
    );

    await expect(
      driveService.getAuthorizedFileMetadata('user-1', 'driveFileId12345'),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 404 }));

    await expect(
      driveService.getAuthorizedFileMetadata('user-1', 'driveFileId12345'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('downloads authorized Drive file to TTL temp file and cleans up cleanly', async () => {
    const prisma = {
      socialAccount: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'acc-1',
          tokenData: { scope: 'https://www.googleapis.com/auth/drive.readonly' },
        }),
      },
    } as unknown as PrismaService;

    const socialService = {
      getDecryptedTokens: vi.fn().mockResolvedValue({
        accessToken: 'valid-token',
        refreshToken: null,
        tokenExpiry: new Date(Date.now() + 3600_000),
      }),
    } as unknown as SocialService;

    const driveService = new DriveService(prisma, socialService, tempStorage, configService);

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'driveFileId12345',
            name: 'screenshot.png',
            mimeType: 'image/png',
            size: '12',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(Buffer.from('png-bytes-ok'), { status: 200 }));

    const retrieved = await driveService.downloadToTempFile('user-1', 'driveFileId12345');
    expect(retrieved.category).toBe('image');
    expect(retrieved.buffer.toString('utf8')).toBe('png-bytes-ok');
    expect(tempStorage.getActiveCount()).toBe(1);

    await retrieved.cleanup();
    expect(tempStorage.getActiveCount()).toBe(0);
    await expect(fs.access(retrieved.tempFilePath)).rejects.toThrow();
  });
});
