import { ApiClientError } from '@/lib/http/axios-client';

export interface StudioApiError {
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

const HTTP_STATUS_TITLES: Record<number, string> = {
  400: 'Bad Request (Validation / Media)',
  401: 'Authentication Required / Token Expired',
  403: 'Permission Denied',
  404: 'Resource Not Found',
  408: 'Request Timed Out',
  413: 'Media File Too Large',
  422: 'Unprocessable Payload',
  426: 'API Version Deprecated / Upgrade Required',
  429: 'Rate Limit Exceeded',
  500: 'Internal Server Error',
  502: 'Upstream Provider Error',
  503: 'Service Temporarily Unavailable',
};

function createErrorId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getHintForError(
  statusCode: number,
  errorCode: string,
  subcode: string | number | undefined,
  rawText: string,
): string | undefined {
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

  if (errorCode === 'P1001' || statusCode === 503) {
    return 'Database or upstream service is unreachable. Check your connection and try again.';
  }

  return undefined;
}

/**
 * Normalizes backend/Axios/platform errors into structured StudioApiError entries
 * keyed by HTTP status code and provider error code.
 */
export function parseStudioApiError(err: unknown, defaultSource = 'api'): StudioApiError {
  const timestamp = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  let statusCode = 500;
  let errorCode = 'API_ERROR';
  let subcode: string | number | undefined;
  let rawMessage = 'An unexpected server error occurred.';

  if (err instanceof ApiClientError) {
    statusCode = err.status || 500;
    errorCode = err.errorCode || `HTTP_${statusCode}`;
    rawMessage = err.message || rawMessage;
  } else if (err instanceof Error) {
    rawMessage = err.message || rawMessage;
  } else if (typeof err === 'string') {
    rawMessage = err;
  }

  // Extract embedded HTTP status e.g. "(400)" or "(426)"
  const embeddedStatusMatch = rawMessage.match(/\((\d{3})\)/);
  if (embeddedStatusMatch) {
    statusCode = Number(embeddedStatusMatch[1]);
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
          error_user_title?: string;
          error_user_msg?: string;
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

  const baseTitle = HTTP_STATUS_TITLES[statusCode] || `HTTP ${statusCode} Error`;
  const title =
    errorCode && errorCode !== `HTTP_${statusCode}` ? `${baseTitle} • ${errorCode}` : baseTitle;

  const hint = getHintForError(statusCode, errorCode, subcode, rawMessage);

  return {
    id: createErrorId(),
    source: defaultSource,
    statusCode,
    errorCode,
    subcode,
    title,
    message: cleanMessage,
    hint,
    rawDetail: rawMessage !== cleanMessage ? rawMessage : undefined,
    timestamp,
  };
}
