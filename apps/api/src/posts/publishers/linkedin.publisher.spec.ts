import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveService } from '../../drive/drive.service.js';
import type { SocialService } from '../../social/social.service.js';
import { LinkedInPublisherService } from './linkedin.publisher.js';

const VIDEO_URN = 'urn:li:video:C5F0VIDEOID1234';
const IMAGE_URN = 'urn:li:image:C5F0IMAGEID1234';
const POST_URN = 'urn:li:share:999888777';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

describe('LinkedInPublisherService', () => {
  let service: LinkedInPublisherService;
  let driveService: { downloadToTempFile: ReturnType<typeof vi.fn> };
  const originalFetch = globalThis.fetch;

  const baseInput = {
    userId: 'user-1',
    accountId: 'acc-li',
    providerId: 'person-1',
    formattedText: 'Hello LinkedIn',
  };

  beforeEach(() => {
    const configService = { get: vi.fn(() => undefined) };
    const socialService = {
      getDecryptedTokens: vi.fn().mockResolvedValue({ accessToken: 'li-token-123' }),
    };
    driveService = { downloadToTempFile: vi.fn() };

    service = new LinkedInPublisherService(
      configService as unknown as ConfigService,
      socialService as unknown as SocialService,
      driveService as unknown as DriveService,
    );
    // Shrink video polling so tests stay fast.
    const internals = service as unknown as {
      videoPollIntervalMs: number;
      videoProcessingTimeoutMs: number;
    };
    internals.videoPollIntervalMs = 1;
    internals.videoProcessingTimeoutMs = 5_000;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('uploads a Drive VIDEO via the Videos API (multipart → finalize → AVAILABLE) and posts the video URN', async () => {
    const buffer = Buffer.alloc(10);
    driveService.downloadToTempFile.mockResolvedValue({
      buffer,
      mimeType: 'video/mp4',
      category: 'video',
      cleanup: vi.fn().mockResolvedValue(undefined),
    });

    const fetchMock = vi
      .fn()
      // 1. initializeUpload (videos, NOT images)
      .mockResolvedValueOnce(
        jsonResponse({
          value: {
            video: VIDEO_URN,
            uploadToken: 'tok-abc',
            uploadInstructions: [
              { uploadUrl: 'https://uploads.example/part-1', firstByte: 0, lastByte: 4 },
              { uploadUrl: 'https://uploads.example/part-2', firstByte: 5, lastByte: 9 },
            ],
          },
        }),
      )
      // 2-3. PUT parts (ETag headers)
      .mockResolvedValueOnce(new Response(null, { status: 201, headers: { etag: '"etag-1"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 201, headers: { etag: '"etag-2"' } }))
      // 4. finalizeUpload
      .mockResolvedValueOnce(jsonResponse({}))
      // 5. poll: still processing
      .mockResolvedValueOnce(jsonResponse({ id: VIDEO_URN, status: 'PROCESSING' }))
      // 6. poll: available
      .mockResolvedValueOnce(jsonResponse({ id: VIDEO_URN, status: 'AVAILABLE' }))
      // 7. create post
      .mockResolvedValueOnce(
        new Response(null, { status: 201, headers: { 'x-restli-id': POST_URN } }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await service.publish({ ...baseInput, mediaUrls: [], driveFileIds: ['file-1'] });

    expect(result.externalPostId).toBe(POST_URN);

    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toBe('https://api.linkedin.com/rest/videos?action=initializeUpload');
    expect(urls.some((u) => u.includes('/rest/images'))).toBe(false);

    const initBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(initBody.initializeUploadRequest).toMatchObject({
      owner: 'urn:li:person:person-1',
      fileSizeBytes: 10,
      uploadCaptions: false,
      uploadThumbnail: false,
    });

    // Parts are exact byte ranges, sent without an OAuth header (signed URLs).
    const part1 = fetchMock.mock.calls[1][1] as RequestInit;
    const part2 = fetchMock.mock.calls[2][1] as RequestInit;
    expect((part1.body as Uint8Array).byteLength).toBe(5);
    expect((part2.body as Uint8Array).byteLength).toBe(5);
    expect(part1.headers).toEqual({ 'Content-Type': 'application/octet-stream' });

    const finalizeBody = JSON.parse(String((fetchMock.mock.calls[3][1] as RequestInit).body));
    expect(finalizeBody.finalizeUploadRequest).toEqual({
      video: VIDEO_URN,
      uploadToken: 'tok-abc',
      uploadedPartIds: ['etag-1', 'etag-2'],
    });

    const postBody = JSON.parse(String((fetchMock.mock.calls[6][1] as RequestInit).body));
    expect(postBody.content.media.id).toBe(VIDEO_URN);
  });

  it('fails the publish instead of creating an invisible post when video processing fails', async () => {
    driveService.downloadToTempFile.mockResolvedValue({
      buffer: Buffer.alloc(4),
      mimeType: 'video/quicktime',
      category: 'video',
      cleanup: vi.fn().mockResolvedValue(undefined),
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          value: {
            video: VIDEO_URN,
            uploadToken: '',
            uploadInstructions: [
              { uploadUrl: 'https://uploads.example/part-1', firstByte: 0, lastByte: 3 },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201, headers: { etag: '"etag-1"' } }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(
        jsonResponse({
          id: VIDEO_URN,
          status: 'PROCESSING_FAILED',
          processingFailureReason: 'UNSUPPORTED_FILE_FORMAT',
        }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    await expect(
      service.publish({ ...baseInput, mediaUrls: [], driveFileIds: ['file-1'] }),
    ).rejects.toThrow(/PROCESSING_FAILED|UNSUPPORTED_FILE_FORMAT/);

    // Post creation must never be attempted.
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u === 'https://api.linkedin.com/rest/posts')).toBe(false);
  });

  it('still uploads a Drive IMAGE via the Images API', async () => {
    driveService.downloadToTempFile.mockResolvedValue({
      buffer: Buffer.from('fake-jpeg-bytes'),
      mimeType: 'image/jpeg',
      category: 'image',
      cleanup: vi.fn().mockResolvedValue(undefined),
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          value: { uploadUrl: 'https://uploads.example/img', image: IMAGE_URN },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(
        new Response(null, { status: 201, headers: { 'x-restli-id': POST_URN } }),
      );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await service.publish({ ...baseInput, mediaUrls: [], driveFileIds: ['file-1'] });

    expect(result.externalPostId).toBe(POST_URN);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.linkedin.com/rest/images?action=initializeUpload',
    );
    const postBody = JSON.parse(String((fetchMock.mock.calls[2][1] as RequestInit).body));
    expect(postBody.content.media.id).toBe(IMAGE_URN);
  });
});
