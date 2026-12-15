import { ApiClientError } from '@/lib/http/axios-client';

/**
 * Structured, user-safe representation of an API or network failure.
 * Shared across Calendar, Integrations, Settings, Drafts, Drive and AI Studio.
 */
export interface FormattedApiError {
  id: string;
  source: string;
  statusCode: number;
  errorCode: string;
  subcode?: string | number;
  title: string;
  message: string;
  hint?: string;
  rawDetail?: string;
  timestamp: string;
}

/** @deprecated Use `FormattedApiError`. Kept for AI Studio backwards compatibility. */
export type StudioApiError = FormattedApiError;

const HTTP_STATUS_TITLES: Record<number, string> = {
  400: 'Bad Request (Validation / Media)',
  401: 'Authentication Required / Token Expired',
  403: 'Permission Denied',
  404: 'Resource Not Found',
  408: 'Request Timed Out',
  409: 'Conflict',
  413: 'Media File Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Payload',
  426: 'API Version Deprecated / Upgrade Required',
  429: 'Rate Limit Exceeded',
  500: 'Internal Server Error',
  502: 'Upstream Provider Error',
  503: 'Service Temporarily Unavailable',
  504: 'Upstream Timeout',
};

const ERROR_CODE_TITLES: Record<string, string> = {
  VALIDATION_ERROR: 'Validation Failed',
  BAD_REQUEST: 'Invalid Request',
  UNAUTHORIZED: 'Authentication Required',
  FORBIDDEN: 'Permission Denied',
  NOT_FOUND: 'Resource Not Found',
  CONFLICT: 'Conflict',
  RATE_LIMITED: 'Rate Limit Exceeded',
  DATABASE_UNAVAILABLE: 'Database Unavailable',
  DATABASE_CONFLICT: 'Duplicate Record',
  DATABASE_ERROR: 'Database Error',
  REDIS_UNAVAILABLE: 'Cache Unavailable',
  QUEUE_UNAVAILABLE: 'Queue Unavailable',
  UPSTREAM_UNAVAILABLE: 'Provider Unreachable',
  UPSTREAM_ERROR: 'Provider Error',
  SESSION_EXPIRED: 'Session Expired',
  NETWORK_ERROR: 'Network Error',
  INTERNAL_ERROR: 'Internal Server Error',
};

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.';

function createErrorId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function friendlyMessage(statusCode: number, fallback: string): string {
  if (statusCode === 401) return 'Your session has expired. Please sign in again.';
  if (statusCode === 403) return 'You do not have permission to perform this action.';
  if (statusCode === 404) return 'The requested item could not be found.';
  if (statusCode === 429) return 'Too many requests. Please wait a moment and try again.';
  if (statusCode >= 500) return 'The server is temporarily unavailable. Please try again shortly.';
  return fallback || FALLBACK_MESSAGE;
}

function getHintForError(
  statusCode: number,
  errorCode: string,
  subcode: string | number | undefined,
  rawText: string,
): string | undefined {
  if (
    ['UPSTREAM_UNAVAILABLE', 'UPSTREAM_ERROR', 'NETWORK_ERROR'].includes(errorCode) ||
    statusCode === 502 ||
    statusCode === 504
  ) {
    return 'The provider or network could not be reached. Check your connection and retry.';
  }

  if (String(errorCode) === '9004' || String(subcode) === '2207052') {
    if (/ngrok-free/i.test(rawText)) {
      return 'Meta servers received an ngrok-free browser-warning HTML page instead of image bytes. Use a direct public HTTPS image URL (CDN/Cloudinary/S3) or a domain without an interstitial warning.';
    }
    return 'Instagram Graph API could not fetch a valid image/video from the supplied URL. Ensure the URL is publicly accessible over HTTPS and returns an image/* or video/* Content-Type.';
  }

  if (statusCode === 426 || errorCode === 'NONEXISTENT_VERSION') {
    return 'LinkedIn rejected the API version header. Update LINKEDIN_API_VERSION to an active YYYYMM version.';
  }

  if (statusCode === 401) {
    return 'Your session or social OAuth token expired. Reconnect the platform in Integrations or sign in again.';
  }

  if (statusCode === 403) {
    return 'Missing required OAuth scopes or account permissions. Reconnect the account in Integrations.';
  }

  if (statusCode === 429) {
    return 'Provider rate limit reached. Wait a moment before retrying.';
  }

  if (errorCode === 'P1001' || errorCode === 'DATABASE_UNAVAILABLE' || statusCode === 503) {
    return 'Database or upstream service is unreachable. Check your connection and try again.';
  }

  return undefined;
}

/**
 * Normalizes backend/Axios/provider errors into a structured, display-ready object.
 * Existing AI Studio code can keep using `parseStudioApiError` (re-exported).
 */
export function parseApiError(err: unknown, defaultSource = 'api'): FormattedApiError {
  const timestamp = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  let statusCode = 500;
  let errorCode = 'API_ERROR';
  let subcode: string | number | undefined;
  let rawMessage = FALLBACK_MESSAGE;

  if (err instanceof ApiClientError) {
    statusCode = err.status || 500;
    errorCode = err.errorCode || `HTTP_${statusCode}`;
    rawMessage = err.message || rawMessage;
  } else if (err instanceof Error) {
    rawMessage = err.message || rawMessage;

    // Axios / fetch network failures surface as generic messages with no response.
    if (/network error|failed to fetch|fetch failed|load failed/i.test(rawMessage)) {
      statusCode = 0;
      errorCode = 'NETWORK_ERROR';
    }
  } else if (typeof err === 'string' && err.trim().length > 0) {
    rawMessage = err;
  }

  // Extract embedded HTTP status e.g. "(400)" or "(426)"
  const embeddedStatusMatch = rawMessage.match(/\((\d{3})\)/);
  if (embeddedStatusMatch) {
    statusCode = Number(embeddedStatusMatch[1]);
  } else if (/Instagram media container|Instagram requires|media processing/i.test(rawMessage)) {
    statusCode = 400;
    errorCode = 'MEDIA_PROCESSING_ERROR';
  }

  // Extract embedded JSON payload from platform APIs (Instagram, LinkedIn, X, YouTube)
  let cleanMessage = rawMessage;
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsedJson = JSON.parse(rawMessage.slice(jsonStart)) as {
        code?: string | number;
        message?: string;
        error?: {
          message?: string;
          code?: string | number;
          error_subcode?: string | number;
        };
      };

      if (parsedJson.error) {
        if (parsedJson.error.code !== undefined) errorCode = String(parsedJson.error.code);
        if (parsedJson.error.error_subcode !== undefined) {
          subcode = parsedJson.error.error_subcode;
        }
        cleanMessage = parsedJson.error.message || rawMessage.slice(0, jsonStart).trim();
      } else {
        if (parsedJson.code !== undefined) errorCode = String(parsedJson.code);
        if (parsedJson.message) cleanMessage = parsedJson.message;
      }
    } catch {
      // Keep rawMessage when trailing text is not valid JSON
    }
  }

  // Extract Prisma error codes like (P1001)
  const prismaMatch = rawMessage.match(/\b(P\d{4})\b/);
  if (prismaMatch) {
    errorCode = prismaMatch[1];
  }

  const baseTitle =
    ERROR_CODE_TITLES[errorCode] ??
    HTTP_STATUS_TITLES[statusCode] ??
    (statusCode > 0 ? `HTTP ${statusCode} Error` : 'Request Failed');
  const title =
    errorCode && errorCode !== `HTTP_${statusCode}` && !ERROR_CODE_TITLES[errorCode]
      ? `${baseTitle} • ${errorCode}`
      : baseTitle;

  if (!cleanMessage || cleanMessage === 'Network Error') {
    cleanMessage = friendlyMessage(statusCode, cleanMessage);
  }

  return {
    id: createErrorId(),
    source: defaultSource,
    statusCode,
    errorCode,
    subcode,
    title,
    message: cleanMessage,
    hint: getHintForError(statusCode, errorCode, subcode, rawMessage),
    rawDetail: rawMessage !== cleanMessage ? rawMessage : undefined,
    timestamp,
  };
}

/**
 * Convenience helper returning only the safe, user-facing message string.
 * Use this for inline error banners instead of rendering raw `Error.message`.
 */
export function getErrorMessage(err: unknown, fallback = FALLBACK_MESSAGE): string {
  const parsed = parseApiError(err);
  return parsed.message || fallback;
}

/**
 * Returns an accessible, screen-reader-friendly description including the hint.
 */
export function getErrorDescription(err: unknown, fallback = FALLBACK_MESSAGE): string {
  const parsed = parseApiError(err);
  return parsed.hint ? `${parsed.message} ${parsed.hint}` : parsed.message || fallback;
}
