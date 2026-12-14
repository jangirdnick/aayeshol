'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/query-keys';
import { calendarApi } from '../api/calendar.api';
import type { AITargetPlatform } from '@aayeshol/types';
import type { CalendarPostStatus, CalendarSortOrder, UpdatePostPayload } from '../types';

export function useCalendarOverviewQuery(month?: string, timezone?: string) {
  return useQuery({
    queryKey: queryKeys.calendar.overview(month, timezone),
    queryFn: () => calendarApi.getOverview(month, timezone),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useCalendarDayInfiniteQuery(
  date: string | null,
  timezone?: string,
  filters?: {
    status?: CalendarPostStatus;
    platform?: AITargetPlatform;
    sort?: CalendarSortOrder;
    search?: string;
  },
) {
  return useInfiniteQuery({
    queryKey: queryKeys.calendar.day(
      date ?? '',
      timezone,
      filters?.status,
      filters?.platform,
      filters?.sort,
      filters?.search,
    ),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      calendarApi.getDayPosts({
        date: date!,
        timezone,
        status: filters?.status,
        platform: filters?.platform,
        sort: filters?.sort,
        search: filters?.search,
        cursor: pageParam,
        limit: 15,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    enabled: Boolean(date),
  });
}

export function usePostDetailQuery(postId: string | null) {
  return useQuery({
    queryKey: queryKeys.posts.detail(postId ?? ''),
    queryFn: () => calendarApi.getPostDetail(postId!),
    enabled: Boolean(postId),
  });
}

export function useUpdatePostMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ postId, payload }: { postId: string; payload: UpdatePostPayload }) =>
      calendarApi.updatePost(postId, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.detail(updated.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.drafts.all });
    },
  });
}

export function useDeletePostMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (postId: string) => calendarApi.deletePost(postId),
    onSuccess: (_, postId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.detail(postId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.drafts.all });
    },
  });
}

export function useSyncAnalyticsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => calendarApi.syncAnalytics(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.calendar.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
    },
  });
}
