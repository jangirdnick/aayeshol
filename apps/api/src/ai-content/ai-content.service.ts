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
import { RefineContentDto } from './dto/refine-content.dto.js';
import type { AuxOutput } from './agents/priority-1/aux.types.js';
import { PostStatus } from '../generated/prisma/enums.js';
import { AiContentContextService } from './context/ai-context.service.js';
import { ContentIngestionService } from './ingestion/content-ingestion.service.js';
import { AuxContextAgent } from './agents/priority-1/aux.agent.js';
import { XAgent } from './agents/priority-2/x.agent.js';
import { LinkedinAgent } from './agents/priority-2/linkedin.agent.js';
import { InstagramAgent } from './agents/priority-2/instagram.agent.js';
import { YoutubeAgent } from './agents/priority-2/youtube.agent.js';
import { SchedulerAgent } from './agents/priority-3/scheduler.agent.js';
import type {
  AiGenerationResponse,
  AITargetPlatform,
  GeneratedPlatformPost,
  PlatformGenerationResult,
} from './types/ai-content.types.js';
import { sanitizeErrorMessage } from './utils/error-sanitize.util.js';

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
    signal?: AbortSignal,
  ): Promise<AiGenerationResponse> {
    const startTime = Date.now();
    this.logger.log(
      `Starting generation platforms=[${payload.platforms.join(',')}] language=${payload.language}`,
    );
    const stageStartedAt = Date.now();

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
    const requestId = this.aiContextService.getContext()?.requestId ?? 'unknown';
    this.logger.log(
      `[pipeline:${requestId}] Request context initialized (user=${userId ?? 'anon'})`,
    );

    // 2. Multimodal Media Analysis (if URLs or authorized Drive file IDs are attached)
    const hasMediaUrls = Boolean(payload.media_urls && payload.media_urls.length > 0);
    const hasDriveFiles = Boolean(payload.drive_file_ids && payload.drive_file_ids.length > 0);

    let mediaAnalyses: string[] = [];
    if (hasMediaUrls || hasDriveFiles) {
      this.logger.log(
        `Analyzing attached media (urls=${payload.media_urls?.length ?? 0}, driveFiles=${payload.drive_file_ids?.length ?? 0})...`,
      );
      mediaAnalyses = await this.ingestionService.analyzeAttachedMedia(
        payload.media_urls ?? [],
        payload.drive_file_ids ?? [],
        userId,
        signal,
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
      signal,
      media_analyses: mediaAnalyses.length > 0 ? mediaAnalyses : undefined,
    });
    const p1ElapsedMs = Date.now() - stageStartedAt;

    // Store in CLS RAM for Priority 2 consumers
    this.aiContextService.setPriority1Output(p1Output);

    // 4. PRIORITY 2: Parallel Platform Agents Execution
    this.logger.log(
      `[Priority 2] [pipeline:${requestId}] Generating for [${payload.platforms.join(', ')}] in parallel...`,
    );
    const p2StartedAt = Date.now();
    const platformTasks: Array<{
      platform: AITargetPlatform;
      task: Promise<GeneratedPlatformPost>;
    }> = [];

    for (const platform of payload.platforms) {
      switch (platform) {
        case 'twitter':
          platformTasks.push({ platform, task: this.xAgent.generate() });
          break;
        case 'linkedin':
          platformTasks.push({
            platform,
            task: this.linkedinAgent.generate(undefined, undefined, { signal }),
          });
          break;
        case 'instagram':
          platformTasks.push({
            platform,
            task: this.instagramAgent.generate(undefined, undefined, { signal }),
          });
          break;
        case 'youtube':
          platformTasks.push({
            platform,
            task: this.youtubeAgent.generate(undefined, undefined, { signal }),
          });
          break;
      }
    }

    // Parallel execution - resilient against individual platform failures.
    // Failures are surfaced per-platform in the response (never silent).
    const settledResults = await Promise.allSettled(platformTasks.map((t) => t.task));
    const p2ElapsedMs = Date.now() - p2StartedAt;
    const failureByPlatform = new Map<AITargetPlatform, string>();
    settledResults.forEach((result, idx) => {
      const { platform } = platformTasks[idx];
      if (result.status === 'rejected') {
        const errorMsg = sanitizeErrorMessage(result.reason);
        failureByPlatform.set(platform, errorMsg);
        this.logger.error(
          `[Priority 2] [pipeline:${requestId}] Platform ${platform} generation FAILED: "${errorMsg}"`,
        );
      }
    });

    // Pull all successfully generated posts from CLS RAM
    const posts = this.aiContextService.getPriority2Posts();

    if (posts.length === 0) {
      this.logger.error(
        `[pipeline:${requestId}] All platform generation tasks failed in Priority 2.`,
      );
      throw new InternalServerErrorException(
        'Failed to generate social media content. Please try again shortly.',
      );
    }

    // Per-platform result envelope: requested order, success posts + failures,
    // with the model that actually produced each output (from CLS telemetry).
    const telemetryKeyByPlatform: Record<AITargetPlatform, string> = {
      twitter: 'telemetry_twitter',
      linkedin: 'telemetry_linkedin',
      instagram: 'telemetry_instagram',
      youtube: 'telemetry_youtube',
    };
    const postByPlatform = new Map(posts.map((post) => [post.platform, post]));
    const results: PlatformGenerationResult[] = payload.platforms.map((platform) => {
      const telemetry = this.aiContextService.getHeldData<{
        model?: string;
        durationMs?: number;
      }>(telemetryKeyByPlatform[platform]);
      const post = postByPlatform.get(platform);
      if (post) {
        return {
          platform,
          status: 'success',
          post,
          model: telemetry?.model,
          durationMs: telemetry?.durationMs,
        } satisfies PlatformGenerationResult;
      }
      return {
        platform,
        status: 'failed',
        error: 'Generation failed for this platform. Please try generating again.',
        model: telemetry?.model,
        durationMs: telemetry?.durationMs,
      } satisfies PlatformGenerationResult;
    });

    // 5. PRIORITY 3: SchedulerAgent (Deterministic 24/7 Cadence Calculation)
    this.logger.log('[Priority 3] Calculating optimal 24/7 posting schedule & thread intervals...');
    const schedule = this.schedulerAgent.calculateSchedule(posts, {
      timezone: payload.timezone,
    });

    // T5: Conflict-aware adjustment — never recommend a slot within 25 minutes
    // of an already-SCHEDULED post for this user; nudge forward in 25m steps.
    if (userId && schedule.length > 0) {
      const times = schedule.map((r) => new Date(r.recommended_time).getTime());
      const existing = await this.prisma.socialPost.findMany({
        where: {
          userId,
          status: PostStatus.SCHEDULED,
          publishAt: {
            gte: new Date(Math.min(...times) - 24 * 3600_000),
            lte: new Date(Math.max(...times) + 48 * 3600_000),
          },
        },
        select: { publishAt: true },
      });
      const taken = existing.map((r) => r.publishAt?.getTime()).filter((t): t is number => !!t);
      for (const rec of schedule) {
        let t = new Date(rec.recommended_time).getTime();
        let shifted = false;
        while (taken.some((x) => Math.abs(x - t) < 25 * 60_000)) {
          t += 25 * 60_000;
          shifted = true;
        }
        if (shifted) {
          rec.recommended_time = new Date(t).toISOString();
          const timeStr = new Intl.DateTimeFormat('en-US', {
            timeZone: rec.timezone,
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          }).format(new Date(t));
          rec.display_time_local = `${timeStr} (Adjusted — slot was taken)`;
          rec.reason = `${rec.reason} Slot adjusted to avoid conflict with an existing scheduled post.`;
        }
      }
    }

    // Store schedule in CLS RAM
    this.aiContextService.setPriority3Schedule(schedule);

    const totalElapsed = Date.now() - startTime;
    const succeeded = results.filter((r) => r.status === 'success').length;
    this.logger.log(
      `[pipeline:${requestId}] Completed in ${totalElapsed}ms | P1=${p1ElapsedMs}ms P2=${p2ElapsedMs}ms | ${succeeded}/${results.length} platforms succeeded`,
    );

    // 6. Return Standardized Clean Response to Client.
    // `data` keeps the success-only list (backward compatible); `results`
    // carries the honest per-platform outcome. `model` reflects the model
    // that actually produced the first successful output.
    const firstSuccess = results.find((r) => r.status === 'success');
    return {
      title: p1Output.master_title,
      platforms: payload.platforms,
      data: posts,
      results,
      schedule,
      model: firstSuccess?.model ?? this.defaultModel,
    };
  }
  /**
   * T1: Rewrites a single platform's post with a new instruction.
   * Skips Priority 1 (aux) and Priority 3 (scheduler): the caller passes the
   * existing master title / tone / angles so only the platform copywriter reruns.
   */
  async refineContent(dto: RefineContentDto, userId?: string, signal?: AbortSignal) {
    if (userId) {
      const prismaPlatform = AI_PLATFORM_TO_PRISMA[dto.platform];
      const connected = await this.prisma.socialAccount.findFirst({
        where: { userId, provider: prismaPlatform },
        select: { id: true },
      });
      if (!connected) {
        throw new BadRequestException(
          `Connect your ${dto.platform} account(s) in Integrations before refining posts.`,
        );
      }
    }

    const language = dto.language ?? 'english';
    this.aiContextService.initContext({
      base_content: dto.content,
      platforms: [dto.platform],
      language,
      custom_instructions: dto.instruction,
      tone_dna: dto.tone_dna_input,
    });

    const auxTone = (dto.tone_dna ?? {
      archetype: 'Brand voice',
      voice_rules: [] as string[],
      platform_specific_notes: { twitter: null, linkedin: null, instagram: null, youtube: null },
    }) as AuxOutput['tone_dna'];
    this.aiContextService.setPriority1Output({
      master_title: dto.master_title ?? dto.title ?? '',
      tone_dna: auxTone,
      core_angles: dto.core_angles ?? [],
    });

    const context = {
      base_content: dto.content,
      custom_instructions: dto.instruction,
      language,
      master_title: dto.master_title ?? dto.title,
      tone_dna: auxTone as never,
      core_angles: dto.core_angles,
    };
    const post =
      dto.platform === 'twitter'
        ? await this.xAgent.generate(undefined, context)
        : dto.platform === 'linkedin'
          ? await this.linkedinAgent.generate(undefined, context, { signal })
          : dto.platform === 'instagram'
            ? await this.instagramAgent.generate(undefined, context, { signal })
            : await this.youtubeAgent.generate(undefined, context, { signal });

    return { platform: dto.platform, post };
  }
}
