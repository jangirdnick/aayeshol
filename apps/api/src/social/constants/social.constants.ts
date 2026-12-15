import { Platform } from '../../generated/prisma/client.js';

/**
 * Redis cache key helper for temporary OAuth state transactions.
 * Stores cryptographically secure random state bound to the authenticated user ID and platform.
 *
 * @param state - The cryptographically generated state string.
 * @returns Fully qualified Redis key string.
 *
 * @example
 * ```typescript
 * const key = KEY_OAUTH_STATE('1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed');
 * // returns 'social:oauth-state:1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'
 * ```
 */
export const KEY_OAUTH_STATE = (state: string): string => `social:oauth-state:${state}`;

/**
 * Time-To-Live (in seconds) for temporary OAuth state challenges stored in Redis.
 * 10 minutes ensures ample time for user consent on third-party provider pages.
 */
export const OAUTH_STATE_TTL_SECONDS = 10 * 60;

/**
 * Provider-to-Platform enum mapping for consistent type-safe lookup.
 */
export const SUPPORTED_SOCIAL_PLATFORMS = {
  YOUTUBE: Platform.YOUTUBE,
  LINKEDIN: Platform.LINKEDIN,
  X_TWITTER: Platform.X_TWITTER,
  INSTAGRAM: Platform.INSTAGRAM,
} as const;

/**
 * Comprehensive OAuth scopes requested for each platform for social automation, media publishing,
 * post reading, writing, deleting, and Google Drive media selection.
 */
export const OAUTH_SCOPES = {
  /**
   * Google OAuth 2.0 Scopes:
   * - YouTube: Full management (read, write/upload, edit, and delete videos and channel content)
   * - Google Drive: Read, fetch, select, and stream media files from user's Drive for automated post attachments
   * - Userinfo: Basic profile and email for account identification
   */
  YOUTUBE: [
    'https://www.googleapis.com/auth/youtube.force-ssl',
    'https://www.googleapis.com/auth/yt-analytics.readonly',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/userinfo.profile',
    'https://www.googleapis.com/auth/userinfo.email',
  ],

  /**
   * LinkedIn OAuth 2.0 Scopes:
   * - Member Social: Write & publish (w_member_social) author's posts and media
   * - OpenID Connect: Basic identity, profile, and email verification (openid, profile, email)
   * Note: r_member_social is restricted to Community Management API partners and is not available to standard self-serve apps.
   * - r_1st_connections_size is deliberately NOT requested by default: LinkedIn
   *   rejects the whole authorization flow ("Scope ... is not authorized for your
   *   application") when the scope is not enabled in the Developer Portal.
   *   Enable it in the portal first, then set LINKEDIN_EXTRA_SCOPES=r_1st_connections_size
   *   in env and reconnect — only then is it appended here.
   */
  LINKEDIN: [
    'openid',
    'profile',
    'email',
    'w_member_social',
    ...(process.env.LINKEDIN_EXTRA_SCOPES ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
  ],

  /**
   * X (Twitter) API v2 OAuth 2.0 Scopes:
   * - tweet.read: Read tweets, user timeline, and mentions
   * - tweet.write: Create, publish, edit, and delete tweets on behalf of the user
   * - users.read: Retrieve account profile details
   * - media.write: Upload and attach images and video media to tweets
   * - offline.access: Issue long-lived refresh tokens for background scheduled worker publishing
   */
  X_TWITTER: ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'],

  /**
   * Instagram API with Instagram Login Scopes:
   * - instagram_business_basic: Read user profile, username, account type, and media
   * - instagram_business_content_publish: Publish and schedule single photos, carousels, videos, and reels
   * - instagram_business_manage_comments: Read, post, and delete comments on published posts
   */
  INSTAGRAM: [
    'instagram_business_basic',
    'instagram_business_manage_insights',
    'instagram_business_content_publish',
    'instagram_business_manage_comments',
  ],
} as const;

/**
 * Normalizes an OAuth callback/redirect URL coming from env files.
 * Production env values are often pasted with surrounding quotes, trailing
 * ` # comment` annotations, or a trailing slash — any of those makes the URL
 * sent to Google/LinkedIn differ from the registered value and OAuth fails
 * with "redirect_uri does not match". Strip all three artifacts.
 */
export function normalizeOAuthCallbackUrl(raw: string): string {
  const withoutComment = raw.trim().replace(/\s+#.*$/, '');
  const withoutQuotes = withoutComment
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
  return withoutQuotes.replace(/\/+$/, '');
}
