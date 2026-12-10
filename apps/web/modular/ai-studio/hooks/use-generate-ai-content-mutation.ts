'use client';

import { useCallback, useRef } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import { ApiClientError } from '@/lib/http/axios-client';
import { aiStudioApi } from '../api/ai-studio.api';
import { aiStudioKeys } from './ai-studio.keys';
import type { AiGenerationPayload, AiGenerationResponse, ApiResponse } from '../types';

export type UseGenerateAiContentMutationOptions = Omit<
  UseMutationOptions<ApiResponse<AiGenerationResponse>, Error, AiGenerationPayload>,
  'mutationFn' | 'mutationKey'
>;

/**
 * Single-flight TanStack Query mutation hook for AI Studio content generation.
 *
 * Reliability & Performance Guarantees:
 * - Prevents duplicate concurrent LLM requests using an in-flight lock + AbortController.
 * - Disables automatic retries (`retry: false`) to avoid rate-limit storms or duplicate token usage.
 * - Hydrates `aiStudioKeys.lastResult()` cache on success so UI views can read generated posts instantly.
 * - Exposes `cancel()` to cleanly abort an in-flight request.
 */
export function useGenerateAiContentMutation(options?: UseGenerateAiContentMutationOptions) {
  const queryClient = useQueryClient();
  const abortControllerRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const mutation = useMutation<ApiResponse<AiGenerationResponse>, Error, AiGenerationPayload>({
    mutationKey: aiStudioKeys.generate(),
    retry: false,
    mutationFn: async (payload: AiGenerationPayload) => {
      // Single-flight guard: block duplicate simultaneous calls while a request is already active
      if (inFlightRef.current) {
        throw new ApiClientError(
          'An AI generation request is already in progress. Please wait for it to finish.',
          409,
          'GENERATION_IN_PROGRESS',
        );
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightRef.current = true;

      try {
        return await aiStudioApi.generateContent(payload, { signal: controller.signal });
      } finally {
        inFlightRef.current = false;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    ...options,
    onSuccess: (response, variables, onMutateResult, context) => {
      if (response.success && response.data) {
        queryClient.setQueryData<AiGenerationResponse>(aiStudioKeys.lastResult(), response.data);
      }
      options?.onSuccess?.(response, variables, onMutateResult, context);
    },
  });

  const cancel = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      inFlightRef.current = false;
    }
  }, []);

  return {
    ...mutation,
    cancel,
  };
}

/**
 * Read-only cache hook to access the most recently generated AI Studio result
 * without triggering any network request.
 */
export function useLatestAiContentResult() {
  return useQuery<AiGenerationResponse | null>({
    queryKey: aiStudioKeys.lastResult(),
    queryFn: () => null,
    enabled: false,
    staleTime: Infinity,
  });
}
