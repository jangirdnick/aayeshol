import type { DriveMediaItem } from '../types';

/**
 * Serializes a Drive asset into AI Studio query parameters so the user can jump
 * from the Assets library straight into a pre-attached media post.
 */
export function buildAiStudioDriveLink(item: DriveMediaItem): string {
  const params = new URLSearchParams({
    driveFileId: item.id,
    driveFileName: item.name,
    driveFileMime: item.mimeType,
    driveFileCategory: item.category,
    driveFileHasThumbnail: String(item.hasThumbnail),
  });

  if (item.size !== null) {
    params.set('driveFileSize', String(item.size));
  }

  return `/dashboard/ai-studio?${params.toString()}`;
}

/**
 * Parses AI Studio Drive attachment query parameters into a DriveMediaItem.
 * Returns null when no valid file ID is present.
 */
export function parseAiStudioDriveParams(params: {
  get: (key: string) => string | null;
}): DriveMediaItem | null {
  const id = params.get('driveFileId')?.trim();
  if (!id) return null;

  const categoryParam = params.get('driveFileCategory');
  const category =
    categoryParam === 'video' || categoryParam === 'document' || categoryParam === 'image'
      ? categoryParam
      : 'image';

  const rawSize = params.get('driveFileSize');
  const parsedSize = rawSize === null ? null : Number(rawSize);
  const size =
    parsedSize !== null && Number.isFinite(parsedSize) && parsedSize >= 0 ? parsedSize : null;

  return {
    id,
    name: params.get('driveFileName')?.trim() || `Drive file (${id.slice(0, 8)}...)`,
    mimeType: params.get('driveFileMime')?.trim() || 'application/octet-stream',
    category,
    size,
    modifiedTime: null,
    hasThumbnail: params.get('driveFileHasThumbnail') === 'true',
  };
}
