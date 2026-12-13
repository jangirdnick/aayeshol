import type {
  ApiResponse,
  DeleteAccountPayload,
  SafeUser,
  UpdateProfilePayload,
  UserSessionSummary,
} from '@aayeshol/types';
import { http } from '@/lib/http';
import { ApiClientError } from '@/lib/http/axios-client';

function unwrap<T>(res: ApiResponse<T>): T {
  if (!res.success) {
    throw new ApiClientError(res.message || 'Settings request failed.', 400, 'SETTINGS_ERROR');
  }
  return res.data;
}

export const settingsApi = {
  async updateProfile(payload: UpdateProfilePayload): Promise<SafeUser> {
    const res = await http.patch<SafeUser>('/auth/profile', payload);
    return unwrap(res);
  },

  async getSessions(): Promise<UserSessionSummary[]> {
    const res = await http.get<UserSessionSummary[]>('/auth/sessions');
    return unwrap(res);
  },

  async revokeSession(sessionId: string): Promise<{ id: string; revoked: boolean }> {
    const res = await http.delete<{ id: string; revoked: boolean }>(
      `/auth/sessions/${encodeURIComponent(sessionId)}`,
    );
    return unwrap(res);
  },

  /**
   * Permanently deletes the authenticated user's account and all related data.
   * Requires the current password and an explicit `DELETE` confirmation.
   */
  async deleteAccount(payload: DeleteAccountPayload): Promise<null> {
    const res = await http.delete<null>('/auth/account', { data: payload });
    return unwrap(res);
  },
};
