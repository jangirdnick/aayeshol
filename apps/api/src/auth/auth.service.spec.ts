import type { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import type { MailService } from '../infrastructure/mail/mail.service.js';
import type { RedisService } from '../infrastructure/redis/redis.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import type { AuthHelperService } from './helpers/auth-helper.service.js';
import type { AuthenticatedUser } from './types/auth.types.js';

function createService(sessions: Array<Record<string, unknown>>) {
  const findMany = vi.fn().mockResolvedValue(sessions);
  const prisma = { session: { findMany } } as unknown as PrismaService;

  const service = new AuthService(
    prisma,
    {} as unknown as RedisService,
    {} as unknown as MailService,
    {} as unknown as ConfigService,
    {} as unknown as AuthHelperService,
  );

  return { service, findMany };
}

const user: AuthenticatedUser = {
  userId: 'user-1',
  sessionId: 'session-current',
  requestId: 'req-1',
};

describe('AuthService.getSessions', () => {
  it('queries only real Session columns and flags the JWT session as current', async () => {
    const createdAt = new Date('2026-01-01T10:00:00.000Z');
    const expiresAt = new Date('2026-01-01T17:00:00.000Z');

    const { service, findMany } = createService([
      {
        id: 'session-current',
        ipAddress: '127.0.0.1',
        userAgent: 'vitest',
        createdAt,
        expiresAt,
      },
      {
        id: 'session-other',
        ipAddress: null,
        userAgent: null,
        createdAt,
        expiresAt,
      },
    ]);

    const result = await service.getSessions(user, user);

    expect(findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        expiresAt: { gt: expect.any(Date) as Date },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    // The select must never reference the removed/non-existent `tokenHash` column.
    const select = findMany.mock.calls[0][0].select as Record<string, unknown>;
    expect(select).not.toHaveProperty('tokenHash');

    expect(result).toEqual({
      success: true,
      message: 'Active sessions retrieved',
      data: [
        {
          id: 'session-current',
          ipAddress: '127.0.0.1',
          userAgent: 'vitest',
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          isCurrent: true,
        },
        {
          id: 'session-other',
          ipAddress: null,
          userAgent: null,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          isCurrent: false,
        },
      ],
    });
  });
});

describe('AuthService.deleteAccount', () => {
  const passwordHash = bcrypt.hashSync('correct-password', 4);

  function createDeleteService(options?: { passwordHash?: string; mailError?: Error }) {
    const accountFindUnique = vi.fn().mockResolvedValue({
      password: options?.passwordHash ?? passwordHash,
      user: { email: 'deleted@example.com', name: 'Deleted User' },
    });
    const sessionFindMany = vi
      .fn()
      .mockResolvedValue([{ id: 'session-current' }, { id: 'session-other' }]);
    const userDelete = vi.fn().mockResolvedValue({ id: 'user-1' });
    const redisDel = vi.fn().mockResolvedValue(undefined);
    const sendEmail = options?.mailError
      ? vi.fn().mockRejectedValue(options.mailError)
      : vi.fn().mockResolvedValue({ id: 'email-1' });
    const clearRefreshCookie = vi.fn();
    const handleError = vi.fn((_logger: unknown, _operation: string, error: unknown): never => {
      throw error;
    });

    const prisma = {
      account: { findUnique: accountFindUnique },
      session: { findMany: sessionFindMany },
      user: { delete: userDelete },
    } as unknown as PrismaService;

    const helper = {
      clearRefreshCookie,
      handleError,
      formatContext: () => '',
    } as unknown as AuthHelperService;

    const service = new AuthService(
      prisma,
      { del: redisDel } as unknown as RedisService,
      { sendEmail } as unknown as MailService,
      {} as unknown as ConfigService,
      helper,
    );

    return {
      service,
      accountFindUnique,
      sessionFindMany,
      userDelete,
      redisDel,
      clearRefreshCookie,
      sendEmail,
    };
  }

  it('verifies the password, deletes the user, evicts session caches, clears the cookie, and emails the deleted address', async () => {
    const { service, accountFindUnique, userDelete, redisDel, clearRefreshCookie, sendEmail } =
      createDeleteService();
    const res = {} as never;

    const result = await service.deleteAccount(
      user,
      { password: 'correct-password', confirmation: 'DELETE' },
      res,
      user,
    );

    expect(accountFindUnique).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      select: { password: true, user: { select: { email: true, name: true } } },
    });
    expect(userDelete).toHaveBeenCalledWith({ where: { id: 'user-1' } });
    expect(redisDel).toHaveBeenCalledTimes(2);
    expect(redisDel).toHaveBeenCalledWith('auth:session:session-current', user);
    expect(redisDel).toHaveBeenCalledWith('auth:session:session-other', user);
    expect(clearRefreshCookie).toHaveBeenCalledWith(res);
    expect(result).toEqual({ success: true, message: 'Account permanently deleted', data: null });

    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      'deleted@example.com',
      'Your Aayeshol account has been deleted',
      expect.stringContaining('permanently deleted') as string,
      undefined,
      user,
    );
  });

  it('still completes deletion when the confirmation email fails (non-blocking)', async () => {
    const { service, userDelete, sendEmail } = createDeleteService({
      mailError: new Error('Resend unavailable'),
    });

    const result = await service.deleteAccount(
      user,
      { password: 'correct-password', confirmation: 'DELETE' },
      {} as never,
      user,
    );

    // Flush the fire-and-forget rejection handler.
    await Promise.resolve();
    expect(userDelete).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ success: true, message: 'Account permanently deleted', data: null });
  });

  it('rejects an incorrect password without deleting anything', async () => {
    const { service, userDelete, redisDel, clearRefreshCookie, sendEmail } = createDeleteService();
    const res = {} as never;

    await expect(
      service.deleteAccount(
        user,
        { password: 'wrong-password', confirmation: 'DELETE' },
        res,
        user,
      ),
    ).rejects.toThrow('Incorrect password. Account deletion cancelled.');

    expect(userDelete).not.toHaveBeenCalled();
    expect(redisDel).not.toHaveBeenCalled();
    expect(clearRefreshCookie).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('throws not found when the account row is missing', async () => {
    const { service, accountFindUnique, userDelete } = createDeleteService();
    accountFindUnique.mockResolvedValueOnce(null);

    await expect(
      service.deleteAccount(
        user,
        { password: 'correct-password', confirmation: 'DELETE' },
        {} as never,
        user,
      ),
    ).rejects.toThrow('Account not found.');
    expect(userDelete).not.toHaveBeenCalled();
  });
});

describe('AuthService T1 Demo Access Bypass', () => {
  const ctx = { requestId: 'req-demo', ipAddress: '127.0.0.1', userAgent: 'vitest' };
  const demoPassHash = bcrypt.hashSync('DemoPass!2026', 4);

  function createAuthService(env: Record<string, string>) {
    const userFindUnique = vi.fn();
    const userUpdate = vi.fn();
    const userCreate = vi.fn();
    const accountCreate = vi.fn();
    const prisma = {
      user: { findUnique: userFindUnique, update: userUpdate, create: userCreate },
      account: { create: accountCreate },
      $transaction: vi.fn((cb: (tx: unknown) => unknown) =>
        cb({
          user: { create: userCreate },
          account: { create: accountCreate },
        }),
      ),
    } as unknown as PrismaService;

    const config = {
      get: vi.fn((key: string) => env[key]),
    } as unknown as ConfigService;

    const createSessionAndTokens = vi.fn().mockResolvedValue({
      sessionId: 'sess-demo-1',
      accessToken: 'jwt-demo-token',
      refreshToken: 'refresh-demo-token',
    });
    const issueLoginOtpChallenge = vi.fn().mockResolvedValue('otp-challenge-1');
    const toSafeUser = vi.fn((u: Record<string, unknown>) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: u.emailVerified,
    }));
    const helper = {
      createSessionAndTokens,
      issueLoginOtpChallenge,
      toSafeUser,
      formatContext: vi.fn(() => ''),
      handleError: vi.fn((_l: unknown, _op: string, err: unknown): never => {
        throw err;
      }),
    } as unknown as AuthHelperService;

    const service = new AuthService(
      prisma,
      {} as unknown as RedisService,
      {} as unknown as MailService,
      config,
      helper,
    );

    const cookie = vi.fn();
    const res = { cookie } as never;

    return {
      service,
      userFindUnique,
      userUpdate,
      userCreate,
      accountCreate,
      createSessionAndTokens,
      issueLoginOtpChallenge,
      cookie,
      res,
    };
  }

  it('bypasses email verification and login OTP for allowlisted email in DB', async () => {
    const {
      service,
      userFindUnique,
      userUpdate,
      createSessionAndTokens,
      issueLoginOtpChallenge,
      cookie,
      res,
    } = createAuthService({
      DEMO_ACCESS_EMAILS: 'recruiter@example.com, test@example.com',
      DEMO_ACCESS_PASSWORD: 'DemoPass!2026',
    });

    const dbUser = {
      id: 'demo-user-1',
      name: 'Demo Reviewer',
      lastName: null,
      email: 'recruiter@example.com',
      emailVerified: false,
      avatar: null,
      role: 'USER',
      createdAt: new Date(),
      updatedAt: new Date(),
      account: { id: 'acc-1', password: demoPassHash },
    };
    userFindUnique.mockResolvedValueOnce(dbUser);
    userUpdate.mockResolvedValueOnce({ ...dbUser, emailVerified: true });

    const result = await service.login(
      { email: 'Recruiter@Example.com', password: 'DemoPass!2026' },
      ctx,
      res,
    );

    expect(issueLoginOtpChallenge).not.toHaveBeenCalled();
    expect(userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'demo-user-1' },
        data: { emailVerified: true },
      }),
    );
    expect(createSessionAndTokens).toHaveBeenCalledWith('demo-user-1', '127.0.0.1', 'vitest');
    expect(cookie).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      success: true,
      data: {
        bypassedOtp: true,
        accessToken: 'jwt-demo-token',
        user: { id: 'demo-user-1', email: 'recruiter@example.com', emailVerified: true },
      },
    });
  });

  it('rejects allowlisted email when password does not match DB/env', async () => {
    const { service, userFindUnique, issueLoginOtpChallenge, res } = createAuthService({
      DEMO_ACCESS_EMAILS: 'recruiter@example.com',
      DEMO_ACCESS_PASSWORD: 'DemoPass!2026',
    });

    userFindUnique.mockResolvedValueOnce({
      id: 'demo-user-1',
      email: 'recruiter@example.com',
      emailVerified: true,
      account: { id: 'acc-1', password: demoPassHash },
    });

    await expect(
      service.login({ email: 'recruiter@example.com', password: 'WrongPassword1!' }, ctx, res),
    ).rejects.toThrow('Invalid email or password');
    expect(issueLoginOtpChallenge).not.toHaveBeenCalled();
  });

  it('auto-provisions allowlisted user in DB on first login when DEMO_ACCESS_PASSWORD matches', async () => {
    const { service, userFindUnique, userCreate, accountCreate, createSessionAndTokens, res } =
      createAuthService({
        DEMO_ACCESS_EMAILS: 'recruiter@example.com',
        DEMO_ACCESS_PASSWORD: 'DemoPass!2026',
      });

    userFindUnique.mockResolvedValueOnce(null);
    userCreate.mockResolvedValueOnce({
      id: 'demo-user-new',
      name: 'Demo Reviewer',
      lastName: null,
      email: 'recruiter@example.com',
      emailVerified: true,
      avatar: null,
      role: 'USER',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    accountCreate.mockResolvedValueOnce({ id: 'acc-new' });

    const result = await service.login(
      { email: 'recruiter@example.com', password: 'DemoPass!2026' },
      ctx,
      res,
    );

    expect(userCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'recruiter@example.com',
          emailVerified: true,
        }),
      }),
    );
    expect(createSessionAndTokens).toHaveBeenCalledWith('demo-user-new', '127.0.0.1', 'vitest');
    expect(result).toMatchObject({
      success: true,
      data: { bypassedOtp: true, accessToken: 'jwt-demo-token' },
    });
  });

  it('keeps normal 2FA OTP flow for non-allowlisted users and when DEMO_ACCESS_EMAILS is empty', async () => {
    const { service, userFindUnique, issueLoginOtpChallenge, createSessionAndTokens, res } =
      createAuthService({
        DEMO_ACCESS_EMAILS: '',
      });

    userFindUnique.mockResolvedValueOnce({
      id: 'normal-user',
      name: 'Normal',
      email: 'normal@example.com',
      emailVerified: true,
      account: { id: 'acc-norm', password: demoPassHash },
    });

    const result = await service.login(
      { email: 'normal@example.com', password: 'DemoPass!2026' },
      ctx,
      res,
    );

    expect(createSessionAndTokens).not.toHaveBeenCalled();
    expect(issueLoginOtpChallenge).toHaveBeenCalledWith('normal@example.com', 'Normal', ctx);
    expect(result).toMatchObject({
      success: true,
      data: { challengeId: 'otp-challenge-1' },
    });
  });
});
