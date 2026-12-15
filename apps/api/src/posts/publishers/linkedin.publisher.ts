import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocialService } from '../../social/social.service.js';
import { DriveService } from '../../drive/drive.service.js';
import type {
  PublishExecutionInput,
  PublishExecutionOutput,
  SocialPlatformPublisher,
} from './publisher.interface.js';
import { downloadMediaFromUrl } from '../utils/url-media.util.js';

interface LinkedInVideoPartInstruction {
  uploadUrl?: string;
  firstByte?: number;
  lastByte?: number;
}

@Injectable()
export class LinkedInPublisherService implements SocialPlatformPublisher {
  private readonly logger = new Logger(LinkedInPublisherService.name);
  private readonly linkedInVersion: string;

  // Polling budget for LinkedIn video transcoding (WAITING_UPLOAD/PROCESSING → AVAILABLE).
  // Kept as fields so tests can shrink them.
  private videoPollIntervalMs = 5_000;
  private videoProcessingTimeoutMs = 3 * 60_000;

  constructor(
    private readonly configService: ConfigService,
    private readonly socialService: SocialService,
    private readonly driveService: DriveService,
  ) {
    this.linkedInVersion = this.configService.get<string>('LINKEDIN_API_VERSION') || '202611';
  }

  private restHeaders(accessToken: string): Record<string, string> {
    return {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Linkedin-Version': this.linkedInVersion,
      'X-Restli-Protocol-Version': '2.0.0',
    };
  }

  private isVideo(mimeType: string, category?: string): boolean {
    return category === 'video' || mimeType.toLowerCase().startsWith('video/');
  }

  /**
   * Uploads a Drive file with the mechanism matching its real media type.
   * Videos MUST go through the Videos API (/rest/videos): sending video bytes
   * to the Images API (/rest/images) yields an image URN for an asset that
   * fails ingestion, and LinkedIn then silently drops the resulting post —
   * the API reports success, but nothing ever appears on the profile/feed.
   */
  private async uploadDriveMedia(
    accessToken: string,
    personUrn: string,
    userId: string,
    fileId: string,
  ): Promise<string> {
    const retrieved = await this.driveService.downloadToTempFile(userId, fileId);
    try {
      if (this.isVideo(retrieved.mimeType, retrieved.category)) {
        return await this.uploadVideoBytes(accessToken, personUrn, retrieved.buffer);
      }
      return await this.uploadImageBytes(
        accessToken,
        personUrn,
        retrieved.buffer,
        retrieved.mimeType,
      );
    } finally {
      await retrieved.cleanup();
    }
  }

  private async uploadImageBytes(
    accessToken: string,
    personUrn: string,
    buffer: Buffer,
    mimeType: string,
  ): Promise<string> {
    const initRes = await fetch('https://api.linkedin.com/rest/images?action=initializeUpload', {
      method: 'POST',
      headers: this.restHeaders(accessToken),
      body: JSON.stringify({
        initializeUploadRequest: {
          owner: personUrn,
        },
      }),
    });

    if (!initRes.ok) {
      const text = await initRes.text();
      throw new BadRequestException(`LinkedIn image init failed (${initRes.status}): ${text}`);
    }

    const initData = (await initRes.json()) as {
      value?: { uploadUrl?: string; image?: string };
    };
    const uploadUrl = initData.value?.uploadUrl;
    const imageUrn = initData.value?.image;

    if (!uploadUrl || !imageUrn) {
      throw new BadRequestException('LinkedIn image upload URL missing.');
    }

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': mimeType,
      },
      body: new Uint8Array(buffer),
    });

    if (!putRes.ok) {
      throw new BadRequestException(`LinkedIn binary image upload failed (${putRes.status}).`);
    }

    return imageUrn;
  }

  /**
   * LinkedIn Videos API (multipart):
   *  1. POST /rest/videos?action=initializeUpload  {owner, fileSizeBytes, uploadCaptions, uploadThumbnail}
   *  2. PUT each byte-range part from `uploadInstructions` to its signed URL
   *     (application/octet-stream, no OAuth header), collecting the ETag per part
   *  3. POST /rest/videos?action=finalizeUpload    {video, uploadToken, uploadedPartIds}
   *  4. Poll GET /rest/videos/{urn} until status is AVAILABLE — a post created
   *     against a still-PROCESSING (or failed) video is not served on LinkedIn.
   */
  private async uploadVideoBytes(
    accessToken: string,
    personUrn: string,
    buffer: Buffer,
  ): Promise<string> {
    if (buffer.byteLength === 0) {
      throw new BadRequestException('LinkedIn video upload received an empty file.');
    }

    const initRes = await fetch('https://api.linkedin.com/rest/videos?action=initializeUpload', {
      method: 'POST',
      headers: this.restHeaders(accessToken),
      body: JSON.stringify({
        initializeUploadRequest: {
          owner: personUrn,
          fileSizeBytes: buffer.byteLength,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      }),
    });

    if (!initRes.ok) {
      const text = await initRes.text();
      throw new BadRequestException(`LinkedIn video init failed (${initRes.status}): ${text}`);
    }

    const initData = (await initRes.json()) as {
      value?: {
        video?: string;
        uploadToken?: string;
        uploadInstructions?: LinkedInVideoPartInstruction[];
      };
    };
    const value = initData.value;
    const videoUrn = value?.video;
    const instructions = value?.uploadInstructions ?? [];

    if (!videoUrn || instructions.length === 0) {
      throw new BadRequestException('LinkedIn video upload instructions missing.');
    }

    const uploadedPartIds: string[] = [];
    for (const part of instructions) {
      const { uploadUrl, firstByte, lastByte } = part;
      if (
        !uploadUrl ||
        typeof firstByte !== 'number' ||
        typeof lastByte !== 'number' ||
        firstByte < 0 ||
        lastByte < firstByte ||
        lastByte >= buffer.byteLength
      ) {
        throw new BadRequestException(
          `LinkedIn video upload instruction invalid (bytes ${firstByte}-${lastByte} of ${buffer.byteLength}).`,
        );
      }

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(buffer.subarray(firstByte, lastByte + 1)),
      });

      if (!putRes.ok) {
        const text = await putRes.text().catch(() => '');
        throw new BadRequestException(
          `LinkedIn video part upload failed (${putRes.status}) for bytes ${firstByte}-${lastByte}: ${text}`,
        );
      }

      const etag = putRes.headers.get('etag')?.replace(/^W\//, '').replace(/^"|"$/g, '');
      if (!etag) {
        throw new BadRequestException(
          `LinkedIn video part upload returned no ETag for bytes ${firstByte}-${lastByte}.`,
        );
      }
      uploadedPartIds.push(etag);
    }

    const finalizeRes = await fetch('https://api.linkedin.com/rest/videos?action=finalizeUpload', {
      method: 'POST',
      headers: this.restHeaders(accessToken),
      body: JSON.stringify({
        finalizeUploadRequest: {
          video: videoUrn,
          uploadToken: value?.uploadToken ?? '',
          uploadedPartIds,
        },
      }),
    });

    if (!finalizeRes.ok) {
      const text = await finalizeRes.text();
      throw new BadRequestException(
        `LinkedIn video finalize failed (${finalizeRes.status}): ${text}`,
      );
    }

    await this.waitForVideoAvailable(accessToken, videoUrn);
    return videoUrn;
  }

  private async waitForVideoAvailable(accessToken: string, videoUrn: string): Promise<void> {
    const deadline = Date.now() + this.videoProcessingTimeoutMs;
    let lastStatus = 'UNKNOWN';

    for (;;) {
      const res = await fetch(
        `https://api.linkedin.com/rest/videos/${encodeURIComponent(videoUrn)}`,
        { method: 'GET', headers: this.restHeaders(accessToken) },
      );

      if (!res.ok) {
        const text = await res.text();
        throw new BadRequestException(
          `LinkedIn video status check failed (${res.status}) for ${videoUrn}: ${text}`,
        );
      }

      const data = (await res.json()) as { status?: string; processingFailureReason?: string };
      lastStatus = data.status ?? lastStatus;

      if (lastStatus === 'AVAILABLE') {
        this.logger.debug(`LinkedIn video ${videoUrn} is AVAILABLE.`);
        return;
      }
      if (lastStatus === 'PROCESSING_FAILED') {
        throw new BadRequestException(
          `LinkedIn video processing failed for ${videoUrn}: ${data.processingFailureReason ?? 'unknown reason'} (unsupported format/codec or corrupt file — LinkedIn video posts require an MP4 file).`,
        );
      }

      if (Date.now() >= deadline) {
        throw new BadRequestException(
          `LinkedIn video ${videoUrn} was still ${lastStatus} after ${Math.round(this.videoProcessingTimeoutMs / 1000)}s; aborting instead of creating an invisible post.`,
        );
      }

      await new Promise((resolve) => setTimeout(resolve, this.videoPollIntervalMs));
    }
  }

  async publish(input: PublishExecutionInput): Promise<PublishExecutionOutput> {
    const { accessToken } = await this.socialService.getDecryptedTokens(input.accountId);
    const authorUrn = `urn:li:person:${input.providerId}`;

    let mediaUrn: string | undefined;
    if (input.driveFileIds.length > 0) {
      mediaUrn = await this.uploadDriveMedia(
        accessToken,
        authorUrn,
        input.userId,
        input.driveFileIds[0],
      );
    } else {
      const publicMediaUrl = input.mediaUrls.find((u) => /^https?:\/\//i.test(u.trim()));
      if (publicMediaUrl) {
        const downloaded = await downloadMediaFromUrl(publicMediaUrl.trim());
        mediaUrn =
          downloaded.category === 'video'
            ? await this.uploadVideoBytes(accessToken, authorUrn, downloaded.buffer)
            : await this.uploadImageBytes(
                accessToken,
                authorUrn,
                downloaded.buffer,
                downloaded.mimeType,
              );
      }
    }

    const payload: Record<string, unknown> = {
      author: authorUrn,
      commentary: input.formattedText,
      visibility: 'PUBLIC',
      distribution: {
        feedDistribution: 'MAIN_FEED',
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    };

    if (mediaUrn) {
      payload.content = {
        media: {
          title: input.title || 'Post Attachment',
          id: mediaUrn,
        },
      };
    }

    const res = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: this.restHeaders(accessToken),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new BadRequestException(`LinkedIn publish failed (${res.status}): ${errorText}`);
    }

    const postUrn = res.headers.get('x-restli-id') || `li-${Date.now()}`;
    return {
      externalPostId: postUrn,
      externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`,
    };
  }
}
