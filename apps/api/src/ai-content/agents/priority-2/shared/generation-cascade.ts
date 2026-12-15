import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { generateObject, type FlexibleSchema, type LanguageModel } from 'ai';
import type { z } from 'zod';
import { sanitizeErrorMessage } from '../../../utils/error-sanitize.util.js';
import { detectRefusalOutput } from '../../../utils/refusal.util.js';
import {
  createGoogleModel,
  createOpenRouterModel,
  markPoolRateLimited,
  sharedGooglePool,
  sharedOpenRouterPool,
  isRateLimitError,
  isTransientModelError,
} from '../../../utils/model-providers.util.js';
import {
  generateObjectViaText,
  isNoObjectGeneratedError,
} from '../../../utils/structured-fallback.util.js';

export interface AgentModelTier {
  provider: 'google' | 'openrouter' | 'custom';
  name: string;
  /** Static model instance (custom/test tiers). Ignored when createModel is set. */
  model?: LanguageModel;
  /** Factory creating a fresh client from the provider key pool's current key. */
  createModel?: () => LanguageModel | null;
  /** Marks the current API key rate-limited. Returns true when another key is usable. */
  onRateLimit?: (error: unknown) => boolean;
  /** Human-readable current key label for logs, e.g. "key 2/3". */
  keyLabel?: () => string;
}

/**
 * Default Priority-2 model cascade shared by LinkedIn / Instagram / YouTube:
 * Google Gemini (primary) → OpenRouter text model (OPENAI_SECOUND_AI_MODEL)
 * → OpenRouter first model (OPENAI_FIRST_AI_MODEL, vision-capable last resort).
 * Groq is intentionally not used. Rate limits rotate API keys within the
 * tier's pool before falling through to the next model.
 */
export function createPlatformModelTiers(configService: ConfigService): AgentModelTier[] {
  const candidates: AgentModelTier[] = [];

  const googlePool = sharedGooglePool(configService);
  const googleModelName =
    configService.get<string>('GOOGLE_AI_MODEL') ||
    process.env.GOOGLE_AI_MODEL ||
    'gemini-3.5-flash-lite';
  if (googlePool.size() > 0) {
    candidates.push({
      provider: 'google',
      name: googleModelName,
      createModel: () => createGoogleModel(googlePool, googleModelName),
      onRateLimit: (err) => markPoolRateLimited(googlePool, err),
      keyLabel: () => `key ${googlePool.currentIndex + 1}/${googlePool.size()}`,
    });
  }

  const openRouterPool = sharedOpenRouterPool(configService);
  const secondModelName =
    configService.get<string>('OPENAI_SECOUND_AI_MODEL') ||
    process.env.OPENAI_SECOUND_AI_MODEL ||
    'nvidia/nemotron-3.5-super-vl:free';
  const firstModelName =
    configService.get<string>('OPENAI_FIRST_AI_MODEL') || process.env.OPENAI_FIRST_AI_MODEL || '';

  if (openRouterPool.size() > 0) {
    candidates.push({
      provider: 'openrouter',
      name: secondModelName,
      createModel: () => createOpenRouterModel(openRouterPool, secondModelName),
      onRateLimit: (err) => markPoolRateLimited(openRouterPool, err),
      keyLabel: () => `key ${openRouterPool.currentIndex + 1}/${openRouterPool.size()}`,
    });
    if (firstModelName && firstModelName !== secondModelName) {
      candidates.push({
        provider: 'openrouter',
        name: firstModelName,
        createModel: () => createOpenRouterModel(openRouterPool, firstModelName),
        onRateLimit: (err) => markPoolRateLimited(openRouterPool, err),
        keyLabel: () => `key ${openRouterPool.currentIndex + 1}/${openRouterPool.size()}`,
      });
    }
  }

  return candidates;
}

export interface ModelCascadeOptions<T extends z.ZodTypeAny> {
  agentLabel: string;
  logger: Logger;
  tiers: ReadonlyArray<AgentModelTier>;
  schema: T;
  system: string;
  prompt: string;
  temperature: number;
  maxOutputTokens: number;
  /** Per-attempt hard timeout so a hung free-tier model cannot stall the pipeline. */
  timeoutMs?: number;
  /** Client-abort signal from the HTTP request (merged with the timeout). */
  signal?: AbortSignal;
  /**
   * Quality gate: return a violation message when the output is structurally
   * valid but not publish-ready (e.g. length out of target range). The
   * cascade retries once on the same tier with a corrective instruction
   * before falling through to the next tier.
   */
  validate?: (output: z.infer<T>) => string | null;
}

export interface ModelCascadeResult<T extends z.ZodTypeAny> {
  object: z.infer<T>;
  modelNameUsed: string;
  /** Total generateObject attempts made (including quality + key retries). */
  attempts: number;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_QUALITY_ATTEMPTS_PER_TIER = 2;

/**
 * Runs a structured generation across model tiers with:
 * - API-key rotation on rate limits (same tier, next key in pool),
 * - one quality-repair retry per tier when `validate` flags the output,
 * - refusal detection (immediate tier escalation, never saved as a post),
 * - sanitized error logging and tier fallthrough.
 */
export async function runModelCascade<T extends z.ZodTypeAny>(
  options: ModelCascadeOptions<T>,
): Promise<ModelCascadeResult<T>> {
  const {
    agentLabel,
    logger,
    tiers,
    schema,
    system,
    temperature,
    maxOutputTokens,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
    validate,
  } = options;

  if (tiers.length === 0) {
    throw new Error(`No models configured for ${agentLabel}.`);
  }

  let attempts = 0;
  let currentPrompt = options.prompt;

  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const tier = tiers[tierIdx];
    const isLastTier = tierIdx === tiers.length - 1;

    for (let attempt = 1; attempt <= MAX_QUALITY_ATTEMPTS_PER_TIER; attempt++) {
      // --- Generate with API-key rotation on rate limits ---
      let object: z.infer<T> | undefined;
      let lastError: unknown;

      for (;;) {
        const model = tier.createModel ? tier.createModel() : tier.model;
        if (!model) {
          lastError = new Error(`No available API key for ${tier.name} (all keys rate-limited).`);
          break;
        }
        attempts++;
        logger.log(
          `[${agentLabel}] Attempting ${tier.name}${tier.keyLabel ? ` [${tier.keyLabel()}]` : ''}...`,
        );
        try {
          const attemptSignal = signal
            ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
            : AbortSignal.timeout(timeoutMs);
          const effectiveMaxTokens =
            tier.provider === 'openrouter' ? Math.max(maxOutputTokens, 4096) : maxOutputTokens;
          try {
            const generated = await generateObject({
              model,
              schema: schema as FlexibleSchema<z.infer<T>>,
              system,
              prompt: currentPrompt,
              temperature,
              maxOutputTokens: effectiveMaxTokens,
              abortSignal: attemptSignal,
              maxRetries: 0,
            });
            object = generated.object as z.infer<T>;
          } catch (error: unknown) {
            if (!isNoObjectGeneratedError(error)) throw error;
            // Structured mode unsupported by this model (common on free
            // OpenRouter models): retry same model/key in raw-JSON text mode.
            logger.warn(
              `[${agentLabel}] ${tier.name} returned no structured object; retrying in raw-JSON text mode...`,
            );
            object = await generateObjectViaText(model, schema, system, currentPrompt, {
              temperature,
              maxOutputTokens: effectiveMaxTokens,
              signal: attemptSignal,
            });
          }
          break;
        } catch (error: unknown) {
          lastError = error;
          if (
            (isRateLimitError(error) || isTransientModelError(error)) &&
            tier.onRateLimit?.(error)
          ) {
            logger.warn(
              `[${agentLabel}] ${tier.name} ${isRateLimitError(error) ? 'rate-limited' : 'transient failure'}. Switched API key, retrying same model...`,
            );
            continue;
          }
          break;
        }
      }

      if (object === undefined) {
        // Generation failed for this tier (error, or every key rate-limited).
        const errMsg = sanitizeErrorMessage(lastError);
        if (isLastTier) {
          throw lastError instanceof Error ? lastError : new Error(errMsg);
        }
        const nextTier = tiers[tierIdx + 1];
        logger.warn(
          `[${agentLabel}] Model ${tier.name} failed: "${errMsg}". Switching to ${nextTier.name}...`,
        );
        currentPrompt = options.prompt;
        break;
      }

      // Refusal firewall: safety-tuned free models sometimes return a refusal
      // string ("ERROR 451: I CANNOT FULFILL THIS REQUEST…") as the generated
      // content. It is schema-valid, so it must be rejected here — and NOT
      // retried on the same tier (same prompt = same refusal). Escalate to
      // the next provider; on the last tier fail explicitly instead of
      // saving the refusal as a post.
      const refusalReason = detectRefusalOutput(object);
      if (refusalReason) {
        if (isLastTier) {
          logger.warn(
            `[${agentLabel}] Model ${tier.name} refused the generation (${refusalReason}) on the final tier. Failing this platform instead of saving a refusal.`,
          );
          throw new Error(
            `${agentLabel} models refused this generation (${refusalReason}). Try rephrasing the prompt or removing long scraped/transcript text from Tone DNA.`,
          );
        }
        const nextTierName = tiers[tierIdx + 1]?.name ?? 'next tier';
        logger.warn(
          `[${agentLabel}] Model ${tier.name} refused the generation (${refusalReason}). Switching to ${nextTierName} without same-tier retry...`,
        );
        currentPrompt = options.prompt;
        break;
      }

      const violation = validate?.(object);
      if (!violation) {
        return { object, modelNameUsed: tier.name, attempts };
      }

      if (attempt < MAX_QUALITY_ATTEMPTS_PER_TIER) {
        logger.warn(
          `[${agentLabel}] Quality check failed on ${tier.name} (attempt ${attempt}): ${violation}. Retrying with correction...`,
        );
        currentPrompt = `${options.prompt}\n\nIMPORTANT CORRECTION: The previous draft was rejected because ${violation}. Rewrite the complete output fixing exactly this — keep everything else strong.`;
        continue;
      }

      if (!isLastTier) {
        logger.warn(
          `[${agentLabel}] Quality check still failing on ${tier.name}: ${violation}. Falling through to next tier...`,
        );
      } else {
        // Last tier + last attempt: accept the structurally-valid output
        // rather than failing the whole platform generation.
        logger.warn(
          `[${agentLabel}] Quality violation persists on final tier ${tier.name} (${violation}). Accepting best-effort output.`,
        );
        return { object, modelNameUsed: tier.name, attempts };
      }
    }
  }

  // Unreachable in practice (loop either returns or throws), kept for type safety.
  throw new Error(`${agentLabel} generation failed across all model tiers.`);
}
