import type { ApiResponse, DashboardSummaryResponse } from '@aayeshol/types';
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
};
