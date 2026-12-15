import { BadRequestException, ConflictException, type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@/generated/prisma/client.js';
import { HttpExceptionFilter, normalizeException } from './http-exception.filter.js';

function prismaError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('database exploded', {
    code,
    clientVersion: 'test',
  });
}

function createHost() {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const response = { status, headersSent: false };
  const request = { method: 'GET', originalUrl: '/api/test', headers: {} };

  const host = {
    getType: () => 'http',
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('normalizeException', () => {
  it('preserves HttpException status and message', () => {
    const normalized = normalizeException(new ConflictException('Already connected'));
    expect(normalized).toEqual({
      status: 409,
      message: 'Already connected',
      code: 'CONFLICT',
    });
  });

  it('joins validation messages and flags them as validation errors', () => {
    const normalized = normalizeException(
      new BadRequestException({ message: ['email must be an email', 'name should not be empty'] }),
    );
    expect(normalized.status).toBe(400);
    expect(normalized.code).toBe('VALIDATION_ERROR');
    expect(normalized.message).toBe('email must be an email name should not be empty');
  });

  it('maps Prisma unique constraint failures to 409 without leaking details', () => {
    const normalized = normalizeException(prismaError('P2002'));
    expect(normalized.status).toBe(409);
    expect(normalized.code).toBe('DATABASE_CONFLICT');
    expect(normalized.message).not.toContain('database exploded');
  });

  it('maps Prisma not-found failures to 404', () => {
    const normalized = normalizeException(prismaError('P2025'));
    expect(normalized.status).toBe(404);
    expect(normalized.code).toBe('NOT_FOUND');
  });

  it('maps Prisma connection failures (P1001) to 503', () => {
    const normalized = normalizeException(prismaError('P1001'));
    expect(normalized.status).toBe(503);
    expect(normalized.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('hides unexpected error messages behind a safe internal error', () => {
    const normalized = normalizeException(new Error('JWT_SECRET=super-secret stack trace'));
    expect(normalized.status).toBe(500);
    expect(normalized.code).toBe('INTERNAL_ERROR');
    expect(normalized.message).toBe('An unexpected error occurred. Please try again later.');
  });

  it('maps Redis connection failures to 503', () => {
    const error = new Error('Redis connection refused');
    error.name = 'MaxRetriesPerRequestError';
    const normalized = normalizeException(error);
    expect(normalized.status).toBe(503);
    expect(normalized.code).toBe('REDIS_UNAVAILABLE');
  });
});

describe('HttpExceptionFilter', () => {
  it('writes the shared ApiErrorResponse envelope', () => {
    const filter = new HttpExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(new ConflictException('Already connected'), host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      success: false,
      message: 'Already connected',
      error: 'CONFLICT',
    });
  });

  it('does not write a second response when headers were already sent', () => {
    const filter = new HttpExceptionFilter();
    const { host, status } = createHost();
    const http = host.switchToHttp();
    const response = http.getResponse<{ headersSent: boolean }>();
    response.headersSent = true;

    filter.catch(new Error('stream failed'), host);

    expect(status).not.toHaveBeenCalled();
  });
});
