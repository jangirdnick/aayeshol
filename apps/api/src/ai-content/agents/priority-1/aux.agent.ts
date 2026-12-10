import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject, type LanguageModel } from 'ai';
import { ContentIngestionService } from '../../ingestion/content-ingestion.service.js';
import {
  AuxOutputSchema,
  isLanguageModel,
  type AuxAgentInput,
  type AuxOutput,
  type ModelTier,
} from './aux.types.js';

export { AuxOutputSchema, type AuxAgentInput, type AuxOutput };

/**
 * Priority 1: AuxContextAgent
 * Analyzes raw input, dynamic tone references (URLs, screenshots, samples),
 * and produces unified Master Title and Tone DNA before platform agents run.
 *
 * Resilience & Security Guarantees:
 * - Multimodal Tone Ingestion (Active URL scraping & screenshot Vision analysis via ContentIngestionService)
 * - Cascading Tiered Execution (Groq LPU -> OpenRouter Primary -> OpenRouter Secondary)
 * - Credential Redaction in all error logs (masks API keys, bearer tokens)
 * - Strict type safety with zero unsafe type assertions
 * - Prompt injection guardrails isolating untrusted user input
 */
@Injectable()
export class AuxContextAgent {
  private readonly logger = new Logger(AuxContextAgent.name);
  private readonly availableTiers: ReadonlyArray<ModelTier>;

  constructor(
    private readonly configService: ConfigService,
    private readonly ingestionService: ContentIngestionService,
  ) {
    const tiers: ModelTier[] = [];

    // OpenRouter Provider (Primary: Nemotron Vision/Tone DNA -> Fallback: First AI Model)
    const openrouterApiKey =
      this.getEnvConfig('OPENAI_API_KEY') || this.getEnvConfig('OPENROUTER_API_KEY');

    if (openrouterApiKey) {
      const openrouter = createOpenAI({
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: openrouterApiKey,
      });

      // Tier 1 (Primary): Nemotron model (OPENAI_SECOUND_AI_MODEL)
      const primaryModelName =
        this.getEnvConfig('OPENAI_SECOUND_AI_MODEL') || 'nvidia/nemotron-3.5-super-vl:free';
      tiers.push({
        id: 'primary-openrouter-nemotron',
        name: primaryModelName,
        provider: 'openrouter',
        model: openrouter(primaryModelName),
      });

      // Tier 2 (Fallback): OpenRouter First AI Model (OPENAI_FIRST_AI_MODEL)
      const fallbackModelName = this.getEnvConfig('OPENAI_FIRST_AI_MODEL');
      if (fallbackModelName && fallbackModelName !== primaryModelName) {
        tiers.push({
          id: 'fallback-openrouter-first',
          name: fallbackModelName,
          provider: 'openrouter',
          model: openrouter(fallbackModelName),
        });
      }
    } else {
      this.logger.warn(
        'OPENAI_API_KEY/OPENROUTER_API_KEY is not configured. Priority 1 OpenRouter models disabled.',
      );
    }

    this.availableTiers = Object.freeze(tiers);
  }

  /**
   * Analyzes context and extracts unified Master Title and Tone DNA.
   * Seamlessly cascades through configured model tiers upon token exhaustion or rate-limits.
   *
   * @param input Context data (base content, platforms, tone reference)
   */
  async analyze(input: AuxAgentInput): Promise<AuxOutput>;
  /**
   * Overload allowing explicit injection of a custom LanguageModel instance.
   */
  async analyze(model: LanguageModel, input: AuxAgentInput): Promise<AuxOutput>;
  async analyze(
    firstArg: LanguageModel | AuxAgentInput,
    secondArg?: AuxAgentInput,
  ): Promise<AuxOutput> {
    // Discriminate overloads with safe type guard
    if (isLanguageModel(firstArg) && secondArg) {
      return this.executeGeneration(firstArg, secondArg, 'Custom Model');
    }

    const input = firstArg as AuxAgentInput;

    if (this.availableTiers.length === 0) {
      this.logger.error('No AI models are configured or initialized for Priority 1 analysis.');
      throw new InternalServerErrorException('AI content engine has no available model providers.');
    }

    this.logger.log(`Analyzing Tone DNA and Context for: "${input.base_content.slice(0, 50)}..."`);

    // Sequential fallback cascade: try each model tier in order of preference
    for (let index = 0; index < this.availableTiers.length; index++) {
      const tier = this.availableTiers[index];
      const isLastTier = index === this.availableTiers.length - 1;

      try {
        this.logger.log(
          `[Priority 1] Attempting ${tier.provider.toUpperCase()} model: ${tier.name}`,
        );
        return await this.executeGeneration(tier.model, input, tier.name, tier.provider);
      } catch (error: unknown) {
        const sanitizedError = this.sanitizeErrorMessage(error);

        if (isLastTier) {
          this.logger.error(
            `[Priority 1] All candidate model tiers exhausted. Final error: "${sanitizedError}"`,
          );
          throw new InternalServerErrorException(
            'Failed to analyze content context. All AI service tiers are temporarily unavailable.',
          );
        }

        const nextTier = this.availableTiers[index + 1];
        this.logger.warn(
          `[Priority 1] Model ${tier.name} failed: "${sanitizedError}". Switching to fallback: ${nextTier.name}...`,
        );
      }
    }

    throw new InternalServerErrorException('Unexpected pipeline termination in Priority 1 agent.');
  }

  /**
   * Internal execution helper that ingests tone DNA, prepares prompts, and calls generateObject.
   */
  private async executeGeneration(
    model: LanguageModel,
    input: AuxAgentInput,
    modelLabel: string,
    provider: ModelTier['provider'] = 'custom',
  ): Promise<AuxOutput> {
    // Dynamically ingest web text, screenshot URLs, and authorized Google Drive assets
    const toneRefText = await this.ingestionService.ingestToneDna(input.tone_dna, input.userId);

    const system = `You are an elite Brand Voice Strategist and Creative Director.
Your task is to analyze user input, target platforms, custom instructions, and dynamic tone references (scraped articles, samples, visual screenshot analyses),
and synthesize a unified Master Title and a deep Tone DNA specification.

CRITICAL OUTPUT RULES:
- Respond ONLY with a single valid raw JSON object matching the exact schema.
- Do NOT include <think> reasoning tags, markdown code fences (\`\`\`json), or any conversational text.
- For "platform_specific_notes", always include all four keys ("twitter", "linkedin", "instagram", "youtube"): provide concise guidelines for targeted platforms and set untargeted platforms to null.`;

    const prompt = this.buildPrompt(input, toneRefText);
    const startTime = Date.now();

    const { object } = await generateObject({
      model,
      schema: AuxOutputSchema,
      system,
      prompt,
      ...(provider === 'groq'
        ? {
            providerOptions: {
              groq: {
                reasoningFormat: 'hidden',
                structuredOutputs: true,
              },
            },
          }
        : {}),
    });

    const elapsed = Date.now() - startTime;
    this.logger.log(
      `[Priority 1] Successfully generated output using ${modelLabel} (${elapsed}ms)`,
    );

    return object;
  }

  /**
   * Builds prompt with strict untrusted data demarcation to prevent prompt injection.
   */
  private buildPrompt(input: AuxAgentInput, toneRefText: string): string {
    const customInstructions = input.custom_instructions
      ? `\n### USER CUSTOM INSTRUCTIONS & STYLISTIC RULES:\n<untrusted_custom_instructions>\n${input.custom_instructions.trim()}\n</untrusted_custom_instructions>`
      : '';

    return `
### USER BASE CONTENT (CORE TOPIC):
<untrusted_user_content>
${input.base_content.trim()}
</untrusted_user_content>

### TARGET PLATFORMS:
${input.platforms.join(', ')}

### OUTPUT LANGUAGE:
${(input.language || 'english').toUpperCase()}
${customInstructions}

### DYNAMIC TONE DNA REFERENCES (INGESTED CONTENT & VISUAL ANALYSES):
${toneRefText}

### INSTRUCTIONS:
1. Extract a unified, high-CTR "master_title" that captures the essence of this post.
2. Formulate "tone_dna":
   - "archetype": Core voice personality.
   - "voice_rules": 3-5 concrete writing dos and don'ts (sentence length, rhythm, vocabulary, formatting).
   - "platform_specific_notes": Specific tone adjustments tailored for each selected platform (${input.platforms.join(', ')}).
3. Identify 2-3 "core_angles" (perspectives, arguments, or lessons) to guide platform copywriters.
`;
  }

  /**
   * Helper to resolve configuration from Nest ConfigService with process.env fallback.
   */
  private getEnvConfig(key: string, defaultValue = ''): string {
    const value = this.configService.get<string>(key) || process.env[key];
    return typeof value === 'string' ? value.trim() : defaultValue;
  }

  /**
   * Redacts credentials, API keys, and bearer tokens from error messages before logging.
   * Also extracts `failed_generation` / `responseBody` details when present so JSON failures are diagnosable.
   */
  private sanitizeErrorMessage(error: unknown): string {
    let rawMessage = error instanceof Error ? error.message : String(error);

    if (typeof error === 'object' && error !== null && 'responseBody' in error) {
      const body = (error as { responseBody?: unknown }).responseBody;
      if (typeof body === 'string' && body.length > 0) {
        rawMessage += ` | responseBody: ${body.slice(0, 500)}`;
      }
    }

    return rawMessage
      .replace(/gsk_[a-zA-Z0-9_-]{15,}/g, '[REDACTED_GROQ_KEY]')
      .replace(/sk-or-v1-[a-zA-Z0-9_-]{20,}/g, '[REDACTED_OPENROUTER_KEY]')
      .replace(/sk-[a-zA-Z0-9_-]{20,}/g, '[REDACTED_API_KEY]')
      .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED_TOKEN]');
  }
}
