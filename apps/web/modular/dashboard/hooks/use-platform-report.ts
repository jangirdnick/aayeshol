'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PlatformReportQuery } from '@aayeshol/types';
import { queryKeys } from '@/lib/query/query-keys';
import { dashboardApi } from '../api/dashboard.api';

const FIVE_MINUTES_MS = 5 * 60 * 1000;

export function useDashboardPlatformReportQuery(query: PlatformReportQuery, enabled = true) {
  const filterKey: Record<string, unknown> = {
    range: query.range ?? '365d',
    startDate: query.startDate ?? null,
    endDate: query.endDate ?? null,
    platform: query.platform ?? null,
    timezone: query.timezone ?? 'UTC',
  };

  return useQuery({
    queryKey: queryKeys.analytics.platformReport(filterKey),
    queryFn: () => dashboardApi.getPlatformReport(query),
    enabled,
    staleTime: 60_000,
    refetchInterval: FIVE_MINUTES_MS,
    refetchOnWindowFocus: true,
  });
}

export function useSyncDashboardAnalyticsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => dashboardApi.syncAnalytics(),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.posts.all }),
      ]);
    },
  });
}
