import { queryKeys } from '@/lib/query';

/**
 * Centralized query keys for Google Drive media browsing & previews.
 */
export const driveKeys = {
  all: queryKeys.media.all,
  files: (filters?: { search?: string; category?: string }) => queryKeys.media.driveSearch(filters),
  preview: (fileId: string) => queryKeys.media.drivePreview(fileId),
} as const;
