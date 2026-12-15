import { http } from '@/lib/http';
import { ApiClientError, apiClient } from '@/lib/http/axios-client';
import { driveFileIdSchema, listDriveFilesQuerySchema } from '../schemas/drive.schema';
import type { ApiResponse, DriveMediaListQuery, DriveMediaListResponse } from '../types';

/**
 * Google Drive API Service Module.
 * Communicates exclusively with authenticated backend proxy routes (`/api/drive/*`).
 * Never receives or stores raw Google OAuth tokens in the browser.
 */
export const driveApi = {
  /**
   * Lists paginated, supported media files from the authenticated user's Google Drive.
   */
  listFiles: async (
    query: DriveMediaListQuery = {},
    signal?: AbortSignal,
  ): Promise<ApiResponse<DriveMediaListResponse>> => {
    const parsed = listDriveFilesQuerySchema.safeParse(query);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Invalid Drive query parameters.';
      throw new ApiClientError(firstIssue, 400, 'VALIDATION_ERROR', parsed.error.flatten());
    }

    const params: Record<string, string | number> = {
      pageSize: parsed.data.pageSize,
    };
    if (parsed.data.pageToken) params.pageToken = parsed.data.pageToken;
    if (parsed.data.search) params.search = parsed.data.search;
    if (parsed.data.category && parsed.data.category !== 'all') {
      params.category = parsed.data.category;
    }

    return http.get<DriveMediaListResponse>('/drive/files', {
      params,
      signal,
    });
  },

  /**
   * Fetches an authenticated thumbnail/preview binary Blob.
   * Cached by TanStack Query and turned into a component-scoped object URL in `useDriveFilePreview`.
   */
  fetchPreviewBlob: async (fileId: string, signal?: AbortSignal): Promise<Blob> => {
    const parsed = driveFileIdSchema.safeParse(fileId);
    if (!parsed.success) {
      throw new ApiClientError('Invalid Google Drive file ID.', 400, 'VALIDATION_ERROR');
    }

    const response = await apiClient.get<Blob>(
      `/drive/files/${encodeURIComponent(parsed.data)}/preview`,
      {
        responseType: 'blob',
        signal,
      },
    );

    return response.data;
  },
};
