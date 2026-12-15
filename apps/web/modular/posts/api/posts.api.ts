import type { ApiResponse } from '@aayeshol/types';
import { http } from '@/lib/http';
import type { PublishPostsPayload, PublishPostsResponse, SocialPostSummary } from '../types';

function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) {
    throw new Error(res.message || 'Publish request failed.');
  }
  return res.data;
}

export const postsApi = {
  async publishPosts(payload: PublishPostsPayload): Promise<PublishPostsResponse> {
    const res = await http.post<PublishPostsResponse>('/posts/publish', payload, {
      timeout: 120_000,
    });
    return unwrap(res);
  },

  async getPosts(status?: SocialPostSummary['status']): Promise<SocialPostSummary[]> {
    const res = await http.get<SocialPostSummary[]>('/posts', {
      params: status ? { status } : undefined,
    });
    return unwrap(res);
  },

  async cancelScheduledPost(id: string): Promise<{ id: string; cancelled: true }> {
    const res = await http.delete<{ id: string; cancelled: true }>(`/posts/${id}`);
    return unwrap(res);
  },
};
