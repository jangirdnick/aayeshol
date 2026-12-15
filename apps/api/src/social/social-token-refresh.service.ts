import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailService } from '../infrastructure/mail/mail.service.js';
import { Platform } from '../generated/prisma/enums.js';
import { SocialService } from './social.service.js';

const REFRESH_THRESHOLD_MS = 48 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

/**
 * Only YouTube (and X when enabled) issue standard OAuth2 refresh tokens for silent renewal.
 * X (Twitter) is currently paused ("Coming Soon"). LinkedIn and Instagram do not support
 * proactive auto-refresh and rely on expiry alerts.
 */
const AUTO_REFRESH_PROVIDERS: ReadonlySet<Platform> = new Set([Platform.YOUTUBE]);

/**
 * T3a/T3b/T9: Proactive OAuth token lifecycle for connected social accounts.
 *
 * Every 6h (and once shortly after boot) it scans SocialToken rows expiring
 * within 48h. Eligible providers (`X_TWITTER`, `YOUTUBE`) with a refresh token
 * get a fresh access token minted silently. Non-refreshable providers
 * (`LINKEDIN`, `INSTAGRAM`, etc.) are skipped from auto-refresh and receive
 * a deduplicated warning email so the user can reconnect before publishing breaks.
 */
@Injectable()
export class SocialTokenRefreshService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SocialTokenRefreshService.name);
  private timer: NodeJS.Timeout | null = null;
  private initialTimer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly alerted = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly socialService: SocialService,
    private readonly mailService: MailService,
  ) {}

  onModuleInit(): void {
    this.initialTimer = setTimeout(() => void this.runSweep(), 30_000);
    this.initialTimer.unref();
    this.timer = setInterval(() => void this.runSweep(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.initialTimer) clearTimeout(this.initialTimer);
    if (this.timer) clearInterval(this.timer);
  }

  async runSweep(): Promise<{ refreshed: number; alerted: number; failed: number }> {
    if (this.running) return { refreshed: 0, alerted: 0, failed: 0 };
    this.running = true;
    let refreshed = 0;
    let alerted = 0;
    let failed = 0;
    try {
      const horizon = new Date(Date.now() + REFRESH_THRESHOLD_MS);
      const expiring = await this.prisma.socialToken.findMany({
        where: { tokenExpiry: { lte: horizon } },
        include: {
          socialAccount: {
            include: { user: { select: { id: true, name: true, email: true } } },
          },
        },
      });

      for (const token of expiring) {
        const account = token.socialAccount;

        if (account.provider === Platform.X_TWITTER) {
          this.logger.debug(`Skipping X_TWITTER account ${account.id} (Coming Soon)`);
          continue;
        }

        if (!AUTO_REFRESH_PROVIDERS.has(account.provider)) {
          this.logger.debug(
            `Skipping auto-refresh for ${account.provider} account ${account.id} (provider does not support auto-refresh)`,
          );
          if (await this.sendExpiryAlert(account, token.tokenExpiry)) alerted++;
          continue;
        }

        try {
          const tokens = await this.socialService.getDecryptedTokens(account.id);
          const didRefresh = tokens.refreshToken
            ? await this.refreshByProvider(account.provider, account.id, tokens)
            : false;

          if (didRefresh) {
            refreshed++;
            this.logger.log(`Auto-refreshed ${account.provider} token for account ${account.id}`);
          } else {
            failed++;
            if (await this.sendExpiryAlert(account, token.tokenExpiry)) alerted++;
          }
        } catch (err: unknown) {
          failed++;
          this.logger.warn(
            `Token auto-refresh failed for ${account.provider} account ${account.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
          if (await this.sendExpiryAlert(account, token.tokenExpiry)) alerted++;
        }
      }
    } finally {
      this.running = false;
    }
    if (refreshed || alerted || failed) {
      this.logger.log(
        `Token sweep done: refreshed=${refreshed} alerted=${alerted} failed=${failed}`,
      );
    }
    return { refreshed, alerted, failed };
  }

  private async refreshByProvider(
    provider: Platform,
    accountId: string,
    tokens: { accessToken: string; refreshToken: string | null },
  ): Promise<boolean> {
    switch (provider) {
      case Platform.YOUTUBE: {
        if (!tokens.refreshToken) return false;
        const clientId = this.config.get<string>('YOUTUBE_CLIENT_ID');
        const clientSecret = this.config.get<string>('YOUTUBE_CLIENT_SECRET');
        if (!clientId || !clientSecret) return false;
        const res = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: tokens.refreshToken,
            grant_type: 'refresh_token',
          }).toString(),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as { access_token?: string; expires_in?: number };
        if (!data.access_token) return false;
        await this.socialService.updateRefreshedAccessToken(
          accountId,
          data.access_token,
          data.expires_in ?? 3600,
        );
        return true;
      }
      case Platform.X_TWITTER: {
        if (!tokens.refreshToken) return false;
        const clientId = this.config.get<string>('TWITTER_CLIENT_ID');
        const clientSecret = this.config.get<string>('TWITTER_CLIENT_SECRET');
        if (!clientId || !clientSecret) return false;
        const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const res = await fetch('https://api.twitter.com/2/oauth2/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Basic ${basicAuth}`,
          },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: tokens.refreshToken,
            client_id: clientId,
          }).toString(),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) return false;
        const data = (await res.json()) as {
          access_token?: string;
          expires_in?: number;
          refresh_token?: string;
        };
        if (!data.access_token) return false;
        await this.socialService.updateRefreshedAccessToken(
          accountId,
          data.access_token,
          data.expires_in ?? 7200,
          data.refresh_token,
        );
        return true;
      }
      default:
        return false;
    }
  }

  private async sendExpiryAlert(
    account: { id: string; provider: Platform; user: { name: string; email: string } },
    tokenExpiry: Date | null,
  ): Promise<boolean> {
    const key = `${account.id}:${tokenExpiry?.getTime() ?? 'none'}`;
    if (this.alerted.has(key)) return false;
    this.alerted.add(key);
    const expiryLabel = tokenExpiry ? tokenExpiry.toUTCString() : 'soon';
    try {
      await this.mailService.sendEmail(
        account.user.email,
        `Aayeshol: Your ${account.provider} connection needs attention`,
        `<p>Hi ${account.user.name || 'Creator'},</p><p>Your <strong>${account.provider}</strong> connection could not be renewed automatically and expires around <strong>${expiryLabel}</strong>. Scheduled posts for this platform may fail until you reconnect.</p><p>Please reconnect it in Aayeshol Integrations.</p>`,
      );
      return true;
    } catch (err: unknown) {
      this.logger.warn(
        `Expiry alert email failed for account ${account.id}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }
}
