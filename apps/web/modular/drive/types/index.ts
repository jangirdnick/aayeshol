import type {
  ApiResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
  DriveMediaCategory,
  DriveMediaItem,
  DriveMediaListQuery,
  DriveMediaListResponse,
} from '@aayeshol/types';

export const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;
export const DRIVE_MAX_ATTACHMENTS = 10;

export const DRIVE_MEDIA_CATEGORIES = ['all', 'image', 'video', 'document'] as const;

export type {
  ApiResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
  DriveMediaCategory,
  DriveMediaItem,
  DriveMediaListQuery,
  DriveMediaListResponse,
};
