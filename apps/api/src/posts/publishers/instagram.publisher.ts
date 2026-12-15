import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { DriveService } from '../../drive/drive.service.js';
import { SocialService } from '../../social/social.service.js';
import type {
  PublishExecutionInput,
  PublishExecutionOutput,
  SocialPlatformPublisher,
} from './publisher.interface.js';
import { isSocialPageUrl } from '../utils/url-media.util.js';

interface SignedProxyPayload {
  uid: string;
  fid: string;
  exp: number;
}

@Injectable()
export class InstagramPublisherService implements SocialPlatformPublisher {
  private readonly logger = new Logger(InstagramPublisherService.name);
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
    this.logger.log(`[Instagram Media Proxy] Streaming Drive file ${fileId} to Meta crawler`);
    await this.driveService.streamFileContent(userId, fileId, res);
  }

  private async waitForContainerReady(
    creationId: string,
    accessToken: string,
    maxAttempts = 30,
    intervalMs = 3_000,
  ): Promise<void> {
    let lastStatusCode: string | undefined;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const statusRes = await fetch(
        `${this.graphBaseUrl}/${encodeURIComponent(creationId)}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`,
      );
      if (statusRes.ok) {
        const body = (await statusRes.json()) as { status_code?: string; status?: string };
        lastStatusCode = body.status_code;
        if (body.status_code === 'FINISHED') {
          return;
        }
        if (body.status_code === 'ERROR' || body.status_code === 'EXPIRED') {
          const publicBase = this.resolvePublicBaseUrl();
          const isNgrokFree = /ngrok-free\.(dev|app)|ngrok\.io/i.test(publicBase);
          const detail =
            body.status && body.status !== body.status_code
              ? body.status
              : isNgrokFree
                ? 'Meta could not download the media from your free ngrok tunnel (ngrok browser-warning page blocks crawlers) or the video format is unsupported. Use Cloudflare Tunnel (cloudflared) / production HTTPS URL, and ensure Reels videos are H.264 MP4/MOV with AAC audio.'
                : 'Meta could not fetch or transcode the media. Ensure your API_PUBLIC_URL is directly reachable without interstitials and the video is H.264 MP4/MOV (AAC audio, 3s-15m).';
          throw new BadRequestException(
            `Instagram media container processing failed (${body.status_code}): ${detail}`,
          );
        }
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    if (lastStatusCode && lastStatusCode !== 'FINISHED') {
      throw new BadRequestException(
        `Instagram media processing timed out (current status: ${lastStatusCode}). Please try again in a moment.`,
      );
    }
  }

  private async fetchPublishedPermalink(
    mediaId: string,
    accessToken: string,
  ): Promise<string | undefined> {
    try {
      const res = await fetch(
        `${this.graphBaseUrl}/${encodeURIComponent(mediaId)}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(8_000) },
      );
      if (!res.ok) {
        this.logger.warn(`Instagram permalink lookup failed (${res.status}) for media ${mediaId}`);
        return undefined;
      }
      const data = (await res.json()) as { permalink?: string };
      return data.permalink?.trim() || undefined;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Instagram permalink lookup error for media ${mediaId}: ${msg}`);
      return undefined;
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

    const maxPublishRetries = 3;
    for (let attempt = 1; attempt <= maxPublishRetries; attempt++) {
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

      if (publishRes.ok) {
        const publishData = (await publishRes.json()) as { id?: string };
        const publishedId = publishData.id ?? creationId;
        const externalUrl = await this.fetchPublishedPermalink(publishedId, accessToken);
        return { externalPostId: publishedId, externalUrl };
      }

      const errText = await publishRes.text();
      const isTransientNotReady =
        errText.includes('"code":9007') || errText.includes('Media ID is not available');

      if (isTransientNotReady && attempt < maxPublishRetries) {
        await new Promise((resolve) => setTimeout(resolve, 2_500));
        continue;
      }

      throw new BadRequestException(
        `Instagram media publish failed (${publishRes.status}): ${errText}`,
      );
    }

    throw new BadRequestException('Instagram media publish failed: Media ID is not available.');
  }

  private resolvePublicBaseUrl(): string {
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

    return publicBaseUrl;
  }

  private async createMediaContainer(providerId: string, params: URLSearchParams): Promise<string> {
    const createRes = await fetch(`${this.graphBaseUrl}/${encodeURIComponent(providerId)}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      throw new BadRequestException(
        `Instagram media container creation failed (${createRes.status}): ${errText}`,
      );
    }

    const createData = (await createRes.json()) as { id?: string };
    if (!createData.id) {
      throw new BadRequestException('Instagram did not return a container creation ID.');
    }
    return createData.id;
  }

  async publish(input: PublishExecutionInput): Promise<PublishExecutionOutput> {
    const allUrlMedia = input.mediaUrls.map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
    const driveFileIds = input.driveFileIds.filter((id) => Boolean(id?.trim()));

    // Social post *page* links (watch/reel/post pages) are not media files —
    // Graph API would reject them cryptically. Fail fast with a clear fix,
    // or skip them when real media is also attached.
    const pageUrls = allUrlMedia.filter((u) => isSocialPageUrl(u));
    const urlMedia = allUrlMedia.filter((u) => !isSocialPageUrl(u));
    if (pageUrls.length > 0) {
      if (urlMedia.length === 0 && driveFileIds.length === 0) {
        throw new BadRequestException(
          'Instagram mediaUrl points to a social post page, not a direct media file. Attach the image/video file itself (or a Google Drive upload) instead of the post link.',
        );
      }
      this.logger.warn(
        `Skipping ${pageUrls.length} social page URL(s) as Instagram media (not direct files).`,
      );
    }

    if (urlMedia.length === 0 && driveFileIds.length === 0) {
      throw new BadRequestException(
        'Instagram requires an image or video (attach via Media URL or Google Drive).',
      );
    }

    const resolvedItems: Array<{ url: string; isVideo: boolean }> = [];

    if (driveFileIds.length > 0) {
      const publicBaseUrl = this.resolvePublicBaseUrl();
      const isPublicHttps =
        /^https:\/\//i.test(publicBaseUrl) && !/localhost|127\.0\.0\.1/i.test(publicBaseUrl);

      if (!isPublicHttps) {
        throw new BadRequestException(
          'Instagram Graph API requires a public HTTPS media URL (mediaUrl) or API_PUBLIC_URL configured for Google Drive media.',
        );
      }

      const base = publicBaseUrl.replace(/\/+$/, '');
      for (const fileId of driveFileIds) {
        const metadata = await this.driveService.getAuthorizedFileMetadata(input.userId, fileId);
        const signedToken = this.signProxyToken(input.userId, fileId);
        resolvedItems.push({
          url: `${base}/api/posts/media-proxy/${signedToken}`,
          isVideo: metadata.category === 'video',
        });
      }
    }

    for (const url of urlMedia) {
      resolvedItems.push({
        url,
        isVideo: /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url),
      });
    }

    if (resolvedItems.length > 10) {
      throw new BadRequestException('Instagram carousels support at most 10 media items.');
    }

    const { accessToken } = await this.socialService.getDecryptedTokens(input.accountId);

    // Single image or single video/Reel
    if (resolvedItems.length === 1) {
      const single = resolvedItems[0];
      const containerParams = new URLSearchParams({
        access_token: accessToken,
        caption: input.formattedText,
        ...(single.isVideo
          ? { media_type: 'REELS', video_url: single.url }
          : { image_url: single.url }),
      });

      const creationId = await this.createMediaContainer(input.providerId, containerParams);
      return this.publishMediaContainer(input.providerId, accessToken, creationId, single.isVideo);
    }

    // Multiple media items -> Instagram Carousel
    const childContainerIds: string[] = [];
    for (const item of resolvedItems) {
      const childParams = new URLSearchParams({
        access_token: accessToken,
        is_carousel_item: 'true',
        ...(item.isVideo ? { media_type: 'VIDEO', video_url: item.url } : { image_url: item.url }),
      });
      const childId = await this.createMediaContainer(input.providerId, childParams);
      if (item.isVideo) {
        await this.waitForContainerReady(childId, accessToken);
      }
      childContainerIds.push(childId);
    }

    const carouselParams = new URLSearchParams({
      access_token: accessToken,
      media_type: 'CAROUSEL',
      children: childContainerIds.join(','),
      caption: input.formattedText,
    });
    const carouselId = await this.createMediaContainer(input.providerId, carouselParams);
    return this.publishMediaContainer(input.providerId, accessToken, carouselId, true);
  }
}
