import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateText, type LanguageModel } from 'ai';
import type { DriveMediaCategory } from '@aayeshol/types';
import {
  createGoogleModel,
  createOpenRouterModel,
  isRateLimitError,
  isTransientModelError,
  markPoolRateLimited,
  sharedGooglePool,
  sharedOpenRouterPool,
  type KeyPool,
} from '../utils/model-providers.util.js';

export interface DriveMediaBufferPayload {
  fileId: string;
  name: string;
  mimeType: string;
  category: DriveMediaCategory;
  buffer: Buffer;
}

/**
 * MediaVisionService
 *
 * Modular multimodal AI service that analyzes screenshots, images, and retrieved Drive media.
 * Avoids logging raw URLs, credentials, or OAuth tokens.
 */
@Injectable()
export class MediaVisionService {
  private readonly logger = new Logger(MediaVisionService.name);

  private readonly openRouterPool: KeyPool;
  private readonly googlePool: KeyPool;
  private readonly firstVisionModelName: string;
  private readonly secondVisionModelName: string;
  private readonly googleModelName: string;

  constructor(private readonly configService: ConfigService) {
    // Shared key pools: rate limits rotate keys (OPENAI_API_KEY_1/2/3,
    // GOOGLE_GENERATIVE_AI_API_KEY_1/2/3, legacy single keys as fallback).
    this.openRouterPool = sharedOpenRouterPool(configService);
    this.googlePool = sharedGooglePool(configService);
    this.firstVisionModelName =
      configService.get<string>('OPENAI_FIRST_AI_MODEL') ||
      process.env.OPENAI_FIRST_AI_MODEL ||
      'nvidia/nemotron-3.5-super-vl:free';
    this.secondVisionModelName =
      configService.get<string>('OPENAI_SECOUND_AI_MODEL') ||
      process.env.OPENAI_SECOUND_AI_MODEL ||
      'nvidia/nemotron-3.5-super-vl:free';
    this.googleModelName =
      configService.get<string>('GOOGLE_AI_MODEL') ||
      process.env.GOOGLE_AI_MODEL ||
      'gemini-3.5-flash-lite';

    this.logger.log(
      `Vision key pools ready: openrouter keys=${this.openRouterPool.size()} models=[${this.firstVisionModelName}, ${this.secondVisionModelName}] google keys=${this.googlePool.size()} model=${this.googleModelName}`,
    );
    if (this.openRouterPool.size() === 0 && this.googlePool.size() === 0) {
      this.logger.warn(
        'No vision API keys configured; media analysis will degrade to placeholders.',
      );
    }
  }

  private visionCandidates(
    preferred?: 'google' | 'openrouter',
  ): Array<{ provider: 'google' | 'openrouter'; name: string }> {
    const orFirst = { provider: 'openrouter' as const, name: this.firstVisionModelName };
    const orSecond = { provider: 'openrouter' as const, name: this.secondVisionModelName };
    const orList = orFirst.name === orSecond.name ? [orFirst] : [orFirst, orSecond];
    const google = { provider: 'google' as const, name: this.googleModelName };
    return preferred === 'google' ? [google, ...orList] : [...orList, google];
  }

  private createVisionModel(candidate: {
    provider: 'google' | 'openrouter';
    name: string;
  }): LanguageModel | null {
    return candidate.provider === 'google'
      ? createGoogleModel(this.googlePool, candidate.name)
      : createOpenRouterModel(this.openRouterPool, candidate.name);
  }

  /**
   * Analyzes a temporarily retrieved Google Drive media buffer (image, PDF, or video).
   * Supports both Tone DNA extraction ('tone') and post-copy context ('media').
   */
  async analyzeDriveMediaBuffer(
    asset: DriveMediaBufferPayload,
    mode: 'tone' | 'media',
    signal?: AbortSignal,
  ): Promise<string> {
    const promptText = mode === 'tone' ? this.buildTonePrompt() : this.buildMediaPrompt();
    const categoryLabel = asset.category.toUpperCase();

    try {
      this.logger.log(
        `Analyzing retrieved Drive ${mode} asset (${asset.category}, ${asset.mimeType})`,
      );

      if (asset.category === 'image') {
        return await this.executeVisionBinaryAnalysis(
          { type: 'image', image: new Uint8Array(asset.buffer), mediaType: asset.mimeType },
          promptText,
        );
      }

      if (asset.category === 'document') {
        return await this.executeVisionBinaryAnalysis(
          { type: 'file', data: new Uint8Array(asset.buffer), mediaType: asset.mimeType },
          `${promptText}\nAnalyze the document "${asset.name}".`,
          'google',
          signal,
        );
      }

      if (asset.category === 'video') {
        // Gemini understands video natively via file parts (scenes, on-screen
        // text, spoken words). Buffer is capped at 25MB upstream (Drive TTL
        // download limit). Any failure lands in the catch below and degrades
        // to the metadata placeholder instead of failing the pipeline.
        return await this.executeVisionBinaryAnalysis(
          { type: 'file', data: new Uint8Array(asset.buffer), mediaType: asset.mimeType },
          `${promptText}\nAnalyze the video "${asset.name}": describe the scenes in order, all on-screen text, and the spoken words/hook if any.`,
          'google',
          signal,
        );
      }

      // Last-resort fallback (no model supports this category): structured
      // context metadata so the pipeline never hard-fails on media.
      return `[Google Drive ${categoryLabel} Attachment: "${asset.name}" (${asset.mimeType}, ${Math.round(asset.buffer.byteLength / 1024)} KB)]`;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Drive asset analysis fallback for "${asset.name}": "${msg}"`);
      return `[Google Drive ${categoryLabel}: "${asset.name}" (${asset.mimeType})]`;
    }
  }

  private buildTonePrompt(): string {
    return `Analyze this social media visual/reference (image, document, or video).
Extract and describe:
1. The exact textual content visible (for video: on-screen text AND the spoken words/transcript).
2. The author's writing style, tone archetype, formatting quirks (line breaks, emojis, bullet points, pacing/cuts if video).
3. The hook structure and emotional resonance (for video: the first-seconds spoken/visual hook).
Provide a concise, high-signal summary of the writing style to guide an AI copywriter.`;
  }

  private buildMediaPrompt(): string {
    return `Describe this visual asset concisely for social media copywriters:
1. What is the central subject/action (e.g., code snippet, architecture diagram, UI dashboard, event)? For video, describe the scenes in order.
2. What are the key details, text, or metrics visible? For video, include on-screen text and any spoken key lines.
Provide a 2-3 sentence summary that a copywriter can seamlessly reference in the post caption.`;
  }

  private async executeVisionBinaryAnalysis(
    part:
      | { type: 'image'; image: URL | Uint8Array; mediaType?: string }
      | { type: 'file'; data: Uint8Array; mediaType: string },
    promptText: string,
    preferredProvider?: 'google' | 'openrouter',
    signal?: AbortSignal,
  ): Promise<string> {
    let lastError: unknown;

    for (const candidate of this.visionCandidates(preferredProvider)) {
      const pool = candidate.provider === 'google' ? this.googlePool : this.openRouterPool;
      for (;;) {
        const model = this.createVisionModel(candidate);
        if (!model) break;
        try {
          const response = await generateText({
            model,
            maxRetries: 0,
            ...(signal ? { abortSignal: signal } : {}),
            messages: [
              {
                role: 'user',
                content: [{ type: 'text', text: promptText }, part],
              },
            ],
          });
          return response.text.trim();
        } catch (error: unknown) {
          lastError = error;
          if (
            (isRateLimitError(error) || isTransientModelError(error)) &&
            markPoolRateLimited(pool, error)
          ) {
            this.logger.warn(
              `Vision ${candidate.name} rate-limited. Switched API key, retrying same model...`,
            );
            continue;
          }
          break;
        }
      }
    }

    if (lastError !== undefined) throw lastError;
    this.logger.warn('No vision models are available to inspect media asset.');
    return '[Visual Asset (No vision model configured)]';
  }
}
