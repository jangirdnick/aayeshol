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
 * T3a/T3b: Proactive OAuth token lifecycle for connected social accounts.
 *
 * Every 6h (and once shortly after boot) it scans SocialToken rows expiring
 * within 48h. Accounts WITH a refresh token get a fresh access token minted
 * silently (Google refresh_token grant / LinkedIn refresh_token grant /
 * Instagram ig_refresh_token exchange). Accounts that cannot be refreshed
 * get a warning email (deduped per expiry) so the user can re-connect
 * before scheduled publishing breaks.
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
        if (account.provider === Platform.X_TWITTER) continue; // X not in use
        try {
          const tokens = await this.socialService.getDecryptedTokens(account.id);
          const didRefresh = tokens.refreshToken
            ? await this.refreshByProvider(account.provider, account.id, tokens)
            : account.provider === Platform.INSTAGRAM &&
              (await this.refreshInstagram(account.id, tokens.accessToken));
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
      case Platform.LINKEDIN: {
        if (!tokens.refreshToken) return false;
        const clientId = this.config.get<string>('LINKEDIN_CLIENT_ID');
        const clientSecret = this.config.get<string>('LINKEDIN_CLIENT_SECRET');
        if (!clientId || !clientSecret) return false;
        const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: tokens.refreshToken,
            client_id: clientId,
            client_secret: clientSecret,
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
          data.expires_in ?? 3600,
          data.refresh_token,
        );
        return true;
      }
      case Platform.INSTAGRAM:
        return this.refreshInstagram(accountId, tokens.accessToken);
      default:
        return false;
    }
  }

  private async refreshInstagram(accountId: string, currentAccessToken: string): Promise<boolean> {
    const url = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(currentAccessToken)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return false;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return false;
    await this.socialService.updateRefreshedAccessToken(
      accountId,
      data.access_token,
      data.expires_in ?? 3600 * 24,
    );
    return true;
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
