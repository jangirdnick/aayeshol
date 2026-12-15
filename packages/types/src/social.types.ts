/**
 * @file social.types.ts
 * Shared Social & Media OAuth Integration contracts for Backend (apps/api) and Frontend (apps/web).
 */

/**
 * Supported OAuth integration platform identifiers exposed in the UI and API routes.
 */
export type SupportedPlatformId = 'LINKEDIN' | 'X_TWITTER' | 'INSTAGRAM' | 'YOUTUBE';

export type BackendPlatform = 'LINKEDIN' | 'X_TWITTER' | 'THREADS' | 'INSTAGRAM' | 'YOUTUBE';

/**
 * Public response contract for a connected social or media account returned by `GET /api/social/accounts`.
 * Sensitive OAuth tokens are strictly omitted for security.
 */
export interface ConnectedSocialAccount {
  id: string;
  provider: BackendPlatform;
  providerId: string;
  name: string | null;
  email: string | null;
  avatar: string | null;
  createdAt: string;
  updatedAt: string;
  hasRefreshToken: boolean;
  tokenExpiresAt: string | null;
}

/**
 * Status query parameter returned on OAuth callback redirect to `/dashboard/integrations`.
 */
export type OAuthCallbackStatus = 'success' | 'error';
