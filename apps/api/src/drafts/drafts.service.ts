import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  AITargetPlatform,
  DraftPostItem,
  DraftPostsByPlatform,
  PostDraftDto,
  AiStudioContext,
} from '@aayeshol/types';
import { PrismaService } from '../prisma/prisma.service.js';
import { Platform, PostStatus } from '../generated/prisma/enums.js';
import type { SocialPost, Prisma } from '../generated/prisma/client.js';
import {
  AI_PLATFORM_TO_PRISMA,
  PRISMA_TO_AI_PLATFORM,
  VALID_AI_PLATFORMS,
} from './drafts.constants.js';
import type { CreateDraftDto, UpdateDraftDto } from './dto/draft.dto.js';

@Injectable()
export class DraftsService {
  private readonly logger = new Logger(DraftsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Ensures every target platform has a connected SocialAccount for this user.
   */
  private async resolveConnectedAccounts(
    userId: string,
    platforms: AITargetPlatform[],
  ): Promise<Map<Platform, string>> {
    const prismaPlatforms = [...new Set(platforms.map((p) => AI_PLATFORM_TO_PRISMA[p]))];
    const accounts = await this.prisma.socialAccount.findMany({
      where: { userId, provider: { in: prismaPlatforms } },
      select: { id: true, provider: true },
    });

    const accountMap = new Map<Platform, string>();
    for (const acc of accounts) {
      if (!accountMap.has(acc.provider)) {
        accountMap.set(acc.provider, acc.id);
      }
    }

    const missing = platforms.filter((p) => !accountMap.has(AI_PLATFORM_TO_PRISMA[p]));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Connect your ${missing.join(', ')} account(s) in Integrations before saving a draft.`,
      );
    }

    return accountMap;
  }

  /**
   * Sanitizes incoming platform post/thread items and ensures at least one non-empty post exists.
   */
  private sanitizePostsPayload(
    platforms: AITargetPlatform[],
    posts: DraftPostsByPlatform,
  ): DraftPostsByPlatform {
    const sanitized: DraftPostsByPlatform = {};

    for (const platform of platforms) {
      if (!VALID_AI_PLATFORMS.includes(platform)) continue;
      const rawList = posts[platform];
      if (!Array.isArray(rawList)) continue;

      const cleanedItems: DraftPostItem[] = rawList
        .filter((item): item is DraftPostItem => Boolean(item && typeof item === 'object'))
        .map((item, idx) => ({
          id:
            typeof item.id === 'string' && item.id.trim()
              ? item.id.trim()
              : `${platform}-${idx + 1}`,
          content: typeof item.content === 'string' ? item.content : '',
          ...(typeof item.mediaUrl === 'string' && item.mediaUrl.trim()
            ? { mediaUrl: item.mediaUrl.trim() }
            : {}),
          ...(Array.isArray(item.driveFiles) && item.driveFiles.length > 0
            ? { driveFiles: item.driveFiles }
            : {}),
          ...(typeof item.scheduledAt === 'string' && item.scheduledAt.trim()
            ? { scheduledAt: item.scheduledAt.trim() }
            : {}),
        }))
        .filter(
          (item) =>
            item.content.trim().length > 0 ||
            Boolean(item.mediaUrl) ||
            Boolean(item.driveFiles?.length),
        );

      if (cleanedItems.length > 0) {
        sanitized[platform] = cleanedItems;
      }
    }

    if (Object.keys(sanitized).length === 0) {
      throw new BadRequestException(
        'Cannot save an empty draft. Add content or media to at least one post.',
      );
    }

    return sanitized;
  }

  private parsePublishAt(scheduledAt?: string): Date | null {
    if (!scheduledAt) return null;
    const parsed = new Date(scheduledAt);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private groupRowsToDto(
    groupId: string,
    rows: SocialPost[],
    aiStudioContext?: AiStudioContext,
  ): PostDraftDto {
    const sorted = [...rows].sort((a, b) => a.threadOrder - b.threadOrder);
    const platforms: AITargetPlatform[] = [];
    const posts: DraftPostsByPlatform = {};

    for (const row of sorted) {
      const aiPlatform = PRISMA_TO_AI_PLATFORM[row.platform];
      if (!aiPlatform) continue;
      if (!platforms.includes(aiPlatform)) {
        platforms.push(aiPlatform);
      }
      const list = posts[aiPlatform] ?? [];
      list.push({
        id: row.id,
        content: row.content,
        ...(row.mediaUrls[0] ? { mediaUrl: row.mediaUrls[0] } : {}),
        ...(row.publishAt ? { scheduledAt: row.publishAt.toISOString() } : {}),
      });
      posts[aiPlatform] = list;
    }

    const first = sorted[0];
    const latestUpdated = sorted.reduce(
      (max, r) => (r.updatedAt > max ? r.updatedAt : max),
      first.updatedAt,
    );

    const storedContext =
      aiStudioContext ??
      ((first as { aiStudioContext?: unknown }).aiStudioContext as
        AiStudioContext | null | undefined) ??
      undefined;

    return {
      id: groupId,
      title: first.title ?? null,
      platforms,
      posts,
      createdAt: first.createdAt.toISOString(),
      updatedAt: latestUpdated.toISOString(),
      ai_studio_context: storedContext ?? undefined,
    };
  }

  async createDraft(userId: string, dto: CreateDraftDto): Promise<PostDraftDto> {
    const sanitizedPosts = this.sanitizePostsPayload(dto.platforms, dto.posts);
    const activePlatforms = Object.keys(sanitizedPosts) as AITargetPlatform[];
    const accountMap = await this.resolveConnectedAccounts(userId, activePlatforms);
    const threadGroupId = randomUUID();
    const title = dto.title?.trim() || null;

    const createdRows = await this.prisma.$transaction(async (tx) => {
      const rows: SocialPost[] = [];
      for (const platform of activePlatforms) {
        const prismaPlatform = AI_PLATFORM_TO_PRISMA[platform];
        const accountId = accountMap.get(prismaPlatform)!;
        const items = sanitizedPosts[platform] ?? [];

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const created = await tx.socialPost.create({
            data: {
              userId,
              accountId,
              platform: prismaPlatform,
              status: PostStatus.DRAFT,
              title,
              content: item.content,
              mediaUrls: item.mediaUrl ? [item.mediaUrl] : [],
              driveFileIds: (item.driveFiles ?? []).map((f) => f.id),
              publishAt: this.parsePublishAt(item.scheduledAt),
              threadGroupId,
              threadOrder: idx,
              ...(dto.ai_studio_context
                ? { aiStudioContext: dto.ai_studio_context as unknown as Prisma.InputJsonObject }
                : {}),
            },
          });
          rows.push(created);
        }
      }
      return rows;
    });

    this.logger.log(
      `User ${userId} saved draft ${threadGroupId} (${createdRows.length} SocialPost rows)`,
    );
    return this.groupRowsToDto(threadGroupId, createdRows, dto.ai_studio_context);
  }

  async getDrafts(userId: string): Promise<PostDraftDto[]> {
    const rows = await this.prisma.socialPost.findMany({
      where: { userId, status: PostStatus.DRAFT },
      orderBy: [{ updatedAt: 'desc' }, { threadOrder: 'asc' }],
    });

    const grouped = new Map<string, SocialPost[]>();
    for (const row of rows) {
      const key = row.threadGroupId ?? row.id;
      const list = grouped.get(key) ?? [];
      list.push(row);
      grouped.set(key, list);
    }

    return Array.from(grouped.entries()).map(([groupId, groupRows]) =>
      this.groupRowsToDto(groupId, groupRows),
    );
  }

  async getDraftById(userId: string, draftId: string): Promise<PostDraftDto> {
    const rows = await this.prisma.socialPost.findMany({
      where: {
        userId,
        status: PostStatus.DRAFT,
        OR: [{ threadGroupId: draftId }, { id: draftId }],
      },
      orderBy: { threadOrder: 'asc' },
    });

    if (rows.length === 0) {
      throw new NotFoundException('Draft not found.');
    }

    const groupId = rows[0].threadGroupId ?? rows[0].id;
    return this.groupRowsToDto(groupId, rows);
  }

  async updateDraft(userId: string, draftId: string, dto: UpdateDraftDto): Promise<PostDraftDto> {
    const existingRows = await this.prisma.socialPost.findMany({
      where: {
        userId,
        status: PostStatus.DRAFT,
        OR: [{ threadGroupId: draftId }, { id: draftId }],
      },
      orderBy: { threadOrder: 'asc' },
    });

    if (existingRows.length === 0) {
      throw new NotFoundException('Draft not found.');
    }

    const existingDto = this.groupRowsToDto(
      existingRows[0].threadGroupId ?? existingRows[0].id,
      existingRows,
    );
    const nextPlatforms = dto.platforms ?? existingDto.platforms;
    const nextPosts = dto.posts
      ? this.sanitizePostsPayload(nextPlatforms, dto.posts)
      : existingDto.posts;
    const activePlatforms = Object.keys(nextPosts) as AITargetPlatform[];
    const accountMap = await this.resolveConnectedAccounts(userId, activePlatforms);
    const threadGroupId = existingRows[0].threadGroupId ?? draftId;
    const nextTitle = dto.title !== undefined ? dto.title.trim() || null : existingDto.title;

    const updatedRows = await this.prisma.$transaction(async (tx) => {
      await tx.socialPost.deleteMany({
        where: {
          userId,
          status: PostStatus.DRAFT,
          OR: [{ threadGroupId: draftId }, { id: draftId }],
        },
      });

      const rows: SocialPost[] = [];
      for (const platform of activePlatforms) {
        const prismaPlatform = AI_PLATFORM_TO_PRISMA[platform];
        const accountId = accountMap.get(prismaPlatform)!;
        const items = nextPosts[platform] ?? [];

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const created = await tx.socialPost.create({
            data: {
              userId,
              accountId,
              platform: prismaPlatform,
              status: PostStatus.DRAFT,
              title: nextTitle,
              content: item.content,
              mediaUrls: item.mediaUrl ? [item.mediaUrl] : [],
              driveFileIds: (item.driveFiles ?? []).map((f) => f.id),
              publishAt: this.parsePublishAt(item.scheduledAt),
              threadGroupId,
              threadOrder: idx,
              ...((dto.ai_studio_context ?? existingDto.ai_studio_context)
                ? {
                    aiStudioContext: (dto.ai_studio_context ??
                      existingDto.ai_studio_context) as unknown as Prisma.InputJsonObject,
                  }
                : {}),
            },
          });
          rows.push(created);
        }
      }
      return rows;
    });

    this.logger.log(`User ${userId} updated draft ${threadGroupId}`);
    return this.groupRowsToDto(
      threadGroupId,
      updatedRows,
      dto.ai_studio_context ?? existingDto.ai_studio_context,
    );
  }

  async deleteDraft(userId: string, draftId: string): Promise<{ id: string; deleted: true }> {
    const existing = await this.prisma.socialPost.findFirst({
      where: {
        userId,
        status: PostStatus.DRAFT,
        OR: [{ threadGroupId: draftId }, { id: draftId }],
      },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Draft not found.');
    }

    await this.prisma.socialPost.deleteMany({
      where: {
        userId,
        status: PostStatus.DRAFT,
        OR: [{ threadGroupId: draftId }, { id: draftId }],
      },
    });

    this.logger.log(`User ${userId} deleted draft ${draftId}`);
    return { id: draftId, deleted: true };
  }
}
