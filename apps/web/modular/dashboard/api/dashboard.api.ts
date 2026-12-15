import type {
  ApiResponse,
  DashboardPlatformReportResponse,
  DashboardSummaryResponse,
  PlatformReportQuery,
} from '@aayeshol/types';
import { http } from '@/lib/http';
import { ApiClientError } from '@/lib/http/axios-client';

function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) {
    throw new ApiClientError(res.message || 'Dashboard request failed.', 400, 'DASHBOARD_ERROR');
  }
  return res.data;
}

export const dashboardApi = {
  async getSummary(days: 7 | 14 | 30 = 14, timezone?: string): Promise<DashboardSummaryResponse> {
    const res = await http.get<DashboardSummaryResponse>('/posts/dashboard-summary', {
      params: {
        days,
        ...(timezone ? { timezone } : {}),
      },
    });
    return unwrap(res);
  },

  async getPlatformReport(
    query: PlatformReportQuery = {},
  ): Promise<DashboardPlatformReportResponse> {
    const res = await http.get<DashboardPlatformReportResponse>('/dashboard/platform-report', {
      params: {
        ...(query.range ? { range: query.range } : {}),
        ...(query.startDate ? { startDate: query.startDate } : {}),
        ...(query.endDate ? { endDate: query.endDate } : {}),
        ...(query.platform ? { platform: query.platform } : {}),
        ...(query.timezone ? { timezone: query.timezone } : {}),
        ...(query.refresh ? { refresh: 'true' } : {}),
      },
    });
    return unwrap(res);
  },

  async syncAnalytics(): Promise<{ synced: number; failed: number }> {
    const res = await http.post<{ synced: number; failed: number }>('/posts/analytics/sync');
    return unwrap(res);
  },
};
