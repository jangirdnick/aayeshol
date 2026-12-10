/**
 * @file drive.types.ts
 * Shared Google Drive Media Integration contracts for Backend (apps/api) and Frontend (apps/web).
 */

export type DriveMediaCategory = 'image' | 'video' | 'document';

/**
 * Normalized, token-safe Google Drive file metadata returned to the frontend.
 * Never includes raw Google OAuth tokens or authenticated download URLs.
 */
export interface DriveMediaItem {
  /** Google Drive file ID */
  id: string;
  /** File display name */
  name: string;
  /** Canonical MIME type */
  mimeType: string;
  /** Normalized media category for UI filtering & badge display */
  category: DriveMediaCategory;
  /** File size in bytes (null for Google Docs exports or unknown) */
  size: number | null;
  /** ISO 8601 last modified timestamp */
  modifiedTime: string | null;
  /** Whether the backend can generate a preview/thumbnail stream for this item */
  hasThumbnail: boolean;
  /** Image/video dimensions if provided by Google Drive */
  width?: number | null;
  height?: number | null;
  /** Video duration in milliseconds if provided by Google Drive */
  durationMillis?: number | null;
}

/**
 * Query parameters supported by `GET /api/drive/files`.
 */
export interface DriveMediaListQuery {
  pageToken?: string;
  pageSize?: number;
  search?: string;
  category?: DriveMediaCategory | 'all';
}

/**
 * Paginated response payload returned by `GET /api/drive/files`.
 */
export interface DriveMediaListResponse {
  files: DriveMediaItem[];
  nextPageToken: string | null;
  hasMore: boolean;
}
