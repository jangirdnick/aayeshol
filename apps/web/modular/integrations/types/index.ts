import type {
  ApiResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
  SupportedPlatformId,
  BackendPlatform,
  ConnectedSocialAccount,
  OAuthCallbackStatus,
} from '@aayeshol/types';

export const SUPPORTED_PLATFORM_IDS = [
  'LINKEDIN',
  'X_TWITTER',
  'INSTAGRAM',
  'YOUTUBE',
] as const satisfies readonly SupportedPlatformId[];

export const BACKEND_PLATFORMS = [
  'LINKEDIN',
  'X_TWITTER',
  'THREADS',
  'INSTAGRAM',
  'YOUTUBE',
] as const satisfies readonly BackendPlatform[];

/**
 * UI-level normalized model for a connected profile bound to a platform card.
 */
export interface ConnectedProfileData {
  id: string;
  name: string | null;
  username: string | null;
  email: string | null;
  avatar: string | null;
  profileUrl: string | null;
  connectedAt: string | Date;
  hasRefreshToken?: boolean;
  tokenExpiresAt?: string | null;
}

/**
 * Platform display metadata & active connection state.
 */
export interface SocialPlatformConfig {
  id: SupportedPlatformId;
  name: string;
  category: string;
  description: string;
  capabilities: string[];
  docsUrl?: string;
  comingSoon?: boolean;
  account?: ConnectedProfileData | null;
  isConnecting?: boolean;
}

export type FilterStatus = 'ALL' | 'CONNECTED' | 'DISCONNECTED';

export type {
  ApiResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
  SupportedPlatformId,
  BackendPlatform,
  ConnectedSocialAccount,
  OAuthCallbackStatus,
};
