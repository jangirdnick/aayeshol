'use client';

import { useMutation, useQueryClient, type UseMutationOptions } from '@tanstack/react-query';
import { authApi } from '../api/auth.api';
import { useAuthStore } from '../store/auth.store';
import { authKeys } from './auth.keys';
import type { ApiResponse, LoginRequestPayload, LoginChallengeResponse } from '../types';

export type UseLoginMutationOptions = Omit<
  UseMutationOptions<ApiResponse<LoginChallengeResponse>, Error, LoginRequestPayload>,
  'mutationFn'
>;

/**
 * Mutation hook to initiate Step 1 of the 2-Step OTP login flow.
 * Normal users receive a challengeId; allowlisted demo accounts bypass OTP
 * and immediately synchronize the authenticated user and token in Zustand & Query.
 */
export function useLoginMutation(options?: UseLoginMutationOptions) {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);

  return useMutation({
    ...options,
    mutationFn: (credentials: LoginRequestPayload) => authApi.login(credentials),
    onSuccess: (response, variables, onMutateResult, context) => {
      if (response.success && response.data?.bypassedOtp) {
        const { user, accessToken } = response.data;
        if (user && accessToken) {
          setAuth({ user, accessToken });
          queryClient.setQueryData(authKeys.user(), user);
        }
      }

      options?.onSuccess?.(response, variables, onMutateResult, context);
    },
  });
}
