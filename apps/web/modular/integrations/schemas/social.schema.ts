import { z } from 'zod';
import { BACKEND_PLATFORMS, SUPPORTED_PLATFORM_IDS } from '../types';

/**
 * Zod v4 schema validating supported OAuth integration platform identifiers.
 */
export const supportedPlatformSchema = z.enum(SUPPORTED_PLATFORM_IDS, {
  message: 'Unsupported integration platform.',
});

/**
 * Zod v4 schema validating canonical backend Prisma `Platform` values.
 */
export const backendPlatformSchema = z.enum(BACKEND_PLATFORMS, {
  message: 'Unsupported backend platform provider.',
});

/**
 * Zod v4 schema validating a connected social account CUID/UUID identifier.
 */
export const socialAccountIdSchema = z
  .string()
  .trim()
  .min(1, 'Account ID is required.')
  .max(128, 'Invalid account ID.');

/**
 * Zod v4 schema validating public connected account payloads returned by `GET /api/social/accounts`.
 */
export const connectedSocialAccountSchema = z.object({
  id: socialAccountIdSchema,
  provider: backendPlatformSchema,
  providerId: z.string().min(1),
  name: z.string().nullable(),
  email: z.string().nullable(),
  avatar: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  hasRefreshToken: z.boolean(),
  tokenExpiresAt: z.string().nullable(),
});

/**
 * Zod v4 schema validating OAuth callback query parameters on `/dashboard/integrations`.
 */
export const oauthCallbackQuerySchema = z.object({
  status: z.enum(['success', 'error']).optional(),
  platform: z.string().trim().optional(),
  message: z.string().trim().optional(),
  account: z.string().trim().optional(),
});

export type SupportedPlatformFormValue = z.infer<typeof supportedPlatformSchema>;
export type ConnectedSocialAccountParsed = z.infer<typeof connectedSocialAccountSchema>;
export type OAuthCallbackQueryValues = z.infer<typeof oauthCallbackQuerySchema>;
