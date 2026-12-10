'use client';

import * as React from 'react';
import { useGenerateAiContentMutation } from '../hooks';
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

export function AiStudioView() {
  const [selectedPlatforms, setSelectedPlatforms] = React.useState<AITargetPlatform[]>([
    'twitter',
    'linkedin',
  ]);
  const [platformPosts, setPlatformPosts] = React.useState<PlatformPostsMap>(
    createDefaultPlatformPosts,
  );
  const [platformSchedules, setPlatformSchedules] = React.useState<PlatformScheduleMap>({});
  const [generatedTitle, setGeneratedTitle] = React.useState<string | null>(null);
  const [language, setLanguage] = React.useState<AILanguage>('english');
  const [customInstructions, setCustomInstructions] = React.useState('');
  const [toneDna, setToneDna] = React.useState<ToneDnaInput>({});
  const [toneDnaDriveFiles, setToneDnaDriveFiles] = React.useState<DriveMediaItem[]>([]);
  const [validationError, setValidationError] = React.useState<string | null>(null);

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
    error,
    reset: resetMutation,
    cancel,
  } = useGenerateAiContentMutation({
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

      setValidationError(null);
    },
  });

  const handleTogglePlatform = (platform: AITargetPlatform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((item) => item !== platform) : [...prev, platform],
    );
    if (validationError) setValidationError(null);
  };

  const handleSavePlatformPosts = (platform: AITargetPlatform, posts: PlatformPostItem[]) => {
    setPlatformPosts((prev) => ({
      ...prev,
      [platform]: posts,
    }));
    if (validationError) setValidationError(null);
  };

  const handleReset = () => {
    setSelectedPlatforms(['twitter', 'linkedin']);
    setPlatformPosts(createDefaultPlatformPosts());
    setPlatformSchedules({});
    setGeneratedTitle(null);
    setLanguage('english');
    setCustomInstructions('');
    setToneDna({});
    setToneDnaDriveFiles([]);
    setValidationError(null);
    resetMutation();
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(
        'aayeshol:ai-studio:draft',
        JSON.stringify({
          selectedPlatforms,
          platformPosts,
          platformSchedules,
          generatedTitle,
          language,
          customInstructions,
          toneDna,
          savedAt: new Date().toISOString(),
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleGenerate = () => {
    setValidationError(null);

    if (selectedPlatforms.length === 0) {
      setValidationError('Select at least one target social platform.');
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
        const msg =
          check.listError ??
          firstItemError?.content ??
          firstItemError?.mediaUrl ??
          firstItemError?.scheduledAt ??
          `Please fix validation issues in your ${PLATFORM_POST_RULES[platform].label} post(s).`;
        setValidationError(msg);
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

    // Support both draft-first (platform cards) and prompt-first (custom instructions) workflows
    const baseContent =
      filledSections.length > 0 ? filledSections.join('\n\n') : customInstructions.trim();

    if (!baseContent) {
      setValidationError(
        'Write at least one platform post or enter your prompt instructions before generating.',
      );
      return;
    }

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
      custom_instructions: customInstructions || undefined,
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
      setValidationError(parsed.error.issues[0]?.message ?? 'Please check your input fields.');
      return;
    }

    mutate(parsed.data);
  };

  const activeError = validationError ?? (error instanceof Error ? error.message : null);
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
        onCancelGeneration={cancel}
        onPost={handleGenerate}
        onSaveDraft={handleSaveDraft}
        onReset={handleReset}
      />

      <div className="flex-1 min-h-0 w-full p-2.5 md:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0 items-stretch">
          <div className="lg:col-span-7 flex flex-col gap-4 min-h-0">
            <div className="lg:h-[calc(100%-150px-1rem)] min-h-0">
              <PostComposerSection
                selectedPlatforms={selectedPlatforms}
                onTogglePlatform={handleTogglePlatform}
                platformPosts={platformPosts}
                onSavePlatformPosts={handleSavePlatformPosts}
                platformSchedules={platformSchedules}
                generatedTitle={generatedTitle}
                isGenerating={isPending}
                validationError={validationError}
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
              onCustomInstructionsChange={setCustomInstructions}
              onGenerate={handleGenerate}
              isGenerating={isPending}
              canGenerate={canGenerate}
              errorMessage={activeError}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
