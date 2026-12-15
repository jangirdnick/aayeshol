import type { z } from 'zod';

type SafeParseLike<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: {
        issues: Array<{
          path: Array<string | number | symbol>;
          message: string;
        }>;
      };
    };

/**
 * Extracts and maps Zod validation issues into a key-value record for form field error display.
 * Compatible with Zod v4 parsing results.
 *
 * @param result - The Zod `safeParse` result
 * @returns A record mapping field names to user-friendly error messages
 */
export function extractZodErrors<T>(
  result: SafeParseLike<T> | ReturnType<z.ZodType<T>['safeParse']>,
): Record<string, string> {
  if (result.success) {
    return {};
  }

  const errors: Record<string, string> = {};

  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : 'root';
    // Preserve the first error encountered per field
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }

  return errors;
}

/**
 * Formats API/auth errors for safe, user-friendly UI display.
 * Strips raw stack traces or file paths and surfaces the HTTP status/error code when available.
 */
export function formatAuthErrorMessage(error: unknown): string {
  if (!error) {
    return 'An unexpected error occurred. Please try again.';
  }

  const rawMessage = error instanceof Error ? error.message : String(error);
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : undefined;

  // Defensive guard: never expose raw Prisma invocations or filesystem paths in the UI
  if (rawMessage.includes('Invalid `this.prisma') || rawMessage.includes('/Users/')) {
    const codeMatch = rawMessage.match(/\((P\d{4})\)/);
    const code = codeMatch?.[1] ?? 'DB_ERROR';
    return `Unable to reach the database server. Please try again in a moment. (Code: ${code})`;
  }

  if (status && !rawMessage.includes('(Code:') && !rawMessage.includes(`(${status})`)) {
    return `${rawMessage} (Status: ${status})`;
  }

  return rawMessage;
}
