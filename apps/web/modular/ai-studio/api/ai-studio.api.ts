import { http } from '@/lib/http';
import { ApiClientError } from '@/lib/http/axios-client';
import { aiGenerationSchema } from '../schemas/ai-studio.schema';
import type { AiGenerationPayload, AiGenerationResponse, ApiResponse } from '../types';

/**
 * Timeout disabled (`0`) so the frontend waits until the 3-Priority AI pipeline
 * returns a success or error response (or the user cancels via AbortSignal).
 */
const AI_GENERATION_TIMEOUT_MS = 0;

export interface GenerateAiContentRequestOptions {
  /** Optional AbortSignal for request cancellation */
  signal?: AbortSignal;
}

/**
 * Resolves the user's browser IANA timezone safely (falls back to 'Asia/Kolkata').
 */
function resolveBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

/**
 * Normalizes and sanitizes the payload before dispatching to the backend.
 * Removes empty optional strings/arrays to keep the wire payload clean.
 */
function sanitizePayload(payload: AiGenerationPayload): AiGenerationPayload {
  const cleaned: AiGenerationPayload = {
    base_content: payload.base_content.trim(),
    platforms: payload.platforms,
    language: payload.language ?? 'english',
    timezone: payload.timezone?.trim() || resolveBrowserTimezone(),
  };

  if (payload.custom_instructions?.trim()) {
    cleaned.custom_instructions = payload.custom_instructions.trim();
  }

  if (payload.media_urls && payload.media_urls.length > 0) {
    cleaned.media_urls = payload.media_urls;
  }

  if (payload.drive_file_ids && payload.drive_file_ids.length > 0) {
    cleaned.drive_file_ids = Array.from(
      new Set(payload.drive_file_ids.map((id) => id.trim()).filter((id) => id.length > 0)),
    );
  }

  if (payload.tone_dna) {
    const refUrls = payload.tone_dna.reference_urls?.filter((u) => u.trim().length > 0);
    const screenshotUrls = payload.tone_dna.screenshot_urls?.filter((u) => u.trim().length > 0);
    const driveFileIds = payload.tone_dna.drive_file_ids?.filter((id) => id.trim().length > 0);
    const sampleText = payload.tone_dna.sample_text?.trim();

    if (
      (refUrls && refUrls.length > 0) ||
      (screenshotUrls && screenshotUrls.length > 0) ||
      (driveFileIds && driveFileIds.length > 0) ||
      sampleText
    ) {
      cleaned.tone_dna = {
        ...(refUrls && refUrls.length > 0 ? { reference_urls: refUrls } : {}),
        ...(screenshotUrls && screenshotUrls.length > 0 ? { screenshot_urls: screenshotUrls } : {}),
        ...(driveFileIds && driveFileIds.length > 0 ? { drive_file_ids: driveFileIds } : {}),
        ...(sampleText ? { sample_text: sampleText } : {}),
      };
    }
  }

  return cleaned;
}

/**
 * AI Studio API Service Module.
 * Communicates with backend endpoints (/api/ai-content/*) using the shared Axios HTTP client.
 */
export const aiStudioApi = {
  /**
   * Executes the 3-Priority Multi-Agent Content Generation & 24/7 Scheduling pipeline.
   * Validates the payload client-side with Zod before sending to prevent wasted LLM calls.
   *
   * @param payload - Content idea, target platforms, optional Tone DNA, media URLs, and timezone
   * @param options - Optional AbortSignal for cancellation
   * @returns ApiResponse wrapping AiGenerationResponse (title, data[], schedule[], model)
   */
  generateContent: async (
    payload: AiGenerationPayload,
    options?: GenerateAiContentRequestOptions,
  ): Promise<ApiResponse<AiGenerationResponse>> => {
    const normalized = sanitizePayload(payload);
    const validation = aiGenerationSchema.safeParse(normalized);

    if (!validation.success) {
      const firstIssue = validation.error.issues[0]?.message ?? 'Invalid AI generation payload.';
      throw new ApiClientError(firstIssue, 400, 'VALIDATION_ERROR', validation.error.flatten());
    }

    return http.post<AiGenerationResponse>('/ai-content/generate', normalized, {
      timeout: AI_GENERATION_TIMEOUT_MS,
      signal: options?.signal,
    });
  },
};
