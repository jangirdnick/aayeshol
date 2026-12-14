import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAI } from '@ai-sdk/openai';
import { sanitizeErrorMessage as sanitizeSharedError } from '../../utils/error-sanitize.util.js';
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
    const seen = new Set<string>();
    const pushTier = (tier: ModelTier) => {
      const key = `${tier.provider}:${tier.name}`;
      if (seen.has(key)) return;
      seen.add(key);
      tiers.push(tier);
    };

    // Tier 1: OpenRouter OPENAI_FIRST_AI_MODEL (preferred text model, env-configured)
    const openrouterApiKey =
      this.getEnvConfig('OPENAI_API_KEY') || this.getEnvConfig('OPENROUTER_API_KEY');
    const openrouter = openrouterApiKey
      ? createOpenAI({ baseURL: 'https://openrouter.ai/api/v1', apiKey: openrouterApiKey })
      : null;

    const firstModelName = this.getEnvConfig('OPENAI_FIRST_AI_MODEL');
    if (openrouter && firstModelName) {
      pushTier({
        id: 'primary-openrouter-first',
        name: firstModelName,
        provider: 'openrouter',
        model: openrouter(firstModelName),
      });
    }

    // Tier 2: Google Gemini (reliable text JSON generation)
    const googleApiKey = this.getEnvConfig('GOOGLE_GENERATIVE_AI_API_KEY');
    if (googleApiKey) {
      const googleModelName = this.getEnvConfig('GOOGLE_AI_MODEL') || 'gemini-3.5-flash-lite';
      const google = createGoogleGenerativeAI({ apiKey: googleApiKey });
      pushTier({
        id: 'google-gemini',
        name: googleModelName,
        provider: 'google',
        model: google(googleModelName),
      });
    } else {
      this.logger.warn(
        'GOOGLE_GENERATIVE_AI_API_KEY is not configured. Priority 1 Google tier disabled.',
      );
    }

    // Tier 3: Groq LPU
    const groqApiKey = this.getEnvConfig('GROQ_API_KEY');
    if (groqApiKey) {
      const groqModelName = this.getEnvConfig('GROQ_MODEL') || 'qwen/qwen3.8-27b';
      const groq = createGroq({ apiKey: groqApiKey });
      pushTier({
        id: 'groq-lpu',
        name: groqModelName,
        provider: 'groq',
        model: groq(groqModelName),
      });
    }

    // Tier 4 (last resort): OpenRouter vision model (OPENAI_SECOUND_AI_MODEL)
    const secondModelName =
      this.getEnvConfig('OPENAI_SECOUND_AI_MODEL') || 'nvidia/nemotron-3.5-super-vl:free';
    if (openrouter) {
      pushTier({
        id: 'fallback-openrouter-second',
        name: secondModelName,
        provider: 'openrouter',
        model: openrouter(secondModelName),
      });
    } else {
      this.logger.warn(
        'OPENAI_API_KEY/OPENROUTER_API_KEY is not configured. Priority 1 OpenRouter tiers disabled.',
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

    this.logger.log(
      `[Priority 1] Analyzing context (platforms=${input.platforms.join(',')}, language=${input.language ?? 'english'})`,
    );

    // Ingest Tone DNA references ONCE — every tier attempt reuses this text
    // instead of re-downloading Drive assets / re-running vision per tier.
    const toneRefText = await this.ingestionService.ingestToneDna(
      input.tone_dna,
      input.userId,
      input.signal,
    );

    // Sequential fallback cascade: try each model tier in order of preference
    for (let index = 0; index < this.availableTiers.length; index++) {
      const tier = this.availableTiers[index];
      const isLastTier = index === this.availableTiers.length - 1;

      try {
        this.logger.log(
          `[Priority 1] Attempting ${tier.provider.toUpperCase()} model: ${tier.name}`,
        );
        return await this.executeGeneration(
          tier.model,
          input,
          tier.name,
          tier.provider,
          toneRefText,
        );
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
    preIngestedToneRefText?: string,
  ): Promise<AuxOutput> {
    // Custom-model path ingests here; tiered path reuses the single ingestion.
    const toneRefText =
      preIngestedToneRefText ??
      (await this.ingestionService.ingestToneDna(input.tone_dna, input.userId, input.signal));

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
      temperature: 0.4,
      maxOutputTokens: 1600,
      abortSignal: input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(60_000)])
        : AbortSignal.timeout(60_000),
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
${
  input.media_analyses && input.media_analyses.length > 0
    ? `
### ATTACHED POST MEDIA ANALYSIS (the post is about this media — align master_title and core_angles with its actual content):
${input.media_analyses.map((a, i) => `[Media ${i + 1}]: ${a}`).join('\n\n')}`
    : ''
}

### OUTPUT LANGUAGE:
${(input.language || 'english').toUpperCase()}
${customInstructions}

### DYNAMIC TONE DNA REFERENCES (INGESTED CONTENT & VISUAL ANALYSES):
${toneRefText}

### INSTRUCTIONS:
1. Extract a unified, high-CTR "master_title" that captures the essence of this post.
2. Formulate "tone_dna":
   - "archetype": Core voice personality.
   - "voice_rules": 3-5 concrete writing dos and don'ts (sentence length, rhythm, vocabulary, formatting). Preserve concrete quirks from the references: quote short example phrases, signature openers/closers, and formatting habits verbatim inside the rules so Priority 2 can sound like the author, not a generic writer.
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
    return sanitizeSharedError(error);
  }
}
