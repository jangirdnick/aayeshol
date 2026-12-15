import type { ApiResponse } from '@aayeshol/types';
import { http } from '@/lib/http';
import type { CreateDraftPayload, PostDraftDto, UpdateDraftPayload } from '../types';

function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) {
    throw new Error(res.message || 'Draft request failed.');
  }
  return res.data;
}

export const draftsApi = {
  async createDraft(payload: CreateDraftPayload): Promise<PostDraftDto> {
    const res = await http.post<PostDraftDto>('/drafts', payload);
    return unwrap(res);
  },

  async getDrafts(): Promise<PostDraftDto[]> {
    const res = await http.get<PostDraftDto[]>('/drafts');
    return unwrap(res);
  },

  async getDraftById(id: string): Promise<PostDraftDto> {
    const res = await http.get<PostDraftDto>(`/drafts/${id}`);
    return unwrap(res);
  },

  async updateDraft(id: string, payload: UpdateDraftPayload): Promise<PostDraftDto> {
    const res = await http.patch<PostDraftDto>(`/drafts/${id}`, payload);
    return unwrap(res);
  },

  async deleteDraft(id: string): Promise<{ id: string; deleted: true }> {
    const res = await http.delete<{ id: string; deleted: true }>(`/drafts/${id}`);
    return unwrap(res);
  },
};
