import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject, type FlexibleSchema, type LanguageModel } from 'ai';
import type { z } from 'zod';
import { sanitizeErrorMessage } from '../../../utils/error-sanitize.util.js';

export interface AgentModelTier {
  provider: 'google' | 'groq' | 'openrouter' | 'custom';
  name: string;
  model: LanguageModel;
}

/**
 * Default Priority-2 model cascade shared by LinkedIn / Instagram / YouTube:
 * Google Gemini (primary) -> Groq -> OpenRouter.
 * (X agent keeps its own tiers — the platform is not in use right now.)
 */
export function createPlatformModelTiers(configService: ConfigService): AgentModelTier[] {
  const candidates: AgentModelTier[] = [];

  const googleApiKey =
    configService.get<string>('GOOGLE_GENERATIVE_AI_API_KEY') ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const googleModelName =
    configService.get<string>('GOOGLE_AI_MODEL') ||
    process.env.GOOGLE_AI_MODEL ||
    'gemini-3.5-flash-lite';

  if (googleApiKey) {
    const google = createGoogleGenerativeAI({ apiKey: googleApiKey });
    candidates.push({ provider: 'google', name: googleModelName, model: google(googleModelName) });
  }

  const groqApiKey = configService.get<string>('GROQ_API_KEY') || process.env.GROQ_API_KEY;
  const groqModelName =
    configService.get<string>('GROQ_MODEL') || process.env.GROQ_MODEL || 'qwen/qwen3.8-27b';

  if (groqApiKey) {
    const groq = createGroq({ apiKey: groqApiKey });
    candidates.push({ provider: 'groq', name: groqModelName, model: groq(groqModelName) });
  }

  const openrouterApiKey =
    configService.get<string>('OPENAI_API_KEY') ||
    configService.get<string>('OPENROUTER_API_KEY') ||
    process.env.OPENAI_API_KEY;
  const openrouterModelName =
    configService.get<string>('OPENAI_SECOUND_AI_MODEL') ||
    process.env.OPENAI_SECOUND_AI_MODEL ||
    'nvidia/nemotron-3.5-super-vl:free';

  if (openrouterApiKey) {
    const openrouter = createOpenAI({
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: openrouterApiKey,
    });
    candidates.push({
      provider: 'openrouter',
      name: openrouterModelName,
      model: openrouter(openrouterModelName),
    });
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
  /** Total generateObject attempts made (including quality retries). */
  attempts: number;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_QUALITY_ATTEMPTS_PER_TIER = 2;

/**
 * Runs a structured generation across model tiers with:
 * - explicit temperature / maxOutputTokens / timeout (+ client abort),
 * - one quality-repair retry per tier when `validate` flags the output,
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
      attempts++;
      try {
        const attemptSignal = signal
          ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
          : AbortSignal.timeout(timeoutMs);

        const generated = await generateObject({
          model: tier.model,
          schema: schema as FlexibleSchema<z.infer<T>>,
          system,
          prompt: currentPrompt,
          temperature,
          maxOutputTokens,
          abortSignal: attemptSignal,
          ...(tier.provider === 'groq'
            ? {
                providerOptions: {
                  groq: { reasoningFormat: 'hidden', structuredOutputs: true },
                },
              }
            : {}),
        });
        const object = generated.object as z.infer<T>;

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
      } catch (error: unknown) {
        const errMsg = sanitizeErrorMessage(error);
        if (isLastTier) {
          throw error;
        }
        const nextTier = tiers[tierIdx + 1];
        logger.warn(
          `[${agentLabel}] Model ${tier.name} failed: "${errMsg}". Switching to ${nextTier.name}...`,
        );
        // Reset prompt for the next tier (drop previous correction suffix).
        currentPrompt = options.prompt;
        break;
      }
    }
  }

  // Unreachable in practice (loop either returns or throws), kept for type safety.
  throw new Error(`${agentLabel} generation failed across all model tiers.`);
}
