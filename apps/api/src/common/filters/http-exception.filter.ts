import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorResponse } from '@aayeshol/types';

import { Prisma } from '@/generated/prisma/client.js';

/**
 * Stable, machine-readable error identifiers returned to API clients.
 * The frontend maps these values onto user-facing titles and hints.
 */
export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'UNPROCESSABLE_ENTITY'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | 'DATABASE_UNAVAILABLE'
  | 'DATABASE_CONFLICT'
  | 'DATABASE_ERROR'
  | 'REDIS_UNAVAILABLE'
  | 'QUEUE_UNAVAILABLE'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_ERROR';

interface NormalizedError {
  status: number;
  message: string;
  code: ApiErrorCode;
}

const STATUS_TO_CODE: Record<number, ApiErrorCode> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'UNSUPPORTED_MEDIA_TYPE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.BAD_GATEWAY]: 'UPSTREAM_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'UPSTREAM_UNAVAILABLE',
  [HttpStatus.GATEWAY_TIMEOUT]: 'UPSTREAM_UNAVAILABLE',
};

const PRISMA_ERROR_MAP: Record<string, { status: number; message: string; code: ApiErrorCode }> = {
  P1001: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'Unable to reach the database server. Please try again shortly.',
    code: 'DATABASE_UNAVAILABLE',
  },
  P1002: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'The database connection timed out. Please try again shortly.',
    code: 'DATABASE_UNAVAILABLE',
  },
  P1008: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'The database operation timed out. Please try again shortly.',
    code: 'DATABASE_UNAVAILABLE',
  },
  P1017: {
    status: HttpStatus.SERVICE_UNAVAILABLE,
    message: 'The database connection was closed unexpectedly. Please try again shortly.',
    code: 'DATABASE_UNAVAILABLE',
  },
  P2002: {
    status: HttpStatus.CONFLICT,
    message: 'A record with these details already exists.',
    code: 'DATABASE_CONFLICT',
  },
  P2003: {
    status: HttpStatus.BAD_REQUEST,
    message: 'This action references a record that no longer exists.',
    code: 'BAD_REQUEST',
  },
  P2025: {
    status: HttpStatus.NOT_FOUND,
    message: 'The requested record could not be found.',
    code: 'NOT_FOUND',
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function extractHttpMessage(exception: HttpException): string {
  const response = exception.getResponse();

  if (typeof response === 'string' && response.trim().length > 0) {
    return response;
  }

  if (isRecord(response)) {
    const message = response.message;

    if (Array.isArray(message)) {
      const details = message.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      );
      if (details.length > 0) {
        return details.join(' ');
      }
    }

    if (typeof message === 'string' && message.trim().length > 0) {
      return message;
    }

    const error = response.error;
    if (typeof error === 'string' && error.trim().length > 0) {
      return error;
    }
  }

  return exception.message || 'The request could not be completed.';
}

function looksLikeRedisError(error: unknown): boolean {
  if (!isRecord(error)) return false;

  const name = typeof error.name === 'string' ? error.name : '';
  const message = typeof error.message === 'string' ? error.message : '';
  const code = typeof error.code === 'string' ? error.code : '';
  const text = `${name} ${message}`;

  return (
    code === 'ECONNREFUSED' ||
    /Redis|ioredis|MaxRetriesPerRequest|ClusterAllFailed|BullMQ/iu.test(text)
  );
}

function looksLikeUpstreamError(error: unknown): boolean {
  if (!isRecord(error)) return false;

  const name = typeof error.name === 'string' ? error.name : '';
  const message = typeof error.message === 'string' ? error.message : '';
  const code = typeof error.code === 'string' ? error.code : '';

  return (
    name === 'FetchError' ||
    name === 'AbortError' ||
    ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(code) ||
    /fetch failed|network error|socket hang up|upstream/iu.test(message)
  );
}

/**
 * Normalizes any thrown value into a safe HTTP status, message, and stable error code.
 * Internal details (Prisma queries, provider payloads, stack traces, credentials) are
 * never returned to the client; they are logged server-side only.
 */
export function normalizeException(exception: unknown): NormalizedError {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const message = extractHttpMessage(exception);

    // The Nest validation pipe reports 400 with a descriptive message list.
    const code =
      status === HttpStatus.BAD_REQUEST && /must |should not|expected|invalid/iu.test(message)
        ? 'VALIDATION_ERROR'
        : (STATUS_TO_CODE[status] ?? 'INTERNAL_ERROR');

    return { status, message, code };
  }

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = PRISMA_ERROR_MAP[exception.code];
    if (mapped) return mapped;

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'A database error occurred. Please try again later.',
      code: 'DATABASE_ERROR',
    };
  }

  if (exception instanceof Prisma.PrismaClientInitializationError) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'The database service is currently unavailable. Please try again shortly.',
      code: 'DATABASE_UNAVAILABLE',
    };
  }

  if (exception instanceof Prisma.PrismaClientValidationError) {
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'A database error occurred. Please try again later.',
      code: 'DATABASE_ERROR',
    };
  }

  if (looksLikeRedisError(exception)) {
    const isQueue =
      isRecord(exception) &&
      typeof exception.message === 'string' &&
      /BullMQ|queue/iu.test(exception.message);
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: isQueue
        ? 'The publishing queue is temporarily unavailable. Please try again shortly.'
        : 'Caching service is temporarily unavailable. Please try again shortly.',
      code: isQueue ? 'QUEUE_UNAVAILABLE' : 'REDIS_UNAVAILABLE',
    };
  }

  if (looksLikeUpstreamError(exception)) {
    return {
      status: HttpStatus.BAD_GATEWAY,
      message: 'An upstream provider could not be reached. Please try again shortly.',
      code: 'UPSTREAM_UNAVAILABLE',
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: 'An unexpected error occurred. Please try again later.',
    code: 'INTERNAL_ERROR',
  };
}

/**
 * Global catch-all exception filter.
 *
 * Guarantees every failed request returns the shared `ApiErrorResponse` envelope:
 * `{ success: false, message, error }` while preserving the original HTTP status.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      // Non-HTTP contexts (queues, cron) must not attempt to write an HTTP response.
      this.logger.error(
        `Unhandled non-HTTP exception: ${exception instanceof Error ? exception.message : String(exception)}`,
        exception instanceof Error ? exception.stack : undefined,
      );
      return;
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const normalized = normalizeException(exception);
    const requestId = request.headers['x-request-id'];
    const logContext = `[${request.method} ${request.originalUrl}]${
      typeof requestId === 'string' ? ` [requestId=${requestId}]` : ''
    }`;

    if (normalized.status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${logContext} ${normalized.code}: ${
          exception instanceof Error ? exception.message : String(exception)
        }`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(`${logContext} ${normalized.code}: ${normalized.message}`);
    }

    // A response may already have been partially written when streaming media.
    if (response.headersSent) return;

    const body: ApiErrorResponse = {
      success: false,
      message: normalized.message,
      error: normalized.code,
    };

    response.status(normalized.status).json(body);
  }
}
