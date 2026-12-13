'use client';

import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/query-keys';
import { dashboardApi } from '../api/dashboard.api';

export function useDashboardSummaryQuery(days: 7 | 14 | 30, timezone?: string) {
  return useQuery({
    queryKey: queryKeys.posts.dashboardSummary(days, timezone),
    queryFn: () => dashboardApi.getSummary(days, timezone),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}
