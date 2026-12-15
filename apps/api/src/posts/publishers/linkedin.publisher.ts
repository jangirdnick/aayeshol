import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocialService } from '../../social/social.service.js';
import { DriveService } from '../../drive/drive.service.js';
import type {
  PublishExecutionInput,
  PublishExecutionOutput,
  SocialPlatformPublisher,
} from './publisher.interface.js';
import { downloadImageFromUrl } from '../utils/url-media.util.js';

@Injectable()
export class LinkedInPublisherService implements SocialPlatformPublisher {
  private readonly linkedInVersion: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly socialService: SocialService,
    private readonly driveService: DriveService,
  ) {
    this.linkedInVersion = this.configService.get<string>('LINKEDIN_API_VERSION') || '202611';
  }

  private async uploadDriveImage(
    accessToken: string,
    personUrn: string,
    userId: string,
    fileId: string,
  ): Promise<string> {
    const retrieved = await this.driveService.downloadToTempFile(userId, fileId);
    try {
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
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Linkedin-Version': this.linkedInVersion,
        'X-Restli-Protocol-Version': '2.0.0',
      },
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

  async publish(input: PublishExecutionInput): Promise<PublishExecutionOutput> {
    const { accessToken } = await this.socialService.getDecryptedTokens(input.accountId);
    const authorUrn = `urn:li:person:${input.providerId}`;

    let imageUrn: string | undefined;
    if (input.driveFileIds.length > 0) {
      imageUrn = await this.uploadDriveImage(
        accessToken,
        authorUrn,
        input.userId,
        input.driveFileIds[0],
      );
    } else {
      const publicImageUrl = input.mediaUrls.find((u) => /^https?:\/\//i.test(u.trim()));
      if (publicImageUrl) {
        const downloaded = await downloadImageFromUrl(publicImageUrl.trim());
        imageUrn = await this.uploadImageBytes(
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

    if (imageUrn) {
      payload.content = {
        media: {
          title: input.title || 'Post Attachment',
          id: imageUrn,
        },
      };
    }

    const res = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Linkedin-Version': this.linkedInVersion,
        'X-Restli-Protocol-Version': '2.0.0',
      },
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
