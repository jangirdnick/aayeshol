'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/query-keys';
import { postsApi } from '../api/posts.api';
import type { PublishPostsPayload, SocialPostSummary } from '../types';

export function usePostsQuery(status?: SocialPostSummary['status']) {
  return useQuery({
    queryKey: queryKeys.posts.list(status ? { status } : undefined),
    queryFn: () => postsApi.getPosts(status),
  });
}

export function usePublishPostsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: PublishPostsPayload) => postsApi.publishPosts(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
    },
  });
}

export function useCancelScheduledPostMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => postsApi.cancelScheduledPost(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.posts.all });
    },
  });
}
