'use client';

import * as React from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ApiClientError } from '@/lib/http/axios-client';
import { useAuthStore } from '@/modular/account';
import { driveApi } from '../api/drive.api';
import { driveKeys } from './drive.keys';
import type { DriveMediaCategory, DriveMediaListResponse } from '../types';

export interface UseDriveFilesQueryOptions {
  search?: string;
  category?: DriveMediaCategory | 'all';
  pageSize?: number;
  enabled?: boolean;
}

/**
 * Infinite TanStack Query hook for paginated Google Drive media browsing.
 * Disables automatic retries on 401/403 (disconnected or missing Drive permissions).
 */
export function useDriveFilesInfiniteQuery({
  search = '',
  category = 'all',
  pageSize = 24,
  enabled = true,
}: UseDriveFilesQueryOptions = {}) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const isLoggedIn = useAuthStore((state) => state.isLoggedIn);

  return useInfiniteQuery<DriveMediaListResponse, Error>({
    queryKey: driveKeys.files({ search: search.trim(), category }),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const response = await driveApi.listFiles(
        {
          pageToken: typeof pageParam === 'string' ? pageParam : undefined,
          pageSize,
          search: search.trim() || undefined,
          category,
        },
        signal,
      );

      if (!response.success || !response.data) {
        throw new ApiClientError(
          response.message || 'Unable to load Google Drive files.',
          500,
          'DRIVE_FETCH_ERROR',
        );
      }

      return response.data;
    },
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextPageToken ? lastPage.nextPageToken : undefined,
    enabled: Boolean(enabled && accessToken && isLoggedIn),
    staleTime: 1000 * 60 * 2,
    retry: (failureCount, error) => {
      if (error instanceof ApiClientError && (error.status === 401 || error.status === 403)) {
        return false;
      }
      return failureCount < 1;
    },
  });
}

/**
 * Authenticated thumbnail/preview hook returning a component-scoped object URL
 * derived from a cached TanStack Query Blob (safe across multiple mounted thumbnails).
 */
export function useDriveFilePreview(fileId: string, enabled = true) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const isLoggedIn = useAuthStore((state) => state.isLoggedIn);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);

  const query = useQuery<Blob, Error>({
    queryKey: driveKeys.preview(fileId),
    queryFn: ({ signal }) => driveApi.fetchPreviewBlob(fileId, signal),
    enabled: Boolean(enabled && fileId && accessToken && isLoggedIn),
    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 5,
    retry: false,
  });

  React.useEffect(() => {
    if (!query.data) {
      setPreviewUrl(null);
      return;
    }

    const objectUrl = URL.createObjectURL(query.data);
    setPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [query.data]);

  return {
    ...query,
    previewUrl,
  };
}
