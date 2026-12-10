import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { generateText, type LanguageModel } from 'ai';
import type { DriveMediaCategory } from '@aayeshol/types';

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

  private readonly primaryVisionModel?: LanguageModel;
  private readonly fallbackVisionModel?: LanguageModel;

  constructor(private readonly configService: ConfigService) {
    // 1. Primary Vision Provider: OpenRouter (Nemotron Super-VL)
    const openrouterApiKey =
      this.configService.get<string>('OPENAI_API_KEY') ||
      this.configService.get<string>('OPENROUTER_API_KEY') ||
      process.env.OPENAI_API_KEY;

    const openrouterVisionModelName =
      this.configService.get<string>('OPENAI_SECOUND_AI_MODEL') ||
      process.env.OPENAI_SECOUND_AI_MODEL ||
      'nvidia/nemotron-3.5-super-vl:free';

    if (openrouterApiKey) {
      const openrouter = createOpenAI({
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: openrouterApiKey,
      });
      this.primaryVisionModel = openrouter(openrouterVisionModelName);
      this.logger.log(
        `Initialized Primary Vision model via OpenRouter: ${openrouterVisionModelName}`,
      );
    } else {
      this.logger.warn('OPENAI_API_KEY is not configured for OpenRouter vision.');
    }

    // 2. Fallback Vision Provider: Google Gemini
    const googleApiKey =
      this.configService.get<string>('GOOGLE_GENERATIVE_AI_API_KEY') ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    const googleModelName =
      this.configService.get<string>('GOOGLE_AI_MODEL') ||
      process.env.GOOGLE_AI_MODEL ||
      'gemini-3.5-flash-lite';

    if (googleApiKey) {
      const google = createGoogleGenerativeAI({ apiKey: googleApiKey });
      this.fallbackVisionModel = google(googleModelName);
    }
  }

  /**
   * Analyzes a post/social media screenshot URL to extract its writing tone and archetype.
   */
  async analyzeScreenshotTone(imageUrl: string): Promise<string> {
    const prompt = this.buildTonePrompt();

    try {
      this.logger.log('Analyzing external screenshot URL for Tone DNA via Vision');
      return await this.executeVisionUrlAnalysis(imageUrl, prompt);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to analyze external screenshot with vision: "${msg}".`);
      return '[Screenshot Reference (Visual analysis unavailable)]';
    }
  }

  /**
   * Analyzes an attached media URL to describe the visual scene for copywriters.
   */
  async analyzeMediaAsset(mediaUrl: string): Promise<string> {
    const prompt = this.buildMediaPrompt();

    try {
      this.logger.log('Analyzing attached media URL via Vision');
      return await this.executeVisionUrlAnalysis(mediaUrl, prompt);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to analyze attached media asset: "${msg}".`);
      return '[Attached Media (Visual analysis unavailable)]';
    }
  }

  /**
   * Analyzes a temporarily retrieved Google Drive media buffer (image, PDF, or video).
   * Supports both Tone DNA extraction ('tone') and post-copy context ('media').
   */
  async analyzeDriveMediaBuffer(
    asset: DriveMediaBufferPayload,
    mode: 'tone' | 'media',
  ): Promise<string> {
    const promptText = mode === 'tone' ? this.buildTonePrompt() : this.buildMediaPrompt();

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

      if (asset.category === 'document' && this.fallbackVisionModel) {
        return await this.executeVisionBinaryAnalysis(
          { type: 'file', data: new Uint8Array(asset.buffer), mediaType: asset.mimeType },
          `${promptText}\nAnalyze the document "${asset.name}".`,
          this.fallbackVisionModel,
        );
      }

      // Video fallback: provide structured context metadata cleanly without failing pipeline
      return `[Google Drive ${asset.category.toUpperCase()} Attachment: "${asset.name}" (${asset.mimeType}, ${Math.round(asset.buffer.byteLength / 1024)} KB)]`;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Drive asset analysis fallback for "${asset.name}": "${msg}"`);
      return `[Google Drive ${asset.category.toUpperCase()}: "${asset.name}" (${asset.mimeType})]`;
    }
  }

  private buildTonePrompt(): string {
    return `Analyze this social media visual/reference.
Extract and describe:
1. The exact textual content visible.
2. The author's writing style, tone archetype, formatting quirks (line breaks, emojis, bullet points).
3. The hook structure and emotional resonance.
Provide a concise, high-signal summary of the writing style to guide an AI copywriter.`;
  }

  private buildMediaPrompt(): string {
    return `Describe this visual asset concisely for social media copywriters:
1. What is the central subject/action (e.g., code snippet, architecture diagram, UI dashboard, event)?
2. What are the key details, text, or metrics visible?
Provide a 2-3 sentence summary that a copywriter can seamlessly reference in the post caption.`;
  }

  private async executeVisionUrlAnalysis(imageUrl: string, promptText: string): Promise<string> {
    return this.executeVisionBinaryAnalysis(
      { type: 'image', image: new URL(imageUrl) },
      promptText,
    );
  }

  private async executeVisionBinaryAnalysis(
    part:
      | { type: 'image'; image: URL | Uint8Array; mediaType?: string }
      | { type: 'file'; data: Uint8Array; mediaType: string },
    promptText: string,
    preferredModel?: LanguageModel,
  ): Promise<string> {
    const targetModel = preferredModel || this.primaryVisionModel || this.fallbackVisionModel;

    if (!targetModel) {
      this.logger.warn('No vision models are available to inspect media asset.');
      return '[Visual Asset (No vision model configured)]';
    }

    try {
      const response = await generateText({
        model: targetModel,
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: promptText }, part],
          },
        ],
      });

      return response.text.trim();
    } catch (primaryError: unknown) {
      if (this.fallbackVisionModel && targetModel !== this.fallbackVisionModel) {
        this.logger.warn('Primary vision model failed, switching to fallback vision model...');
        const response = await generateText({
          model: this.fallbackVisionModel,
          messages: [
            {
              role: 'user',
              content: [{ type: 'text', text: promptText }, part],
            },
          ],
        });
        return response.text.trim();
      }
      throw primaryError;
    }
  }
}
