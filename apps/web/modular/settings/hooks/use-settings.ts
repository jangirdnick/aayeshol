'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeleteAccountPayload, UpdateProfilePayload } from '@aayeshol/types';
import { useAuthStore } from '@/modular/account';
import { settingsApi } from '../api/settings.api';

const SESSIONS_QUERY_KEY = ['auth', 'sessions'] as const;

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  const setUser = useAuthStore((state) => state.setUser);

  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => settingsApi.updateProfile(payload),
    onSuccess: (updatedUser) => {
      setUser(updatedUser);
      void queryClient.invalidateQueries({ queryKey: ['auth'] });
    },
  });
}

export function useSessionsQuery(enabled = true) {
  return useQuery({
    queryKey: SESSIONS_QUERY_KEY,
    queryFn: () => settingsApi.getSessions(),
    enabled,
    staleTime: 30_000,
  });
}

export function useRevokeSessionMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sessionId: string) => settingsApi.revokeSession(sessionId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

/**
 * Permanently deletes the account. On success the local auth state and the
 * entire query cache are cleared so no deleted-user data survives in memory.
 */
export function useDeleteAccountMutation() {
  const queryClient = useQueryClient();
  const clearAuth = useAuthStore((state) => state.clearAuth);

  return useMutation({
    mutationFn: (payload: DeleteAccountPayload) => settingsApi.deleteAccount(payload),
    onSuccess: () => {
      clearAuth();
      queryClient.clear();
    },
  });
}
