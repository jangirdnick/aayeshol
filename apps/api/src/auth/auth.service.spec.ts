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
