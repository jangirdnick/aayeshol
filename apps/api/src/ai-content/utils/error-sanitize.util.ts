/**
 * Redacts credentials, API keys, and bearer tokens from provider error
 * messages before they reach logs. Also surfaces `responseBody` /
 * `failed_generation` details (truncated) so JSON-generation failures are
 * diagnosable from terminal logs alone.
 */
export function sanitizeErrorMessage(error: unknown): string {
  let rawMessage = error instanceof Error ? error.message : String(error);

  if (typeof error === 'object' && error !== null && 'responseBody' in error) {
    const body = (error as { responseBody?: unknown }).responseBody;
    if (typeof body === 'string' && body.length > 0) {
      rawMessage += ` | responseBody: ${body.slice(0, 500)}`;
    }
  }

  return rawMessage
    .replaceAll(/gsk_[a-zA-Z0-9_-]{15,}/g, '[REDACTED_GROQ_KEY]')
    .replaceAll(/sk-or-v1-[a-zA-Z0-9_-]{20,}/g, '[REDACTED_OPENROUTER_KEY]')
    .replaceAll(/sk-[a-zA-Z0-9_-]{20,}/g, '[REDACTED_API_KEY]')
    .replaceAll(/AIza[a-zA-Z0-9_-]{20,}/g, '[REDACTED_GOOGLE_KEY]')
    .replaceAll(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]');
}

/** Host-only rendering of a URL for logs (never log full URLs/query strings). */
export function maskUrlForLog(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '[invalid-url]';
  }
}
