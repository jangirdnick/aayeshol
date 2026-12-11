import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { AI_PLATFORM_TO_PRISMA } from '../drafts/drafts.constants.js';
import { AiGenerationPayloadDto } from './dto/generate-content.dto.js';
import { AiContentContextService } from './context/ai-context.service.js';
import { ContentIngestionService } from './ingestion/content-ingestion.service.js';
import { AuxContextAgent } from './agents/priority-1/aux.agent.js';
import { XAgent } from './agents/priority-2/x.agent.js';
import { LinkedinAgent } from './agents/priority-2/linkedin.agent.js';
import { InstagramAgent } from './agents/priority-2/instagram.agent.js';
import { YoutubeAgent } from './agents/priority-2/youtube.agent.js';
import { SchedulerAgent } from './agents/priority-3/scheduler.agent.js';
import type { AiGenerationResponse, GeneratedPlatformPost } from './types/ai-content.types.js';

/**
 * AIContentService
 *
 * Primary Orchestrator executing the 3-Priority Multi-Agent Content Pipeline:
 * - Priority 1: AuxContextAgent (Master Title & Tone DNA extraction with Groq / OpenRouter)
 * - Priority 2: Parallel Platform Agents (Twitter threads, LinkedIn, Instagram, YouTube)
 * - Priority 3: SchedulerAgent (Zero-token deterministic cadence calculation)
 *
 * State Management:
 * - Passes forward: Master Title, Tone DNA, Core Angles, Post structures
 * - Holds internally: Visual descriptions, durations, and model telemetry in CLS RAM
 */
@Injectable()
export class AIContentService {
  private readonly logger = new Logger(AIContentService.name);
  private readonly defaultModel: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly aiContextService: AiContentContextService,
    private readonly ingestionService: ContentIngestionService,
    private readonly auxAgent: AuxContextAgent,
    private readonly xAgent: XAgent,
    private readonly linkedinAgent: LinkedinAgent,
    private readonly instagramAgent: InstagramAgent,
    private readonly youtubeAgent: YoutubeAgent,
    private readonly schedulerAgent: SchedulerAgent,
  ) {
    this.defaultModel =
      this.configService.get<string>('GOOGLE_AI_MODEL') ||
      process.env.GOOGLE_AI_MODEL ||
      'gemini-3.5-flash-lite';
  }

  /**
   * Executes the full end-to-end multi-agent generation pipeline.
   */
  async generateContent(
    payload: AiGenerationPayloadDto,
    userId?: string,
  ): Promise<AiGenerationResponse> {
    const startTime = Date.now();
    this.logger.log(
      `Starting AI generation pipeline for platforms: [${payload.platforms.join(', ')}]`,
    );

    // 0. Enforce that all target platforms are connected in Integrations for this user
    if (userId) {
      const requiredProviders = [
        ...new Set(payload.platforms.map((p) => AI_PLATFORM_TO_PRISMA[p])),
      ];
      const connectedAccounts = await this.prisma.socialAccount.findMany({
        where: { userId, provider: { in: requiredProviders } },
        select: { provider: true },
      });
      const connectedSet = new Set(connectedAccounts.map((a) => a.provider));
      const missingPlatforms = payload.platforms.filter(
        (p) => !connectedSet.has(AI_PLATFORM_TO_PRISMA[p]),
      );

      if (missingPlatforms.length > 0) {
        throw new BadRequestException(
          `Connect your ${missingPlatforms.join(', ')} account(s) in Integrations before generating AI posts.`,
        );
      }
    }

    const effectiveBaseContent = payload.base_content?.trim() || payload.custom_instructions.trim();

    // 1. Initialize Request-Scoped RAM Context
    this.aiContextService.initContext({
      ...payload,
      base_content: effectiveBaseContent,
    });

    // 2. Multimodal Media Analysis (if URLs or authorized Drive file IDs are attached)
    const hasMediaUrls = Boolean(payload.media_urls && payload.media_urls.length > 0);
    const hasDriveFiles = Boolean(payload.drive_file_ids && payload.drive_file_ids.length > 0);

    if (hasMediaUrls || hasDriveFiles) {
      this.logger.log(
        `Analyzing attached media (urls=${payload.media_urls?.length ?? 0}, driveFiles=${payload.drive_file_ids?.length ?? 0})...`,
      );
      const mediaAnalyses = await this.ingestionService.analyzeAttachedMedia(
        payload.media_urls ?? [],
        payload.drive_file_ids ?? [],
        userId,
      );
      // Hold in RAM for Priority 2 agents (not exposed directly in public response)
      this.aiContextService.holdData('media_analyses', mediaAnalyses);
    }

    // 3. PRIORITY 1: AuxContextAgent (Extract Master Title & Tone DNA)
    this.logger.log('[Priority 1] Synthesizing Master Title and Tone DNA...');
    const p1Output = await this.auxAgent.analyze({
      userId,
      base_content: effectiveBaseContent,
      platforms: payload.platforms,
      language: payload.language,
      custom_instructions: payload.custom_instructions,
      tone_dna: payload.tone_dna,
    });

    // Store in CLS RAM for Priority 2 consumers
    this.aiContextService.setPriority1Output(p1Output);

    // 4. PRIORITY 2: Parallel Platform Agents Execution
    this.logger.log(
      `[Priority 2] Generating content for [${payload.platforms.join(', ')}] in parallel...`,
    );
    const platformTasks: Promise<GeneratedPlatformPost>[] = [];

    for (const platform of payload.platforms) {
      switch (platform) {
        case 'twitter':
          platformTasks.push(this.xAgent.generate());
          break;
        case 'linkedin':
          platformTasks.push(this.linkedinAgent.generate());
          break;
        case 'instagram':
          platformTasks.push(this.instagramAgent.generate());
          break;
        case 'youtube':
          platformTasks.push(this.youtubeAgent.generate());
          break;
      }
    }

    // Parallel execution - resilient against individual platform failures
    const settledResults = await Promise.allSettled(platformTasks);
    for (const result of settledResults) {
      if (result.status === 'rejected') {
        const errorMsg =
          result.reason instanceof Error ? result.reason.message : String(result.reason);
        this.logger.error(`A platform agent failed during Priority 2: ${errorMsg}`);
      }
    }

    // Pull all successfully generated posts from CLS RAM
    const posts = this.aiContextService.getPriority2Posts();

    if (posts.length === 0) {
      this.logger.error('All platform generation tasks failed in Priority 2.');
      throw new InternalServerErrorException(
        'Failed to generate social media content. Please try again shortly.',
      );
    }

    // 5. PRIORITY 3: SchedulerAgent (Deterministic 24/7 Cadence Calculation)
    this.logger.log('[Priority 3] Calculating optimal 24/7 posting schedule & thread intervals...');
    const schedule = this.schedulerAgent.calculateSchedule(posts, {
      timezone: payload.timezone,
    });

    // Store schedule in CLS RAM
    this.aiContextService.setPriority3Schedule(schedule);

    const totalElapsed = Date.now() - startTime;
    this.logger.log(
      `Pipeline completed successfully in ${totalElapsed}ms. Generated ${posts.length} platform posts.`,
    );

    // 6. Return Standardized Clean Response to Client
    return {
      title: p1Output.master_title,
      platforms: payload.platforms,
      data: posts,
      schedule,
      model: this.defaultModel,
    };
  }
}
