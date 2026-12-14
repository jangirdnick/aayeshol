import type { ApiResponse } from '@aayeshol/types';
import { http } from '@/lib/http';
import { ApiClientError } from '@/lib/http/axios-client';
import { calendarDayQuerySchema, calendarOverviewQuerySchema } from '../schemas/calendar.schema';
import type {
  CalendarDayPostsQuery,
  CalendarDayPostsResponse,
  CalendarOverviewResponse,
  PostThreadDetailResponse,
  SocialPostSummary,
  UpdatePostPayload,
} from '../types';

function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) {
    throw new ApiClientError(res.message || 'Calendar request failed.', 400, 'CALENDAR_ERROR');
  }
  return res.data;
}

export const calendarApi = {
  async getOverview(month?: string, timezone?: string): Promise<CalendarOverviewResponse> {
    const parsed = calendarOverviewQuerySchema.safeParse({ month, timezone });
    if (!parsed.success) {
      throw new ApiClientError(
        parsed.error.issues[0]?.message ?? 'Invalid calendar month query.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const res = await http.get<CalendarOverviewResponse>('/posts/calendar', {
      params: {
        ...(parsed.data.month ? { month: parsed.data.month } : {}),
        ...(parsed.data.timezone ? { timezone: parsed.data.timezone } : {}),
      },
    });
    return unwrap(res);
  },

  async getDayPosts(query: CalendarDayPostsQuery): Promise<CalendarDayPostsResponse> {
    const parsed = calendarDayQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new ApiClientError(
        parsed.error.issues[0]?.message ?? 'Invalid calendar date query.',
        400,
        'VALIDATION_ERROR',
      );
    }

    const res = await http.get<CalendarDayPostsResponse>('/posts/calendar/day', {
      params: parsed.data,
    });
    return unwrap(res);
  },

  async syncAnalytics(): Promise<{ synced: number; failed: number }> {
    const res = await http.post<{ synced: number; failed: number }>('/posts/analytics/sync');
    return unwrap(res);
  },

  async getPostDetail(postId: string): Promise<PostThreadDetailResponse> {
    const res = await http.get<PostThreadDetailResponse>(`/posts/${encodeURIComponent(postId)}`);
    return unwrap(res);
  },

  async updatePost(postId: string, payload: UpdatePostPayload): Promise<SocialPostSummary> {
    const res = await http.patch<SocialPostSummary>(
      `/posts/${encodeURIComponent(postId)}`,
      payload,
    );
    return unwrap(res);
  },

  async deletePost(
    postId: string,
  ): Promise<{ id: string; deleted?: boolean; cancelled?: boolean }> {
    const res = await http.delete<{ id: string; deleted?: boolean; cancelled?: boolean }>(
      `/posts/${encodeURIComponent(postId)}`,
    );
    return unwrap(res);
  },
};
