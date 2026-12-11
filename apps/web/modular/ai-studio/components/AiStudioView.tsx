'use client';

import * as React from 'react';
import { useGenerateAiContentMutation } from '../hooks';
import { createDraftSchema, useSaveDraftMutation } from '@/modular/drafts';
import { publishPostsSchema, usePublishPostsMutation } from '@/modular/posts';
import { useSocialAccountsQuery } from '@/modular/integrations';
import { stripHtmlToText } from '@/components/ui/rich-text-editor';
import { parseStudioApiError, type StudioApiError } from '../utils/ai-studio-error.util';
import {
  PLATFORM_POST_RULES,
  aiGenerationSchema,
  validatePlatformPosts,
} from '../schemas/ai-studio.schema';
import type {
  AILanguage,
  AITargetPlatform,
  DriveMediaItem,
  PlatformPostItem,
  PlatformPostsMap,
  PlatformScheduleMap,
  PlatformScheduleRecommendation,
  ToneDnaInput,
} from '../types';
import { AiStudioHeader } from './AiStudioHeader';
import { PostComposerSection } from './PostComposerSection';
import { ToneDnaCard } from './ToneDnaCard';
import { AiConversationSection } from './AiConversationSection';

function createDefaultPlatformPosts(): PlatformPostsMap {
  return {
    twitter: [{ id: 'twitter-1', content: '', mediaUrl: '', scheduledAt: '' }],
    linkedin: [{ id: 'linkedin-1', content: '', mediaUrl: '', scheduledAt: '' }],
    instagram: [{ id: 'instagram-1', content: '', mediaUrl: '', scheduledAt: '' }],
    youtube: [{ id: 'youtube-1', content: '', mediaUrl: '', scheduledAt: '' }],
  };
}

/**
 * Converts an ISO 8601 UTC timestamp + optional minute offset into `YYYY-MM-DDTHH:mm`
 * for the `<input type="datetime-local" />` picker in local browser time.
 */
function isoToDatetimeLocal(isoString?: string, offsetMinutes = 0): string {
  if (!isoString) return '';
  const base = new Date(isoString);
  if (Number.isNaN(base.getTime())) return '';

  const date = new Date(base.getTime() + offsetMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const PROVIDER_TO_AI_PLATFORM: Partial<Record<string, AITargetPlatform>> = {
  X_TWITTER: 'twitter',
  LINKEDIN: 'linkedin',
  INSTAGRAM: 'instagram',
  YOUTUBE: 'youtube',
};

export function AiStudioView() {
  const {
    data: socialAccounts = [],
    isLoading: isLoadingAccounts,
    isSuccess: hasLoadedAccounts,
  } = useSocialAccountsQuery();

  const connectedPlatforms = React.useMemo<AITargetPlatform[]>(() => {
    const set = new Set<AITargetPlatform>();
    for (const acc of socialAccounts) {
      const mapped = PROVIDER_TO_AI_PLATFORM[acc.provider];
      if (mapped) set.add(mapped);
    }
    return Array.from(set);
  }, [socialAccounts]);

  const [selectedPlatforms, setSelectedPlatforms] = React.useState<AITargetPlatform[]>([]);

  React.useEffect(() => {
    if (!hasLoadedAccounts) return;
    setSelectedPlatforms((prev) => {
      const valid = prev.filter((p) => connectedPlatforms.includes(p));
      if (valid.length > 0) return valid;
      return connectedPlatforms.slice(0, 2);
    });
  }, [hasLoadedAccounts, connectedPlatforms]);
  const [platformPosts, setPlatformPosts] = React.useState<PlatformPostsMap>(
    createDefaultPlatformPosts,
  );
  const [platformSchedules, setPlatformSchedules] = React.useState<PlatformScheduleMap>({});
  const [generatedTitle, setGeneratedTitle] = React.useState<string | null>(null);
  const [language, setLanguage] = React.useState<AILanguage>('english');
  const [customInstructions, setCustomInstructions] = React.useState('');
  const [toneDna, setToneDna] = React.useState<ToneDnaInput>({});
  const [toneDnaDriveFiles, setToneDnaDriveFiles] = React.useState<DriveMediaItem[]>([]);
  const [formError, setFormError] = React.useState<{
    target: 'workspace' | 'instructions';
    message: string;
  } | null>(null);
  const [apiErrors, setApiErrors] = React.useState<StudioApiError[]>([]);
  const [publishNotice, setPublishNotice] = React.useState<string | null>(null);

  const pushApiError = React.useCallback((err: unknown, source: string) => {
    const parsed = parseStudioApiError(err, source);
    setApiErrors((prev) => [parsed, ...prev]);
  }, []);

  const timezone = React.useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
    } catch {
      return 'Asia/Kolkata';
    }
  }, []);

  const {
    mutate,
    isPending,
    reset: resetMutation,
    cancel,
  } = useGenerateAiContentMutation({
    onError: (err) => {
      pushApiError(err, 'ai-content');
    },
    onSuccess: (response) => {
      if (!response.success || !response.data) return;

      const aiData = response.data;
      const scheduleLookup = new Map<string, PlatformScheduleRecommendation>();
      aiData.schedule?.forEach((item) => scheduleLookup.set(item.platform, item));

      // 1. Store unified Master Title
      setGeneratedTitle(aiData.title || null);

      // 2. Store Priority 3 schedules per platform for card badges
      const nextSchedules: PlatformScheduleMap = {};
      for (const item of aiData.schedule ?? []) {
        const key = item.platform as AITargetPlatform;
        nextSchedules[key] = item;
      }
      setPlatformSchedules(nextSchedules);

      // 3. Hydrate AI-generated posts + staggered schedules directly into Platform Post Cards
      setPlatformPosts((prev) => {
        const next: PlatformPostsMap = { ...prev };

        for (const generated of aiData.data) {
          const platform = generated.platform;
          const schedule = scheduleLookup.get(platform);
          const existingPosts = prev[platform] ?? [];
          const threadGap = schedule?.thread_gap_minutes ?? 0;

          if (Array.isArray(generated.content)) {
            next[platform] = generated.content.map((tweet, idx) => ({
              id: existingPosts[idx]?.id ?? `${platform}-ai-${idx + 1}-${Date.now()}`,
              content: tweet,
              mediaUrl: existingPosts[idx]?.mediaUrl ?? '',
              driveFiles: existingPosts[idx]?.driveFiles ?? [],
              scheduledAt:
                existingPosts[idx]?.scheduledAt?.trim() ||
                isoToDatetimeLocal(schedule?.recommended_time, idx * threadGap),
            }));
          } else {
            next[platform] = [
              {
                id: existingPosts[0]?.id ?? `${platform}-ai-1-${Date.now()}`,
                content: generated.content,
                mediaUrl: existingPosts[0]?.mediaUrl ?? '',
                driveFiles: existingPosts[0]?.driveFiles ?? [],
                scheduledAt:
                  existingPosts[0]?.scheduledAt?.trim() ||
                  isoToDatetimeLocal(schedule?.recommended_time),
              },
            ];
          }
        }

        return next;
      });

      setFormError(null);
    },
  });

  const handleTogglePlatform = (platform: AITargetPlatform) => {
    if (!connectedPlatforms.includes(platform)) {
      setFormError({
        target: 'workspace',
        message: `Connect ${platform} in Integrations before selecting it.`,
      });
      return;
    }
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((item) => item !== platform) : [...prev, platform],
    );
    if (formError?.target === 'workspace') setFormError(null);
  };

  const handleSavePlatformPosts = (platform: AITargetPlatform, posts: PlatformPostItem[]) => {
    setPlatformPosts((prev) => ({
      ...prev,
      [platform]: posts,
    }));
    if (formError?.target === 'workspace') setFormError(null);
  };

  const handleReset = () => {
    setSelectedPlatforms(connectedPlatforms.slice(0, 2));
    setPlatformPosts(createDefaultPlatformPosts());
    setPlatformSchedules({});
    setGeneratedTitle(null);
    setLanguage('english');
    setCustomInstructions('');
    setToneDna({});
    setToneDnaDriveFiles([]);
    setFormError(null);
    setApiErrors([]);
    setPublishNotice(null);
    resetMutation();
  };

  const saveDraftMutation = useSaveDraftMutation();
  const publishPostsMutation = usePublishPostsMutation();

  const handlePublishPosts = () => {
    setFormError(null);
    setPublishNotice(null);

    if (connectedPlatforms.length === 0) {
      setFormError({
        target: 'workspace',
        message: 'Connect at least one social platform in Integrations before posting.',
      });
      return;
    }

    if (selectedPlatforms.length === 0) {
      setFormError({
        target: 'workspace',
        message: 'Select at least one connected platform to publish.',
      });
      return;
    }

    const postsToPublish: Partial<
      Record<
        AITargetPlatform,
        Array<{
          id?: string;
          content: string;
          title?: string;
          mediaUrl?: string;
          driveFileIds?: string[];
          scheduledAt?: string;
        }>
      >
    > = {};

    let totalItems = 0;

    for (const platform of selectedPlatforms) {
      const items = (platformPosts[platform] ?? []).filter(
        (p) =>
          stripHtmlToText(p.content).length > 0 ||
          Boolean(p.mediaUrl?.trim()) ||
          Boolean(p.driveFiles?.length),
      );
      if (items.length === 0) continue;

      const check = validatePlatformPosts(platform, items);
      if (!check.valid) {
        const firstErr = Object.values(check.itemErrors)[0];
        setFormError({
          target: 'workspace',
          message:
            check.listError ??
            firstErr?.content ??
            firstErr?.mediaUrl ??
            firstErr?.scheduledAt ??
            `Please fix validation issues in your ${PLATFORM_POST_RULES[platform].label} post(s).`,
        });
        return;
      }

      postsToPublish[platform] = items.map((item) => ({
        id: item.id,
        content: item.content,
        title: generatedTitle?.trim() || undefined,
        mediaUrl: item.mediaUrl?.trim() || undefined,
        driveFileIds: item.driveFiles?.map((f) => f.id) ?? undefined,
        scheduledAt: item.scheduledAt?.trim()
          ? new Date(item.scheduledAt.trim()).toISOString()
          : undefined,
      }));
      totalItems += items.length;
    }

    if (totalItems === 0) {
      setFormError({
        target: 'workspace',
        message: 'Add content or media to at least one platform card before posting.',
      });
      return;
    }

    const parsed = publishPostsSchema.safeParse({
      title: generatedTitle?.trim() || undefined,
      timezone,
      platforms: Object.keys(postsToPublish) as AITargetPlatform[],
      posts: postsToPublish,
    });

    if (!parsed.success) {
      setFormError({
        target: 'workspace',
        message: parsed.error.issues[0]?.message ?? 'Invalid publish payload.',
      });
      return;
    }

    publishPostsMutation.mutate(parsed.data, {
      onSuccess: (res) => {
        const failedItems = res.results.filter((r) => r.status === 'FAILED');
        for (const failed of failedItems) {
          pushApiError(failed.error ?? 'Publishing failed.', failed.platform);
        }

        const parts: string[] = [];
        if (res.liveCount > 0) parts.push(`${res.liveCount} published live`);
        if (res.scheduledCount > 0) parts.push(`${res.scheduledCount} scheduled`);
        if (parts.length > 0) {
          setPublishNotice(parts.join(' • '));
        }
      },
      onError: (err) => {
        pushApiError(err, 'posts');
      },
    });
  };

  const handleSaveDraft = () => {
    setFormError(null);

    if (connectedPlatforms.length === 0) {
      setFormError({
        target: 'workspace',
        message: 'Connect at least one social platform in Integrations before saving a draft.',
      });
      return;
    }

    if (selectedPlatforms.length === 0) {
      setFormError({
        target: 'workspace',
        message: 'Select at least one connected platform to save a draft.',
      });
      return;
    }

    const postsToSave: Partial<Record<AITargetPlatform, PlatformPostItem[]>> = {};
    for (const platform of selectedPlatforms) {
      postsToSave[platform] = platformPosts[platform] ?? [];
    }

    const hasAnyContent = Object.values(postsToSave).some((items) =>
      items?.some(
        (item) =>
          item.content.trim().length > 0 ||
          Boolean(item.mediaUrl?.trim()) ||
          Boolean(item.driveFiles?.length),
      ),
    );

    if (!hasAnyContent) {
      setFormError({
        target: 'workspace',
        message: 'Add content or media to at least one post before saving a draft.',
      });
      return;
    }

    const parsed = createDraftSchema.safeParse({
      title: generatedTitle?.trim() || undefined,
      platforms: selectedPlatforms,
      posts: postsToSave,
    });

    if (!parsed.success) {
      setFormError({
        target: 'workspace',
        message: parsed.error.issues[0]?.message ?? 'Invalid draft payload.',
      });
      return;
    }

    saveDraftMutation.mutate(parsed.data, {
      onSuccess: () => {
        setPublishNotice('Draft saved successfully');
      },
      onError: (err) => {
        pushApiError(err, 'drafts');
      },
    });
  };

  const handleGenerate = () => {
    setFormError(null);
    setPublishNotice(null);

    if (connectedPlatforms.length === 0) {
      setFormError({
        target: 'workspace',
        message: 'Connect at least one social platform in Integrations before generating AI posts.',
      });
      return;
    }

    if (selectedPlatforms.length === 0) {
      setFormError({
        target: 'workspace',
        message: 'Select at least one target social platform.',
      });
      return;
    }

    // Validate any platform that already has user-written draft content
    for (const platform of selectedPlatforms) {
      const posts = platformPosts[platform] ?? [];
      const hasAnyContent = posts.some((p) => p.content.trim().length > 0);
      if (!hasAnyContent) continue;

      const check = validatePlatformPosts(platform, posts);
      if (!check.valid) {
        const firstItemError = Object.values(check.itemErrors)[0];
        setFormError({
          target: 'workspace',
          message:
            check.listError ??
            firstItemError?.content ??
            firstItemError?.mediaUrl ??
            firstItemError?.scheduledAt ??
            `Please fix validation issues in your ${PLATFORM_POST_RULES[platform].label} post(s).`,
        });
        return;
      }
    }

    const filledSections = selectedPlatforms
      .map((platform) => {
        const filled = (platformPosts[platform] ?? []).filter((p) => p.content.trim().length > 0);
        if (filled.length === 0) return null;
        const label = PLATFORM_POST_RULES[platform].label;
        const postsText = filled.map((p, idx) => `(${idx + 1}) ${p.content.trim()}`).join('\n');
        return `[${label}]\n${postsText}`;
      })
      .filter((section): section is string => Boolean(section));

    const instructions = customInstructions.trim();
    if (!instructions) {
      setFormError({
        target: 'instructions',
        message: 'Please enter your prompt / custom instructions before generating.',
      });
      return;
    }

    const baseContent = filledSections.length > 0 ? filledSections.join('\n\n') : undefined;

    const aggregatedMediaUrls = Array.from(
      new Set(
        selectedPlatforms.flatMap((platform) =>
          (platformPosts[platform] ?? [])
            .map((p) => p.mediaUrl?.trim() ?? '')
            .filter((url) => url.length > 0),
        ),
      ),
    ).slice(0, 10);

    const aggregatedDriveFileIds = Array.from(
      new Set(
        selectedPlatforms.flatMap((platform) =>
          (platformPosts[platform] ?? [])
            .flatMap((p) => p.driveFiles ?? [])
            .map((file) => file.id)
            .filter((id) => id.length > 0),
        ),
      ),
    ).slice(0, 10);

    const parsed = aiGenerationSchema.safeParse({
      base_content: baseContent,
      platforms: selectedPlatforms,
      language,
      custom_instructions: instructions,
      media_urls: aggregatedMediaUrls.length > 0 ? aggregatedMediaUrls : undefined,
      drive_file_ids: aggregatedDriveFileIds.length > 0 ? aggregatedDriveFileIds : undefined,
      tone_dna:
        toneDna.sample_text?.trim() ||
        toneDna.reference_urls?.length ||
        toneDna.screenshot_urls?.length ||
        toneDna.drive_file_ids?.length
          ? toneDna
          : undefined,
      timezone,
    });

    if (!parsed.success) {
      setFormError({
        target: 'instructions',
        message: parsed.error.issues[0]?.message ?? 'Please check your input fields.',
      });
      return;
    }

    mutate(parsed.data);
  };

  const hasAnyInput =
    customInstructions.trim().length > 0 ||
    selectedPlatforms.some((platform) =>
      (platformPosts[platform] ?? []).some((p) => p.content.trim().length > 0),
    );
  const canGenerate = selectedPlatforms.length > 0 && hasAnyInput;

  return (
    <div className="flex flex-col w-full h-full min-h-0">
      <AiStudioHeader
        selectedPlatformsCount={selectedPlatforms.length}
        timezone={timezone}
        isGenerating={isPending}
        isPublishing={publishPostsMutation.isPending}
        apiErrors={apiErrors}
        onDismissApiError={(id) => setApiErrors((prev) => prev.filter((item) => item.id !== id))}
        onClearApiErrors={() => setApiErrors([])}
        onCancelGeneration={cancel}
        onPost={handlePublishPosts}
        onSaveDraft={handleSaveDraft}
        onReset={handleReset}
      />

      <div className="flex-1 min-h-0 w-full p-2.5 md:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0 items-stretch">
          <div className="lg:col-span-7 flex flex-col gap-4 min-h-0">
            <div className="lg:h-[calc(100%-150px-1rem)] min-h-0">
              <PostComposerSection
                selectedPlatforms={selectedPlatforms}
                connectedPlatforms={connectedPlatforms}
                isLoadingAccounts={isLoadingAccounts}
                onTogglePlatform={handleTogglePlatform}
                platformPosts={platformPosts}
                onSavePlatformPosts={handleSavePlatformPosts}
                platformSchedules={platformSchedules}
                generatedTitle={generatedTitle}
                failedPlatforms={apiErrors
                  .map((e) => e.source)
                  .filter((s): s is AITargetPlatform =>
                    ['twitter', 'linkedin', 'instagram', 'youtube'].includes(s),
                  )}
                isGenerating={isPending}
                validationError={formError?.target === 'workspace' ? formError.message : null}
                publishNotice={publishNotice}
              />
            </div>

            <ToneDnaCard
              toneDna={toneDna}
              onToneDnaChange={setToneDna}
              driveFiles={toneDnaDriveFiles}
              onDriveFilesChange={setToneDnaDriveFiles}
              isGenerating={isPending}
            />
          </div>

          <div className="lg:col-span-5 h-full min-h-0">
            <AiConversationSection
              language={language}
              onLanguageChange={setLanguage}
              customInstructions={customInstructions}
              onCustomInstructionsChange={(val) => {
                setCustomInstructions(val);
                if (formError?.target === 'instructions') setFormError(null);
              }}
              onGenerate={handleGenerate}
              isGenerating={isPending}
              canGenerate={canGenerate}
              instructionsError={formError?.target === 'instructions' ? formError.message : null}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
