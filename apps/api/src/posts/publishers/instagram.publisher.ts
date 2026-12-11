import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { DriveService } from '../../drive/drive.service.js';
import { SocialService } from '../../social/social.service.js';
import type {
  PublishExecutionInput,
  PublishExecutionOutput,
  SocialPlatformPublisher,
} from './publisher.interface.js';

interface SignedProxyPayload {
  uid: string;
  fid: string;
  exp: number;
}

@Injectable()
export class InstagramPublisherService implements SocialPlatformPublisher {
  private readonly graphBaseUrl = 'https://graph.instagram.com/v21.0';
  private readonly signingSecret: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly socialService: SocialService,
    private readonly driveService: DriveService,
  ) {
    this.signingSecret =
      this.configService.get<string>('JWT_SECRET') ||
      this.configService.get<string>('ENCRYPTION_KEY') ||
      'aayeshol-ig-media-proxy';
  }

  private signProxyToken(userId: string, fileId: string, ttlMs = 5 * 60_000): string {
    const payload: SignedProxyPayload = {
      uid: userId,
      fid: fileId,
      exp: Date.now() + ttlMs,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.signingSecret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyProxyToken(token: string): { userId: string; fileId: string } {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Invalid media proxy token.');
    }
    const [encoded, sig] = parts;
    const expectedSig = createHmac('sha256', this.signingSecret)
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      throw new UnauthorizedException('Invalid media proxy signature.');
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SignedProxyPayload;
    if (!parsed.uid || !parsed.fid || Date.now() > parsed.exp) {
      throw new UnauthorizedException('Media proxy token expired.');
    }
    return { userId: parsed.uid, fileId: parsed.fid };
  }

  async streamSignedDriveMedia(token: string, res: Response): Promise<void> {
    const { userId, fileId } = this.verifyProxyToken(token);
    await this.driveService.streamFilePreview(userId, fileId, res);
  }

  private async waitForContainerReady(
    creationId: string,
    accessToken: string,
    maxAttempts = 10,
    intervalMs = 3_000,
  ): Promise<void> {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const statusRes = await fetch(
        `${this.graphBaseUrl}/${encodeURIComponent(creationId)}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`,
      );
      if (statusRes.ok) {
        const body = (await statusRes.json()) as { status_code?: string };
        if (body.status_code === 'FINISHED' || !body.status_code) {
          return;
        }
        if (body.status_code === 'ERROR' || body.status_code === 'EXPIRED') {
          throw new BadRequestException(
            `Instagram media container processing failed with status: ${body.status_code}`,
          );
        }
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  private async publishMediaContainer(
    providerId: string,
    accessToken: string,
    creationId: string,
    waitForProcessing = false,
  ): Promise<PublishExecutionOutput> {
    if (waitForProcessing) {
      await this.waitForContainerReady(creationId, accessToken);
    }

    const publishParams = new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken,
    });

    const publishRes = await fetch(
      `${this.graphBaseUrl}/${encodeURIComponent(providerId)}/media_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: publishParams.toString(),
      },
    );

    if (!publishRes.ok) {
      const errText = await publishRes.text();
      throw new BadRequestException(
        `Instagram media publish failed (${publishRes.status}): ${errText}`,
      );
    }

    const publishData = (await publishRes.json()) as { id?: string };
    return { externalPostId: publishData.id ?? creationId };
  }

  private async publishDriveVideoDirect(
    input: PublishExecutionInput,
    accessToken: string,
    fileId: string,
  ): Promise<PublishExecutionOutput> {
    const retrieved = await this.driveService.downloadToTempFile(input.userId, fileId);
    try {
      const createParams = new URLSearchParams({
        access_token: accessToken,
        media_type: 'REELS',
        upload_type: 'resumable',
        caption: input.formattedText,
      });

      const createRes = await fetch(
        `${this.graphBaseUrl}/${encodeURIComponent(input.providerId)}/media`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: createParams.toString(),
        },
      );

      if (!createRes.ok) {
        const errText = await createRes.text();
        throw new BadRequestException(
          `Instagram Reels container creation failed (${createRes.status}): ${errText}`,
        );
      }

      const createData = (await createRes.json()) as { id?: string; uri?: string };
      const creationId = createData.id;
      if (!creationId) {
        throw new BadRequestException('Instagram did not return a Reels container ID.');
      }

      const uploadUrl =
        createData.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${creationId}`;
      const uploadRes = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${accessToken}`,
          offset: '0',
          file_size: String(retrieved.buffer.byteLength),
          'Content-Type': retrieved.mimeType,
        },
        body: new Uint8Array(retrieved.buffer),
      });

      if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        throw new BadRequestException(
          `Instagram Reels binary upload failed (${uploadRes.status}): ${errText}`,
        );
      }

      return this.publishMediaContainer(input.providerId, accessToken, creationId, true);
    } finally {
      await retrieved.cleanup();
    }
  }

  async publish(input: PublishExecutionInput): Promise<PublishExecutionOutput> {
    let publicMediaUrl = input.mediaUrls.find((u) => /^https?:\/\//i.test(u));
    const hasDriveFile = input.driveFileIds.length > 0;

    if (!publicMediaUrl && !hasDriveFile) {
      throw new BadRequestException(
        'Instagram requires an image or video (attach via Media URL or Google Drive).',
      );
    }

    const { accessToken } = await this.socialService.getDecryptedTokens(input.accountId);

    if (!publicMediaUrl && hasDriveFile) {
      const fileId = input.driveFileIds[0];
      const metadata = await this.driveService.getAuthorizedFileMetadata(input.userId, fileId);

      if (metadata.category === 'video') {
        return this.publishDriveVideoDirect(input, accessToken, fileId);
      }

      let publicBaseUrl =
        this.configService.get<string>('API_PUBLIC_URL') ||
        this.configService.get<string>('BACKEND_URL') ||
        '';

      if (!publicBaseUrl) {
        const igCallback = this.configService.get<string>('INSTAGRAM_CALLBACK_URL') || '';
        if (/^https:\/\//i.test(igCallback)) {
          try {
            publicBaseUrl = new URL(igCallback).origin;
          } catch {
            publicBaseUrl = '';
          }
        }
      }

      const isPublicHttps =
        /^https:\/\//i.test(publicBaseUrl) && !/localhost|127\.0\.0\.1/i.test(publicBaseUrl);

      if (!isPublicHttps) {
        throw new BadRequestException(
          'Instagram Graph API requires a public HTTPS image URL (mediaUrl) or API_PUBLIC_URL configured for Google Drive images.',
        );
      }

      const signedToken = this.signProxyToken(input.userId, fileId);
      publicMediaUrl = `${publicBaseUrl.replace(/\/+$/, '')}/api/posts/media-proxy/${signedToken}`;
    }

    const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(publicMediaUrl!);
    const containerParams = new URLSearchParams({
      access_token: accessToken,
      caption: input.formattedText,
      ...(isVideo
        ? { media_type: 'REELS', video_url: publicMediaUrl! }
        : { image_url: publicMediaUrl! }),
    });

    const createRes = await fetch(
      `${this.graphBaseUrl}/${encodeURIComponent(input.providerId)}/media`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: containerParams.toString(),
      },
    );

    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new BadRequestException(
        `Instagram media container creation failed (${createRes.status}): ${errText}`,
      );
    }

    const createData = (await createRes.json()) as { id?: string };
    const creationId = createData.id;
    if (!creationId) {
      throw new BadRequestException('Instagram did not return a container creation ID.');
    }

    return this.publishMediaContainer(input.providerId, accessToken, creationId, isVideo);
  }
}
