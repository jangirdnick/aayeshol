import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DRIVE_MAX_FILE_SIZE_BYTES, GOOGLE_OAUTH_TOKEN_URL } from '../../drive/drive.constants.js';
import { DriveService } from '../../drive/drive.service.js';
import { SocialService } from '../../social/social.service.js';
import type {
  PublishExecutionInput,
  PublishExecutionOutput,
  SocialPlatformPublisher,
} from './publisher.interface.js';

@Injectable()
export class YoutubePublisherService implements SocialPlatformPublisher {
  private readonly logger = new Logger(YoutubePublisherService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly socialService: SocialService,
    private readonly driveService: DriveService,
  ) {}

  private async resolveGoogleAccessToken(accountId: string): Promise<string> {
    const tokens = await this.socialService.getDecryptedTokens(accountId);
    const isExpired = tokens.tokenExpiry && tokens.tokenExpiry.getTime() <= Date.now() + 60_000;

    if (!isExpired || !tokens.refreshToken) {
      return tokens.accessToken;
    }

    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = this.configService.get<string>('GOOGLE_CLIENT_SECRET');
    if (!clientId || !clientSecret) {
      return tokens.accessToken;
    }

    const params = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!res.ok) {
      this.logger.warn(`Google OAuth refresh failed (${res.status}); using existing token.`);
      return tokens.accessToken;
    }

    const refreshed = (await res.json()) as { access_token: string; expires_in?: number };
    await this.socialService.updateRefreshedAccessToken(
      accountId,
      refreshed.access_token,
      refreshed.expires_in ?? 3600,
    );
    return refreshed.access_token;
  }

  private async uploadVideoBytes(
    accessToken: string,
    title: string,
    description: string,
    mimeType: string,
    buffer: Buffer,
  ): Promise<PublishExecutionOutput> {
    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(buffer.byteLength),
          'X-Upload-Content-Type': mimeType,
        },
        body: JSON.stringify({
          snippet: {
            title: title.slice(0, 100),
            description,
          },
          status: {
            privacyStatus: 'public',
          },
        }),
      },
    );

    if (!initRes.ok) {
      const errText = await initRes.text();
      throw new BadRequestException(
        `YouTube upload initialization failed (${initRes.status}): ${errText}`,
      );
    }

    const uploadLocation = initRes.headers.get('location');
    if (!uploadLocation) {
      throw new BadRequestException('YouTube upload location header missing.');
    }

    const uploadRes = await fetch(uploadLocation, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Length': String(buffer.byteLength),
      },
      body: new Uint8Array(buffer),
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new BadRequestException(
        `YouTube video upload failed (${uploadRes.status}): ${errText}`,
      );
    }

    const uploaded = (await uploadRes.json()) as { id?: string };
    const videoId = uploaded.id;
    if (!videoId) {
      throw new BadRequestException('YouTube upload did not return a video ID.');
    }

    return {
      externalPostId: videoId,
      externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  async publish(input: PublishExecutionInput): Promise<PublishExecutionOutput> {
    const publicVideoUrl = input.mediaUrls.find((u) => /^https?:\/\//i.test(u));
    const hasDriveFile = input.driveFileIds.length > 0;

    if (!hasDriveFile && !publicVideoUrl) {
      throw new BadRequestException(
        'YouTube publishing requires a video or Short attached from Google Drive or a video URL.',
      );
    }

    const accessToken = await this.resolveGoogleAccessToken(input.accountId);

    if (hasDriveFile) {
      const retrieved = await this.driveService.downloadToTempFile(
        input.userId,
        input.driveFileIds[0],
      );
      try {
        if (retrieved.category !== 'video') {
          throw new BadRequestException(
            `YouTube requires a video asset, but received ${retrieved.mimeType}.`,
          );
        }
        const videoTitle = input.title?.trim() || retrieved.name || 'Untitled Video';
        return await this.uploadVideoBytes(
          accessToken,
          videoTitle,
          input.formattedText,
          retrieved.mimeType,
          retrieved.buffer,
        );
      } finally {
        await retrieved.cleanup();
      }
    }

    // Fallback: download video from provided HTTPS mediaUrl
    const urlRes = await fetch(publicVideoUrl!, { signal: AbortSignal.timeout(30_000) });
    if (!urlRes.ok) {
      throw new BadRequestException(`Failed to download video from mediaUrl (${urlRes.status}).`);
    }

    const contentType = urlRes.headers.get('content-type') || 'video/mp4';
    if (!contentType.startsWith('video/')) {
      throw new BadRequestException(
        `YouTube requires a video MIME type, but mediaUrl returned ${contentType}.`,
      );
    }

    const arrayBuf = await urlRes.arrayBuffer();
    if (arrayBuf.byteLength > DRIVE_MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Video exceeds the maximum upload size limit.');
    }

    const videoTitle = input.title?.trim() || 'Untitled Video';
    return this.uploadVideoBytes(
      accessToken,
      videoTitle,
      input.formattedText,
      contentType,
      Buffer.from(arrayBuf),
    );
  }
}
