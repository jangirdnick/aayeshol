import type { DriveMediaCategory } from '@aayeshol/types';

/**
 * Regex validating Google Drive file IDs (alphanumeric, `_`, `-`, 10–128 chars).
 */
export const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;

/**
 * Maximum number of Drive attachments allowed per AI generation request.
 */
export const DRIVE_MAX_ATTACHMENTS = 10;

/**
 * Maximum downloadable file size for AI temporary processing (25 MB).
 */
export const DRIVE_MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

/**
 * Default TTL (5 minutes) before temporary Google Drive media files are purged from disk.
 */
export const DEFAULT_DRIVE_TEMP_TTL_MS = 5 * 60 * 1000;

/**
 * Google Drive v3 API base URL.
 */
export const GOOGLE_DRIVE_API_BASE_URL = 'https://www.googleapis.com/drive/v3';

/**
 * Google OAuth 2.0 token refresh endpoint.
 */
export const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';

/**
 * Supported MIME types categorized for browsing, validation, and AI ingestion.
 */
export const SUPPORTED_DRIVE_MIME_TYPES: Readonly<Record<string, DriveMediaCategory>> = {
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'video/mp4': 'video',
  'video/quicktime': 'video',
  'video/webm': 'video',
  'application/pdf': 'document',
};

/**
 * MIME type lists grouped by category for Drive search queries.
 */
export const DRIVE_CATEGORY_MIME_MAP: Readonly<Record<DriveMediaCategory, readonly string[]>> = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  video: ['video/mp4', 'video/quicktime', 'video/webm'],
  document: ['application/pdf'],
};
