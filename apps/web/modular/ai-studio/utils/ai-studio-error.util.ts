/**
 * AI Studio error utilities.
 *
 * The parsing implementation is shared across every dashboard module in
 * `@/lib/errors/api-error.util`. This module preserves the AI Studio-specific
 * export names so existing imports keep working without duplicating logic.
 */
export {
  parseApiError as parseStudioApiError,
  getErrorMessage,
  getErrorDescription,
  type FormattedApiError as StudioApiError,
} from '@/lib/errors/api-error.util';
