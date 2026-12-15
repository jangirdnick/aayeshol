import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  UnauthorizedException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { Platform } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SocialService } from '../social/social.service.js';
import type { DriveMediaCategory, DriveMediaItem, DriveMediaListResponse } from '@aayeshol/types';
import {
  DRIVE_CATEGORY_MIME_MAP,
  DRIVE_FILE_ID_REGEX,
  DRIVE_MAX_FILE_SIZE_BYTES,
  GOOGLE_DRIVE_API_BASE_URL,
  GOOGLE_OAUTH_TOKEN_URL,
  SUPPORTED_DRIVE_MIME_TYPES,
} from './drive.constants.js';
import type { ListDriveFilesQueryDto } from './dto/drive.dto.js';
import { DriveTempStorageService } from './drive-temp-storage.service.js';

interface GoogleDriveApiFile {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string;
  modifiedTime?: string;
  hasThumbnail?: boolean;
  thumbnailLink?: string;
  imageMediaMetadata?: {
    width?: number;
    height?: number;
  };
  videoMediaMetadata?: {
    width?: number;
    height?: number;
    durationMillis?: string;
  };
}

interface GoogleDriveFilesListApiResponse {
  files?: GoogleDriveApiFile[];
  nextPageToken?: string;
}

export interface RetrievedTempDriveMedia {
  fileId: string;
  name: string;
  mimeType: string;
  category: DriveMediaCategory;
  size: number;
  buffer: Buffer;
  tempFilePath: string;
  expiresAt: number;
  cleanup: () => Promise<void>;
}

/**
 * DriveService
 *
 * Securely integrates with the authenticated user's Google Drive via the connected
 * `Platform.YOUTUBE` OAuth integration (`drive.readonly` scope).
 *
 * Security & Lifecycle Guarantees:
 * - Resolves OAuth credentials strictly by authenticated `userId`.
 * - Never exposes OAuth tokens, raw Google download URLs, or credentials to clients.
 * - Refreshes expired Google access tokens transparently and re-encrypts at rest.
 * - Enforces MIME-type allowlists, size limits, and temporary TTL-backed file cleanup.
 */
@Injectable()
export class DriveService {
  private readonly logger = new Logger(DriveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly socialService: SocialService,
    private readonly tempStorage: DriveTempStorageService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Lists paginated, supported media files from the authenticated user's Google Drive.
   */
  async listMediaFiles(
    userId: string,
    query: ListDriveFilesQueryDto,
  ): Promise<DriveMediaListResponse> {
    const accessToken = await this.getValidGoogleAccessToken(userId);
    const mimeFilter = this.buildDriveQueryFilter(query);

    const params = new URLSearchParams({
      q: mimeFilter,
      pageSize: String(query.pageSize ?? 24),
      fields:
        'nextPageToken,files(id,name,mimeType,size,modifiedTime,hasThumbnail,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis))',
      orderBy: 'modifiedTime desc',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });

    if (query.pageToken) {
      params.set('pageToken', query.pageToken);
    }

    const res = await fetch(`${GOOGLE_DRIVE_API_BASE_URL}/files?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      await this.handleGoogleDriveHttpError(res, 'list');
    }

    const payload = (await res.json()) as GoogleDriveFilesListApiResponse;
    const files: DriveMediaItem[] = [];

    for (const rawFile of payload.files ?? []) {
      const normalized = this.normalizeDriveFile(rawFile);
      if (normalized) {
        files.push(normalized);
      }
    }

    return {
      files,
      nextPageToken: payload.nextPageToken ?? null,
      hasMore: Boolean(payload.nextPageToken),
    };
  }

  /**
   * Verifies ownership & permissions for a specific Drive fileId and returns verified metadata.
   * Never trusts client-provided file metadata.
   */
  async getAuthorizedFileMetadata(userId: string, fileId: string): Promise<DriveMediaItem> {
    this.assertValidFileId(fileId);
    const accessToken = await this.getValidGoogleAccessToken(userId);

    const params = new URLSearchParams({
      fields:
        'id,name,mimeType,size,modifiedTime,hasThumbnail,thumbnailLink,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis),trashed',
      supportsAllDrives: 'true',
    });

    const res = await fetch(
      `${GOOGLE_DRIVE_API_BASE_URL}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!res.ok) {
      await this.handleGoogleDriveHttpError(res, 'metadata');
    }

    const rawFile = (await res.json()) as GoogleDriveApiFile & { trashed?: boolean };
    if (rawFile.trashed) {
      throw new NotFoundException('Requested Google Drive file is in trash.');
    }

    const normalized = this.normalizeDriveFile(rawFile);
    if (!normalized) {
      throw new UnsupportedMediaTypeException(
        `Unsupported Google Drive file type: ${rawFile.mimeType ?? 'unknown'}`,
      );
    }

    if (normalized.size !== null && normalized.size > DRIVE_MAX_FILE_SIZE_BYTES) {
      throw new PayloadTooLargeException(
        `File "${normalized.name}" exceeds the ${Math.round(DRIVE_MAX_FILE_SIZE_BYTES / (1024 * 1024))}MB AI processing limit.`,
      );
    }

    return normalized;
  }

  /**
   * Streams an authenticated thumbnail or image preview back to the client without exposing tokens.
   */
  async streamFilePreview(userId: string, fileId: string, res: Response): Promise<void> {
    this.assertValidFileId(fileId);
    const accessToken = await this.getValidGoogleAccessToken(userId);

    const metaRes = await fetch(
      `${GOOGLE_DRIVE_API_BASE_URL}/files/${encodeURIComponent(fileId)}?fields=id,mimeType,size,thumbnailLink,trashed&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!metaRes.ok) {
      await this.handleGoogleDriveHttpError(metaRes, 'preview');
    }

    const meta = (await metaRes.json()) as GoogleDriveApiFile & { trashed?: boolean };
    if (meta.trashed) {
      throw new NotFoundException('Requested Google Drive file was not found.');
    }

    const category = meta.mimeType ? SUPPORTED_DRIVE_MIME_TYPES[meta.mimeType] : undefined;
    if (!category) {
      throw new UnsupportedMediaTypeException(
        'Preview is only supported for authorized media types.',
      );
    }

    // Prefer Google's thumbnail endpoint for videos/PDFs or large images; fall back to media bytes for small images
    let binaryRes: globalThis.Response | null = null;
    if (meta.thumbnailLink) {
      binaryRes = await fetch(meta.thumbnailLink, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
    }

    if (!binaryRes || !binaryRes.ok) {
      if (category !== 'image') {
        throw new NotFoundException('No preview thumbnail available for this media item.');
      }
      const sizeBytes = meta.size ? Number(meta.size) : 0;
      if (sizeBytes > DRIVE_MAX_FILE_SIZE_BYTES) {
        throw new PayloadTooLargeException('Image exceeds preview size limit.');
      }
      binaryRes = await fetch(
        `${GOOGLE_DRIVE_API_BASE_URL}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(15_000),
        },
      );
    }

    if (!binaryRes.ok) {
      await this.handleGoogleDriveHttpError(binaryRes, 'preview');
    }

    const contentType = binaryRes.headers.get('content-type') || meta.mimeType || 'image/jpeg';
    const arrayBuffer = await binaryRes.arrayBuffer();

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(Buffer.from(arrayBuffer));
  }

  /**
   * Streams the full authorized Google Drive media file (`alt=media`) for external platform ingestion
   * (e.g., Instagram Graph API fetching via signed media-proxy URL).
   */
  async streamFileContent(userId: string, fileId: string, res: Response): Promise<void> {
    this.assertValidFileId(fileId);
    const accessToken = await this.getValidGoogleAccessToken(userId);

    const metaRes = await fetch(
      `${GOOGLE_DRIVE_API_BASE_URL}/files/${encodeURIComponent(fileId)}?fields=id,mimeType,size,trashed&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!metaRes.ok) {
      await this.handleGoogleDriveHttpError(metaRes, 'media stream');
    }

    const meta = (await metaRes.json()) as GoogleDriveApiFile & { trashed?: boolean };
    if (meta.trashed) {
      throw new NotFoundException('Requested Google Drive file was not found.');
    }

    const category = meta.mimeType ? SUPPORTED_DRIVE_MIME_TYPES[meta.mimeType] : undefined;
    if (!category) {
      throw new UnsupportedMediaTypeException(
        'Media streaming is only supported for authorized image or video types.',
      );
    }

    const mediaRes = await fetch(
      `${GOOGLE_DRIVE_API_BASE_URL}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(60_000),
      },
    );

    if (!mediaRes.ok) {
      await this.handleGoogleDriveHttpError(mediaRes, 'media stream');
    }

    const contentType =
      mediaRes.headers.get('content-type') || meta.mimeType || 'application/octet-stream';
    const contentLength = mediaRes.headers.get('content-length');

    res.setHeader('Content-Type', contentType);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store');

    if (mediaRes.body) {
      const nodeStream = Readable.fromWeb(mediaRes.body as unknown as NodeWebReadableStream);
      await new Promise<void>((resolve, reject) => {
        nodeStream.on('error', reject);
        res.on('close', resolve);
        res.on('finish', resolve);
        nodeStream.pipe(res);
      });
      return;
    }

    const arrayBuffer = await mediaRes.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  }

  /**
   * Retrieves an authorized Google Drive file into an ephemeral TTL-managed temp file for AI processing.
   * Callers MUST invoke `cleanup()` in a `try/finally` block immediately after AI analysis finishes.
   */
  async downloadToTempFile(userId: string, fileId: string): Promise<RetrievedTempDriveMedia> {
    const metadata = await this.getAuthorizedFileMetadata(userId, fileId);
    const accessToken = await this.getValidGoogleAccessToken(userId);

    const mediaRes = await fetch(
      `${GOOGLE_DRIVE_API_BASE_URL}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(30_000),
      },
    );

    if (!mediaRes.ok) {
      await this.handleGoogleDriveHttpError(mediaRes, 'download');
    }

    const arrayBuffer = await mediaRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.byteLength > DRIVE_MAX_FILE_SIZE_BYTES) {
      throw new PayloadTooLargeException(
        `File "${metadata.name}" exceeds the ${Math.round(DRIVE_MAX_FILE_SIZE_BYTES / (1024 * 1024))}MB AI processing limit.`,
      );
    }

    const ext = this.resolveExtensionFromMime(metadata.mimeType);
    const { filePath, expiresAt, cleanup } = await this.tempStorage.writeTempBuffer(buffer, ext);

    this.logger.debug(
      `Retrieved Drive file ${fileId} (${metadata.category}, ${buffer.byteLength} bytes) into TTL temp storage.`,
    );

    return {
      fileId: metadata.id,
      name: metadata.name,
      mimeType: metadata.mimeType,
      category: metadata.category,
      size: buffer.byteLength,
      buffer,
      tempFilePath: filePath,
      expiresAt,
      cleanup,
    };
  }

  /**
   * Resolves a valid Google OAuth access token for the authenticated user's connected Google account.
   * Refreshes automatically when expired and persists the re-encrypted token.
   */
  private async getValidGoogleAccessToken(userId: string): Promise<string> {
    const socialAccount = await this.prisma.socialAccount.findFirst({
      where: {
        userId,
        provider: Platform.YOUTUBE,
      },
      select: {
        id: true,
      },
    });

    if (!socialAccount) {
      throw new ForbiddenException(
        'Google Drive is not connected. Please connect YouTube & Google Drive in Integrations first.',
      );
    }

    const tokens = await this.socialService.getDecryptedTokens(socialAccount.id);
    const expiresSoon =
      tokens.tokenExpiry !== null && tokens.tokenExpiry.getTime() <= Date.now() + 60_000;

    if (!expiresSoon) {
      return tokens.accessToken;
    }

    if (!tokens.refreshToken) {
      throw new UnauthorizedException(
        'Google Drive session expired and no refresh token is available. Please reconnect in Integrations.',
      );
    }

    return this.refreshGoogleAccessToken(socialAccount.id, tokens.refreshToken);
  }

  /**
   * Exchanges a Google refresh token for a fresh access token and stores it encrypted at rest.
   */
  private async refreshGoogleAccessToken(accountId: string, refreshToken: string): Promise<string> {
    const clientId = this.configService.get<string>('YOUTUBE_CLIENT_ID');
    const clientSecret = this.configService.get<string>('YOUTUBE_CLIENT_SECRET');

    if (!clientId || !clientSecret) {
      throw new InternalServerErrorException('Google OAuth client credentials are not configured.');
    }

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });

    const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      this.logger.warn(
        `Google OAuth token refresh failed for account ${accountId} (status ${res.status})`,
      );
      throw new UnauthorizedException(
        'Google Drive authorization expired or was revoked. Please reconnect in Integrations.',
      );
    }

    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new UnauthorizedException('Failed to refresh Google Drive access token.');
    }

    await this.socialService.updateRefreshedAccessToken(
      accountId,
      data.access_token,
      data.expires_in ?? 3600,
    );

    return data.access_token;
  }

  /**
   * Builds Google Drive v3 `q` search filter restricted to supported MIME types and optional user search.
   */
  private buildDriveQueryFilter(query: ListDriveFilesQueryDto): string {
    const targetMimes =
      query.category && query.category !== 'all'
        ? DRIVE_CATEGORY_MIME_MAP[query.category]
        : Object.keys(SUPPORTED_DRIVE_MIME_TYPES);

    const mimeClauses = targetMimes.map((mime) => `mimeType = '${mime}'`).join(' or ');
    const clauses = ['trashed = false', `(${mimeClauses})`];

    if (query.search?.trim()) {
      const escaped = query.search.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      clauses.push(`name contains '${escaped}'`);
    }

    return clauses.join(' and ');
  }

  private normalizeDriveFile(raw: GoogleDriveApiFile): DriveMediaItem | null {
    if (!raw.id || !raw.name || !raw.mimeType) return null;
    const category = SUPPORTED_DRIVE_MIME_TYPES[raw.mimeType];
    if (!category) return null;

    const parsedSize = raw.size ? Number(raw.size) : null;
    const duration = raw.videoMediaMetadata?.durationMillis
      ? Number(raw.videoMediaMetadata.durationMillis)
      : null;

    return {
      id: raw.id,
      name: raw.name,
      mimeType: raw.mimeType,
      category,
      size: parsedSize !== null && Number.isFinite(parsedSize) ? parsedSize : null,
      modifiedTime: raw.modifiedTime ?? null,
      hasThumbnail: Boolean(raw.hasThumbnail || raw.thumbnailLink || category === 'image'),
      width: raw.imageMediaMetadata?.width ?? raw.videoMediaMetadata?.width ?? null,
      height: raw.imageMediaMetadata?.height ?? raw.videoMediaMetadata?.height ?? null,
      durationMillis: duration !== null && Number.isFinite(duration) ? duration : null,
    };
  }

  private assertValidFileId(fileId: string): void {
    if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
      throw new BadRequestException('Invalid Google Drive fileId.');
    }
  }

  private resolveExtensionFromMime(mimeType: string): string {
    switch (mimeType) {
      case 'image/jpeg':
      case 'image/jpg':
        return '.jpg';
      case 'image/png':
        return '.png';
      case 'image/webp':
        return '.webp';
      case 'image/gif':
        return '.gif';
      case 'video/mp4':
        return '.mp4';
      case 'video/quicktime':
        return '.mov';
      case 'video/webm':
        return '.webm';
      case 'application/pdf':
        return '.pdf';
      default:
        return '.bin';
    }
  }

  private async handleGoogleDriveHttpError(
    res: globalThis.Response,
    operation: string,
  ): Promise<never> {
    if (res.status === 401) {
      throw new UnauthorizedException(
        'Google Drive authorization expired or revoked. Please reconnect in Integrations.',
      );
    }
    if (res.status === 403) {
      throw new ForbiddenException(
        'Insufficient permissions to access this Google Drive resource.',
      );
    }
    if (res.status === 404) {
      throw new NotFoundException('Requested Google Drive file was not found.');
    }
    this.logger.warn(`Google Drive API ${operation} failed with HTTP ${res.status}`);
    throw new InternalServerErrorException(
      'Unable to communicate with Google Drive right now. Please try again shortly.',
    );
  }
}
