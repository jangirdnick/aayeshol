import { Injectable, Logger } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy as OAuth2Strategy } from 'passport-oauth2';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Platform } from '../../generated/prisma/client.js';
import { OAUTH_SCOPES, normalizeOAuthCallbackUrl } from '../constants/social.constants.js';
import type { SocialAuthProfile } from '../types/social.types.js';

interface InstagramProfileResponse {
  id: string;
  username: string;
  name?: string;
  account_type?: string;
  profile_picture_url?: string;
}

/**
 * Passport.js Strategy for Instagram account connection via Instagram Basic Display / Graph API.
 *
 * ### Architecture & Compatibility Notice
 * The legacy `passport-instagram` package attempts to query `https://api.instagram.com/v1/users/self`,
 * an endpoint that was permanently sunset by Meta in 2020. Attempting to use that package directly
 * results in HTTP 404/400 errors from Meta.
 *
 * To ensure reliable, production-grade connectivity with current Meta platforms, this strategy utilizes
 * `passport-oauth2` targeting current Instagram API endpoints:
 * - Authorization: `https://api.instagram.com/oauth/authorize`
 * - Token Exchange: `https://api.instagram.com/oauth/access_token`
 * - Profile: `https://graph.instagram.com/me?fields=id,username,name,account_type,profile_picture_url`
 *
 * ### Permissions & Lifespan
 * - Requests `instagram_business_basic`, `instagram_business_content_publish`, and `instagram_business_manage_comments` scopes.
 * - Handles exchange for long-lived tokens (60 days) to support reliable background scheduling.
 */
@Injectable()
export class InstagramStrategy extends PassportStrategy(OAuth2Strategy, 'instagram', true) {
  private readonly logger = new Logger(InstagramStrategy.name);

  constructor(private readonly configService: ConfigService) {
    super({
      authorizationURL: 'https://api.instagram.com/oauth/authorize',
      tokenURL: 'https://api.instagram.com/oauth/access_token',
      clientID: configService.getOrThrow<string>('INSTAGRAM_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('INSTAGRAM_CLIENT_SECRET'),
      callbackURL: normalizeOAuthCallbackUrl(
        configService.getOrThrow<string>('INSTAGRAM_CALLBACK_URL'),
      ),
      scope: [...OAUTH_SCOPES.INSTAGRAM],
      scopeSeparator: ',',
      passReqToCallback: true,
    });
  }

  /**
   * Fetches the user profile from the modern Instagram Graph endpoint including profile picture URL.
   *
   * @param accessToken - Plaintext Instagram access token.
   * @param done - Callback passed by passport-oauth2.
   */
  override userProfile(
    accessToken: string,
    done: (err?: Error | null, profile?: InstagramProfileResponse) => void,
  ): void {
    fetch(
      `https://graph.instagram.com/me?fields=id,username,name,account_type,profile_picture_url&access_token=${accessToken}`,
    )
      .then(async (response) => {
        if (!response.ok) {
          // Fallback to basic fields if profile_picture_url or name is unavailable
          const fallbackRes = await fetch(
            `https://graph.instagram.com/me?fields=id,username,account_type&access_token=${accessToken}`,
          );
          if (fallbackRes.ok) {
            return fallbackRes.json() as Promise<InstagramProfileResponse>;
          }
          const errorText = await response.text();
          throw new Error(`Instagram Graph API /me failed (${response.status}): ${errorText}`);
        }
        return response.json() as Promise<InstagramProfileResponse>;
      })
      .then((body) => {
        done(null, body);
      })
      .catch((error: Error) => {
        this.logger.error(`Failed to fetch Instagram user profile: ${error.message}`);
        done(error);
      });
  }

  /**
   * Passport verify callback executed after token exchange.
   * Exchanges short-lived token for a long-lived 60-day token when possible.
   *
   * @param req - Express Request object.
   * @param accessToken - Plaintext access token.
   * @param refreshToken - Optional refresh token.
   * @param params - Additional parameters from token endpoint.
   * @param profile - Instagram profile object.
   * @returns Normalized SocialAuthProfile payload with avatar URL.
   */
  async validate(
    req: Request,
    accessToken: string,
    refreshToken: string | undefined,
    params: { expires_in?: number },
    profile: InstagramProfileResponse,
  ): Promise<SocialAuthProfile> {
    let finalAccessToken = accessToken;
    let expiresIn = params?.expires_in ? Number(params.expires_in) : 60 * 24 * 3600;

    // Exchange short-lived token (1 hour) for long-lived token (60 days)
    try {
      const clientSecret = this.configService.getOrThrow<string>('INSTAGRAM_CLIENT_SECRET');
      const exchangeRes = await fetch(
        `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${clientSecret}&access_token=${accessToken}`,
      );
      if (exchangeRes.ok) {
        const data = (await exchangeRes.json()) as {
          access_token?: string;
          expires_in?: number;
          token_type?: string;
        };
        if (data.access_token) {
          finalAccessToken = data.access_token;
          expiresIn = data.expires_in ?? 60 * 24 * 3600;
          this.logger.log(
            `Successfully exchanged Instagram token for long-lived token (expires in ${expiresIn}s)`,
          );
        }
      }
    } catch (exchangeError) {
      this.logger.warn(
        `Failed to exchange Instagram short-lived token for long-lived token: ${(exchangeError as Error).message}`,
      );
    }

    const tokenExpiry = new Date(Date.now() + expiresIn * 1000);

    const socialProfile: SocialAuthProfile = {
      provider: Platform.INSTAGRAM,
      providerId: profile.id,
      name: profile.name || (profile.username ? `@${profile.username}` : profile.id),
      avatar: profile.profile_picture_url,
      accessToken: finalAccessToken,
      refreshToken: refreshToken || undefined,
      tokenExpiry,
      grantedScopes: [...OAUTH_SCOPES.INSTAGRAM],
    };

    return socialProfile;
  }
}
