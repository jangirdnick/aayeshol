'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/query-keys';
import { draftsApi } from '../api/drafts.api';
import type { CreateDraftPayload, PostDraftDto, UpdateDraftPayload } from '../types';

export function useDraftsQuery() {
  return useQuery({
    queryKey: queryKeys.drafts.list(),
    queryFn: () => draftsApi.getDrafts(),
  });
}

export function useDraftQuery(id: string | null) {
  return useQuery({
    queryKey: queryKeys.drafts.detail(id ?? ''),
    queryFn: () => draftsApi.getDraftById(id!),
    enabled: Boolean(id),
  });
}

export function useSaveDraftMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateDraftPayload) => draftsApi.createDraft(payload),
    onSuccess: (saved) => {
      queryClient.setQueryData<PostDraftDto[]>(queryKeys.drafts.list(), (prev) =>
        prev ? [saved, ...prev] : [saved],
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.drafts.all });
    },
  });
}

export function useUpdateDraftMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateDraftPayload }) =>
      draftsApi.updateDraft(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.drafts.detail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.drafts.all });
    },
  });
}

export function useDeleteDraftMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => draftsApi.deleteDraft(id),
    onSuccess: ({ id }) => {
      queryClient.setQueryData<PostDraftDto[]>(queryKeys.drafts.list(), (prev) =>
        prev ? prev.filter((item) => item.id !== id) : prev,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.drafts.all });
    },
  });
}
