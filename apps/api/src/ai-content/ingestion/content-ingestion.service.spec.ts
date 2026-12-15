import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContentIngestionService } from './content-ingestion.service.js';
import type { MediaVisionService } from './media-vision.service.js';
import type { DriveService, RetrievedTempDriveMedia } from '../../drive/drive.service.js';

describe('Phase 5 — ContentIngestionService + Drive TTL Cleanup (URL ingestion Coming Soon)', () => {
  let mediaVision: MediaVisionService;
  let driveService: DriveService;
  let service: ContentIngestionService;

  beforeEach(() => {
    mediaVision = {
      analyzeDriveMediaBuffer: vi.fn().mockResolvedValue('Drive vision analysis'),
    } as unknown as MediaVisionService;

    driveService = {
      downloadToTempFile: vi.fn(),
    } as unknown as DriveService;

    service = new ContentIngestionService(mediaVision, driveService);
  });

  it('ingests Tone DNA Google Drive file IDs and always runs temp cleanup()', async () => {
    const cleanupMock = vi.fn().mockResolvedValue(undefined);
    const fakeRetrieved: RetrievedTempDriveMedia = {
      fileId: 'driveFileId12345',
      name: 'tweet-screenshot.png',
      mimeType: 'image/png',
      category: 'image',
      size: 128,
      buffer: Buffer.from('img'),
      tempFilePath: '/tmp/fake.png',
      expiresAt: Date.now() + 60_000,
      cleanup: cleanupMock,
    };

    vi.mocked(driveService.downloadToTempFile).mockResolvedValueOnce(fakeRetrieved);

    const output = await service.ingestToneDna(
      { drive_file_ids: ['driveFileId12345'], sample_text: 'Punchy hooks' },
      'user-123',
    );

    expect(driveService.downloadToTempFile).toHaveBeenCalledWith('user-123', 'driveFileId12345');
    expect(mediaVision.analyzeDriveMediaBuffer).toHaveBeenCalledWith(
      fakeRetrieved,
      'tone',
      undefined,
    );
    expect(cleanupMock).toHaveBeenCalledTimes(1);
    expect(output).toContain('Drive vision analysis');
    expect(output).toContain('Punchy hooks');
  });

  it('guarantees temp cleanup() even if MediaVisionService throws an error', async () => {
    const cleanupMock = vi.fn().mockResolvedValue(undefined);
    const fakeRetrieved: RetrievedTempDriveMedia = {
      fileId: 'driveFileId99999',
      name: 'diagram.png',
      mimeType: 'image/png',
      category: 'image',
      size: 256,
      buffer: Buffer.from('img'),
      tempFilePath: '/tmp/fake2.png',
      expiresAt: Date.now() + 60_000,
      cleanup: cleanupMock,
    };

    vi.mocked(driveService.downloadToTempFile).mockResolvedValueOnce(fakeRetrieved);
    vi.mocked(mediaVision.analyzeDriveMediaBuffer).mockRejectedValueOnce(
      new Error('Vision provider down'),
    );

    const summaries = await service.analyzeAttachedMedia([], ['driveFileId99999'], 'user-123');

    expect(cleanupMock).toHaveBeenCalledTimes(1);
    expect(summaries[0]).toContain('diagram.png');
  });

  it('ignores structured Tone DNA reference/screenshot URLs (Coming Soon) but keeps sample text', async () => {
    const output = await service.ingestToneDna(
      {
        reference_urls: ['https://www.youtube.com/watch?v=abc123'],
        screenshot_urls: ['https://cdn.example.com/shot.png'],
        sample_text: 'My punchy voice',
      },
      'user-123',
    );

    expect(output).toContain('My punchy voice');
    expect(output).not.toContain('youtube.com');
    expect(output).not.toContain('cdn.example.com');
  });

  it('marks array-shorthand URL items as Coming Soon instead of fetching them', async () => {
    const output = await service.ingestToneDna(
      ['https://www.instagram.com/reel/XYZ/', 'plain sample sentence here'] as never,
      'user-123',
    );

    expect(output).toContain('URL Coming Soon');
    expect(output).toContain('plain sample sentence here');
  });

  it('ignores attached media URLs (Coming Soon)', async () => {
    const summaries = await service.analyzeAttachedMedia(
      ['https://www.youtube.com/watch?v=abc123', 'https://cdn.example.com/clip.mp4'],
      [],
      'user-123',
    );

    expect(summaries).toEqual([]);
    expect(mediaVision.analyzeDriveMediaBuffer).not.toHaveBeenCalled();
  });
});
