import { BadRequestException } from '@nestjs/common';

/**
 * URL-media helpers for publishers.
 *
 * Drive media arrives as authorized bytes via DriveService; URL media must be
 * downloaded by the publisher. Only DIRECT media files (image/CDN links) are
 * downloadable — social post *page* URLs (youtube.com/watch, instagram.com/reel,
 * linkedin.com/posts, x.com/...) return HTML walls and can never work as media
 * attachments, so they are rejected up-front with an actionable message
 * instead of a cryptic platform API failure.
 */

const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30_000;

const SOCIAL_PAGE_HOSTS =
  /(^|\.)(youtube\.com|youtu\.be|instagram\.com|linkedin\.com|twitter\.com|x\.com)$/i;

export function isSocialPageUrl(url: string): boolean {
  try {
    return SOCIAL_PAGE_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

const IMAGE_EXT_MIME: Array<[RegExp, string]> = [
  [/\.png(\?|#|$)/i, 'image/png'],
  [/\.jpe?g(\?|#|$)/i, 'image/jpeg'],
  [/\.gif(\?|#|$)/i, 'image/gif'],
  [/\.webp(\?|#|$)/i, 'image/webp'],
  [/\.avif(\?|#|$)/i, 'image/avif'],
  [/\.bmp(\?|#|$)/i, 'image/bmp'],
];

export function guessImageMimeFromUrl(url: string): string | null {
  for (const [re, mime] of IMAGE_EXT_MIME) {
    if (re.test(url)) return mime;
  }
  return null;
}

export interface DownloadedUrlImage {
  buffer: Buffer;
  mimeType: string;
}

const VIDEO_EXT_MIME: Array<[RegExp, string]> = [
  [/\.mp4(\?|#|$)/i, 'video/mp4'],
  [/\.m4v(\?|#|$)/i, 'video/mp4'],
  [/\.mov(\?|#|$)/i, 'video/quicktime'],
  [/\.webm(\?|#|$)/i, 'video/webm'],
];

export function guessVideoMimeFromUrl(url: string): string | null {
  for (const [re, mime] of VIDEO_EXT_MIME) {
    if (re.test(url)) return mime;
  }
  return null;
}

export interface DownloadedUrlMedia extends DownloadedUrlImage {
  category: 'image' | 'video';
}

function isVideoMime(mimeType: string): boolean {
  return mimeType.startsWith('video/');
}

async function downloadMediaFromUrlInternal(
  url: string,
  maxBytes: number,
  allowVideo: boolean,
): Promise<DownloadedUrlMedia> {
  if (isSocialPageUrl(url)) {
    throw new BadRequestException(
      'mediaUrl points to a social post page, not a direct media file. Attach the image/video file itself (or a Google Drive upload) instead of the post link.',
    );
  }

  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        Accept: 'image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch {
    throw new BadRequestException('Could not download image from mediaUrl (network/timeout).');
  }

  if (!res.ok) {
    throw new BadRequestException(`Failed to download image from mediaUrl (${res.status}).`);
  }

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const isImage = contentType.startsWith('image/');
  const isVideo = allowVideo && isVideoMime(contentType);
  const isOctet = contentType === 'application/octet-stream';
  if (!isImage && !isVideo && !isOctet) {
    throw new BadRequestException(
      `mediaUrl returned ${contentType || 'no content type'} — a direct image file URL is required for this platform.`,
    );
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength === 0) {
    throw new BadRequestException('mediaUrl returned an empty file.');
  }
  if (buffer.byteLength > maxBytes) {
    throw new BadRequestException('mediaUrl file exceeds the maximum upload size limit.');
  }

  if (isVideo) {
    return { buffer, mimeType: contentType, category: 'video' };
  }

  // octet-stream has no usable type of its own: infer from the URL extension.
  const guessedVideoMime = allowVideo ? guessVideoMimeFromUrl(url) : null;
  if (isOctet && guessedVideoMime) {
    return { buffer, mimeType: guessedVideoMime, category: 'video' };
  }

  return {
    buffer,
    mimeType: isImage ? contentType : (guessImageMimeFromUrl(url) ?? 'image/jpeg'),
    category: 'image',
  };
}

/**
 * Downloads a direct image from a public URL for binary-upload publishers
 * (LinkedIn, X). Throws BadRequestException with an actionable message for
 * page URLs, non-image content, oversize payloads, or network failures.
 */
export async function downloadImageFromUrl(
  url: string,
  maxBytes = MAX_DOWNLOAD_BYTES,
): Promise<DownloadedUrlImage> {
  return downloadMediaFromUrlInternal(url, maxBytes, false);
}

/**
 * Like downloadImageFromUrl, but also accepts direct video files — for
 * publishers (LinkedIn) that ingest videos as binary uploads.
 */
export async function downloadMediaFromUrl(
  url: string,
  maxBytes = MAX_DOWNLOAD_BYTES,
): Promise<DownloadedUrlMedia> {
  return downloadMediaFromUrlInternal(url, maxBytes, true);
}
