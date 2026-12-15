import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocialService } from '../../social/social.service.js';
import { DriveService } from '../../drive/drive.service.js';
import type {
  PublishExecutionInput,
  PublishExecutionOutput,
  SocialPlatformPublisher,
} from './publisher.interface.js';

@Injectable()
export class XPublisherService implements SocialPlatformPublisher {
  private readonly logger = new Logger(XPublisherService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly socialService: SocialService,
    private readonly driveService: DriveService,
  ) {}

  private async resolveValidAccessToken(accountId: string): Promise<string> {
    const tokens = await this.socialService.getDecryptedTokens(accountId);
    const isExpired = tokens.tokenExpiry && tokens.tokenExpiry.getTime() <= Date.now() + 60_000;

    if (!isExpired) {
      return tokens.accessToken;
    }

    if (!tokens.refreshToken) {
      return tokens.accessToken;
    }

    const clientId = this.configService.get<string>('X_CLIENT_ID');
    const clientSecret = this.configService.get<string>('X_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      return tokens.accessToken;
    }

    const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    });

    const response = await fetch('https://api.twitter.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      this.logger.warn(`X OAuth token refresh failed (${response.status}); using existing token.`);
      return tokens.accessToken;
    }

    const refreshed = (await response.json()) as {
      access_token: string;
      expires_in?: number;
    };
    await this.socialService.updateRefreshedAccessToken(
      accountId,
      refreshed.access_token,
      refreshed.expires_in ?? 7200,
    );
    return refreshed.access_token;
  }

  private async uploadDriveImage(
    accessToken: string,
    userId: string,
    fileId: string,
  ): Promise<string | null> {
    const retrieved = await this.driveService.downloadToTempFile(userId, fileId);
    try {
      const form = new FormData();
      const blob = new Blob([new Uint8Array(retrieved.buffer)], { type: retrieved.mimeType });
      form.append('media', blob, retrieved.name);
      form.append('media_category', retrieved.category === 'video' ? 'tweet_video' : 'tweet_image');

      const uploadRes = await fetch('https://api.x.com/2/media/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: form,
      });

      if (!uploadRes.ok) {
        const errBody = await uploadRes.text();
        throw new BadRequestException(`X media upload failed (${uploadRes.status}): ${errBody}`);
      }

      const payload = (await uploadRes.json()) as { data?: { id?: string } };
      return payload.data?.id ?? null;
    } finally {
      await retrieved.cleanup();
    }
  }

  async publish(input: PublishExecutionInput): Promise<PublishExecutionOutput> {
    const accessToken = await this.resolveValidAccessToken(input.accountId);
    const mediaIds: string[] = [];

    for (const fileId of input.driveFileIds.slice(0, 4)) {
      const uploadedId = await this.uploadDriveImage(accessToken, input.userId, fileId);
      if (uploadedId) mediaIds.push(uploadedId);
    }

    const body: Record<string, unknown> = {
      text: input.formattedText,
    };

    if (mediaIds.length > 0) {
      body.media = { media_ids: mediaIds };
    }

    if (input.replyToExternalId) {
      body.reply = { in_reply_to_tweet_id: input.replyToExternalId };
    }

    const res = await fetch('https://api.twitter.com/2/tweets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorText = await res.text();
      throw new BadRequestException(`X publish failed (${res.status}): ${errorText}`);
    }

    const data = (await res.json()) as { data?: { id?: string } };
    const tweetId = data.data?.id;
    if (!tweetId) {
      throw new BadRequestException('X publish succeeded without returning a tweet ID.');
    }

    return {
      externalPostId: tweetId,
      externalUrl: `https://x.com/i/web/status/${tweetId}`,
    };
  }
}
