'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useGenerateAiContentMutation } from '../hooks';
import {
  createDraftSchema,
  useSaveDraftMutation,
  useUpdateDraftMutation,
  type AiStudioContext,
} from '@/modular/drafts';
import { publishPostsSchema, usePublishPostsMutation } from '@/modular/posts';
import {
  useDeletePostMutation,
  usePostDetailQuery,
  useUpdatePostMutation,
} from '@/modular/calendar';
import { useAuthStore } from '@/modular/account';
import { getWorkspacePreferences } from '@/modular/settings';
import { useSocialAccountsQuery } from '@/modular/integrations';
import {
  parseAiStudioDriveParams,
  parseAiStudioDrivePlatform,
} from '@/modular/drive/utils/ai-studio-link.util';
import { stripHtmlToText } from '@/components/ui/rich-text-editor';
import { consumeAnalyticsHandoff } from '@/lib/analytics-handoff';
import { parseStudioApiError, type StudioApiError } from '../utils/ai-studio-error.util';
import {
  clearAiStudioDraft,
  loadOrResetAiStudioDraft,
  saveAiStudioDraft,
} from '../utils/ai-studio-storage.util';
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
import { StudioCelebrationDialog, type StudioCelebrationState } from './StudioCelebrationDialog';
import { StudioProcessDialog, type StudioProcessState } from './StudioProcessDialog';
import { AiPipelineDialog, type AiPipelineState } from './AiPipelineDialog';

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
  const router = useRouter();
  const searchParams = useSearchParams();
  const postIdParam = searchParams.get('postId');
  const driveFileIdParam = searchParams.get('driveFileId');
  const hydratedPostIdRef = React.useRef<string | null>(null);
  const restoredForUserRef = React.useRef<string | null>(null);
  const driveAttachmentAppliedRef = React.useRef<string | null>(null);
  const userId = useAuthStore((state) => state.user?.id);

  const [editingContext, setEditingContext] = React.useState<{
    postId: string;
    draftGroupId: string;
    status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED';
  } | null>(null);

  const postDetailQuery = usePostDetailQuery(postIdParam);

  const {
    data: socialAccounts = [],
    isLoading: isLoadingAccounts,
    isSuccess: hasLoadedAccounts,
  } = useSocialAccountsQuery();

  const connectedPlatforms = React.useMemo<AITargetPlatform[]>(() => {
    const set = new Set<AITargetPlatform>();
    for (const acc of socialAccounts) {
      const mapped = PROVIDER_TO_AI_PLATFORM[acc.provider];
      if (mapped && mapped !== 'twitter') set.add(mapped);
    }
    return Array.from(set);
  }, [socialAccounts]);

  const [selectedPlatforms, setSelectedPlatforms] = React.useState<AITargetPlatform[]>([]);

  React.useEffect(() => {
    if (!hasLoadedAccounts || postIdParam) return;
    setSelectedPlatforms((prev) => prev.filter((p) => connectedPlatforms.includes(p)));
  }, [hasLoadedAccounts, connectedPlatforms, postIdParam]);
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
  const [celebration, setCelebration] = React.useState<StudioCelebrationState | null>(null);
  const [pipelineState, setPipelineState] = React.useState<AiPipelineState | null>(null);
  const [processState, setProcessState] = React.useState<StudioProcessState | null>(null);

  // Restore persisted AI Studio draft when navigating back via client-side routing;
  // clears stale draft on full page refresh or when userId changes.
  React.useEffect(() => {
    if (!userId) return;
    if (restoredForUserRef.current !== userId) {
      restoredForUserRef.current = userId;
      if (!postIdParam) {
        const prefs = getWorkspacePreferences(userId);
        const saved = loadOrResetAiStudioDraft(userId);
        if (saved) {
          setSelectedPlatforms(saved.selectedPlatforms ?? []);
          setPlatformPosts(saved.platformPosts);
          setPlatformSchedules(saved.platformSchedules ?? saved.platformSchedulesFull ?? {});
          setGeneratedTitle(saved.generatedTitle ?? saved.masterTitle ?? null);
          setLanguage(saved.language ?? prefs.defaultLanguage);
          setCustomInstructions(saved.customInstructions ?? '');
          setToneDna(saved.toneDna ?? {});
          setToneDnaDriveFiles(saved.toneDnaDriveFilesFull ?? saved.toneDnaDriveFiles ?? []);
          setEditingContext(saved.editingContext ?? null);
        } else {
          setLanguage(prefs.defaultLanguage);
        }
      }
    }
  }, [userId, postIdParam]);

  // Apply a Dashboard Platform Report handoff ("Use in AI Studio"): remix a
  // top post for its own platform, repurpose it for another platform, or add
  // it to Tone DNA as a voice sample. Consumed exactly once from sessionStorage.
  const analyticsHandoffAppliedRef = React.useRef(false);
  React.useEffect(() => {
    if (!userId || !hasLoadedAccounts || analyticsHandoffAppliedRef.current) return;
    const handoff = consumeAnalyticsHandoff();
    if (!handoff) return;
    analyticsHandoffAppliedRef.current = true;

    const sourceLabel =
      PLATFORM_POST_RULES[handoff.sourcePlatform]?.label ?? handoff.sourcePlatform;
    const metricBits = [
      handoff.metrics.likes !== null ? `${handoff.metrics.likes.toLocaleString()} likes` : null,
      handoff.metrics.comments !== null
        ? `${handoff.metrics.comments.toLocaleString()} comments`
        : null,
      handoff.metrics.shares !== null ? `${handoff.metrics.shares.toLocaleString()} shares` : null,
      handoff.metrics.saves !== null ? `${handoff.metrics.saves.toLocaleString()} saves` : null,
      handoff.metrics.views !== null ? `${handoff.metrics.views.toLocaleString()} views` : null,
    ].filter(Boolean);
    const metricSummary = metricBits.length ? ` (${metricBits.join(', ')})` : '';

    const appendToneSample = () => {
      const sample = `--- ${sourceLabel} post${metricSummary} ---\n${handoff.content}`;
      setToneDna((prev) => ({
        ...prev,
        sample_text: prev.sample_text?.trim()
          ? `${prev.sample_text.trimEnd()}\n\n${sample}`
          : sample,
      }));
    };

    if (handoff.intent === 'tone-sample') {
      appendToneSample();
      setPublishNotice(
        `Added your top ${sourceLabel} post to Tone DNA as a voice sample. It will shape every generation until you remove it.`,
      );
      return;
    }

    const target = handoff.targetPlatform;
    const targetLabel = PLATFORM_POST_RULES[target]?.label ?? target;
    const sourceText = stripHtmlToText(handoff.content).trim() || handoff.content;

    setEditingContext(null);
    setPlatformPosts((prev) => {
      const list = prev[target] ?? [];
      const first = list[0] ?? { id: `${target}-1`, content: '', mediaUrl: '', scheduledAt: '' };
      return {
        ...prev,
        [target]: [{ ...first, content: sourceText }, ...list.slice(1)],
      };
    });
    setCustomInstructions(
      handoff.intent === 'remix'
        ? `Create a new ${targetLabel} post inspired by my top-performing ${sourceLabel} post${metricSummary}. Keep what worked (hook, structure, voice) and write a fresh variation on a similar theme — do not copy it verbatim.\n\nSource post:\n${sourceText}`
        : `Adapt my top-performing ${sourceLabel} post${metricSummary} into a new ${targetLabel} post. Preserve the core idea and voice, but rewrite it natively for the ${targetLabel} format and audience.\n\nSource post:\n${sourceText}`,
    );
    appendToneSample();

    if (connectedPlatforms.includes(target)) {
      setSelectedPlatforms([target]);
      setFormError(null);
      setPublishNotice(
        handoff.intent === 'remix'
          ? `Remixing your top ${sourceLabel} post for ${targetLabel} — source placed in the composer, press Generate for a fresh variation.`
          : `Repurposing your top ${sourceLabel} post for ${targetLabel} — source placed in the ${targetLabel} composer as reference.`,
      );
    } else {
      setFormError({
        target: 'workspace',
        message: `Loaded your top ${sourceLabel} post as a ${targetLabel} reference. Connect ${targetLabel} in Integrations to publish to it.`,
      });
    }
  }, [userId, hasLoadedAccounts, connectedPlatforms]);

  // Persist AI Studio draft state in localStorage across client-side route navigation
  React.useEffect(() => {
    if (!userId || restoredForUserRef.current !== userId) return;
    saveAiStudioDraft(userId, {
      selectedPlatforms,
      platformPosts,
      platformSchedules,
      generatedTitle,
      language,
      customInstructions,
      toneDna,
      toneDnaDriveFiles,
      editingContext,
      // New fields for full AI Studio state persistence (T0)
      masterTitle: generatedTitle,
      platformSchedulesFull: platformSchedules,
      toneDnaDriveFilesFull: toneDnaDriveFiles,
    });
  }, [
    userId,
    selectedPlatforms,
    platformPosts,
    platformSchedules,
    generatedTitle,
    language,
    customInstructions,
    toneDna,
    toneDnaDriveFiles,
    editingContext,
  ]);

  // Attach a media asset handed off from `/dashboard/assets?` via the
  // "Use in AI Studio" action. Waits for connected accounts so the asset lands
  // on a platform the user can actually publish to.
  React.useEffect(() => {
    if (!userId || !hasLoadedAccounts || !driveFileIdParam) return;
    if (driveAttachmentAppliedRef.current === driveFileIdParam) return;
    driveAttachmentAppliedRef.current = driveFileIdParam;

    const item = parseAiStudioDriveParams(searchParams);
    if (!item) return;

    // Explicit platform picked in Assets wins; otherwise first selected/connected.
    const target =
      parseAiStudioDrivePlatform(searchParams) ??
      selectedPlatforms[0] ??
      connectedPlatforms[0] ??
      'linkedin';
    const isConnected = connectedPlatforms.includes(target);

    setPlatformPosts((prev) => {
      const list = prev[target] ?? [];
      const first = list[0] ?? {
        id: `${target}-1`,
        content: '',
        mediaUrl: '',
        scheduledAt: '',
      };

      if ((first.driveFiles ?? []).some((file) => file.id === item.id)) {
        return prev;
      }

      return {
        ...prev,
        [target]: [{ ...first, driveFiles: [...(first.driveFiles ?? []), item] }, ...list.slice(1)],
      };
    });

    if (isConnected) {
      setSelectedPlatforms((prev) => (prev.includes(target) ? prev : [...prev, target]));
      setFormError(null);
      setPublishNotice(
        `${item.name} attached to ${PLATFORM_POST_RULES[target].label}. Add a prompt to generate around it.`,
      );
    } else {
      setFormError({
        target: 'workspace',
        message: `Attached ${item.name}. Connect ${PLATFORM_POST_RULES[target].label} in Integrations to publish this media.`,
      });
    }

    // Remove one-shot handoff params while preserving any postId hydration.
    const nextParams = new URLSearchParams(searchParams.toString());
    for (const key of [
      'driveFileId',
      'driveFileName',
      'driveFileMime',
      'driveFileCategory',
      'driveFileSize',
      'driveFileHasThumbnail',
      'driveFilePlatform',
    ]) {
      nextParams.delete(key);
    }
    const query = nextParams.toString();
    router.replace(`/dashboard/ai-studio${query ? `?${query}` : ''}`, { scroll: false });
  }, [
    userId,
    hasLoadedAccounts,
    driveFileIdParam,
    selectedPlatforms,
    connectedPlatforms,
    searchParams,
    router,
  ]);

  // Clear persisted draft on full browser page refresh / tab unload
  React.useEffect(() => {
    if (!userId) return;
    const handleBeforeUnload = () => {
      clearAiStudioDraft(userId);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [userId]);

  const pushApiError = React.useCallback((err: unknown, source: string) => {
    const parsed = parseStudioApiError(err, source);
    setApiErrors((prev) => [parsed, ...prev]);
  }, []);

  // Hydrate post/thread opened from /dashboard/calendar?postId=<id>
  React.useEffect(() => {
    const detail = postDetailQuery.data;
    if (!postIdParam || !detail || hydratedPostIdRef.current === postIdParam) return;

    hydratedPostIdRef.current = postIdParam;
    const grouped: PlatformPostsMap = createDefaultPlatformPosts();
    const platformsSet = new Set<AITargetPlatform>();

    for (const row of detail.threadPosts) {
      platformsSet.add(row.platform);
      const current =
        platformsSet.has(row.platform) && grouped[row.platform]?.[0]?.content === ''
          ? []
          : (grouped[row.platform] ?? []);

      const driveStubs: DriveMediaItem[] = (row.driveFileIds ?? []).map((fid) => ({
        id: fid,
        name: `Drive file (${fid.slice(0, 8)}...)`,
        mimeType: 'application/octet-stream',
        category: 'image',
        size: null,
        modifiedTime: null,
        hasThumbnail: false,
        thumbnailLink: null,
      }));

      current.push({
        id: row.id,
        content: row.content,
        mediaUrl: row.mediaUrls?.[0] ?? '',
        driveFiles: driveStubs,
        scheduledAt: row.publishAt ? isoToDatetimeLocal(row.publishAt) : '',
      });
      grouped[row.platform] = current;
    }

    const hydratedPlatforms = Array.from(platformsSet);
    setPlatformPosts(grouped);
    setSelectedPlatforms(hydratedPlatforms);
    setGeneratedTitle(detail.post.title || null);
    setEditingContext({
      postId: detail.post.id,
      draftGroupId: detail.post.threadGroupId ?? detail.post.id,
      status: detail.post.status,
    });

    // Restore AI Studio context from draft if available
    const aiContext = detail.post.ai_studio_context;
    if (aiContext) {
      setCustomInstructions(aiContext.custom_instructions ?? '');
      setToneDna(aiContext.tone_dna ?? {});
      setLanguage(aiContext.language ?? 'english');
      setGeneratedTitle(aiContext.master_title ?? null);
      setPlatformSchedules(aiContext.platform_schedules ?? {});
      setSelectedPlatforms(aiContext.selected_platforms ?? hydratedPlatforms);
      setToneDnaDriveFiles(aiContext.tone_dna_drive_files ?? []);
    }

    setFormError(null);
    setPublishNotice(
      detail.post.status === 'PUBLISHED'
        ? 'Loaded published post as editable template'
        : `Loaded ${detail.post.status.toLowerCase()} post for editing`,
    );
  }, [postIdParam, postDetailQuery.data]);

  React.useEffect(() => {
    if (postDetailQuery.error) {
      pushApiError(postDetailQuery.error, 'calendar');
    }
  }, [postDetailQuery.error, pushApiError]);

  const timezone = React.useMemo(() => {
    return getWorkspacePreferences(userId).defaultTimezone;
  }, [userId]);

  const {
    mutate,
    isPending,
    reset: resetMutation,
    cancel,
  } = useGenerateAiContentMutation({
    onError: (err) => {
      pushApiError(err, 'ai-content');
      setPipelineState((prev: AiPipelineState | null) =>
        prev?.open
          ? {
              ...prev,
              status: 'error',
              errorMessage:
                err instanceof Error
                  ? err.message
                  : 'The AI pipeline could not complete. Please try again.',
            }
          : prev,
      );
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
      setPipelineState((prev: AiPipelineState | null) =>
        prev?.open ? { ...prev, status: 'success' } : prev,
      );
    },
  });

  const handleTogglePlatform = (platform: AITargetPlatform) => {
    if (platform === 'twitter') return;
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
    hydratedPostIdRef.current = null;
    clearAiStudioDraft(userId);
    setEditingContext(null);
    if (postIdParam) {
      router.replace('/dashboard/ai-studio');
    }
    setSelectedPlatforms([]);
    setPlatformPosts(createDefaultPlatformPosts());
    setPlatformSchedules({});
    setGeneratedTitle(null);
    setLanguage(getWorkspacePreferences(userId).defaultLanguage);
    setCustomInstructions('');
    setToneDna({});
    setToneDnaDriveFiles([]);
    setFormError(null);
    setApiErrors([]);
    setPublishNotice(null);
    resetMutation();
  };

  const saveDraftMutation = useSaveDraftMutation();
  const updateDraftMutation = useUpdateDraftMutation();
  const updatePostMutation = useUpdatePostMutation();
  const deletePostMutation = useDeletePostMutation();
  const publishPostsMutation = usePublishPostsMutation();

  const handleDeletePost = () => {
    if (!editingContext?.postId || deletePostMutation.isPending) return;
    deletePostMutation.mutate(editingContext.postId, {
      onSuccess: () => {
        handleReset();
        setPublishNotice('Post deleted from database.');
      },
      onError: (err) => {
        pushApiError(err, 'posts');
      },
    });
  };

  const handlePublishPosts = () => {
    if (publishPostsMutation.isPending) return;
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

    setProcessState({
      open: true,
      kind: 'publish',
      status: 'running',
      title: 'Publishing post...',
      subtitle: 'Sending your content to the selected platforms.',
    });

    publishPostsMutation.mutate(parsed.data, {
      onSuccess: (res) => {
        // Sync persisted DB postId back into platformPosts for FAILED / SCHEDULED items
        // so subsequent retries reuse and update the existing DB record instead of creating duplicates.
        setPlatformPosts((prev) => {
          const next = { ...prev };
          const platformCursor: Partial<Record<AITargetPlatform, number>> = {};

          for (const result of res.results) {
            if (!result.postId || result.status === 'PUBLISHED') continue;
            const list = next[result.platform];
            if (!list || list.length === 0) continue;

            const startIdx = platformCursor[result.platform] ?? 0;
            const targetIdx = list.findIndex(
              (item, idx) =>
                idx >= startIdx &&
                (stripHtmlToText(item.content).length > 0 ||
                  Boolean(item.mediaUrl?.trim()) ||
                  Boolean(item.driveFiles?.length)),
            );

            if (targetIdx !== -1) {
              const updatedList = [...list];
              updatedList[targetIdx] = { ...updatedList[targetIdx], id: result.postId };
              next[result.platform] = updatedList;
              platformCursor[result.platform] = targetIdx + 1;
            }
          }

          return next;
        });

        const firstPersisted = res.results.find((r) => Boolean(r.postId));
        if (firstPersisted?.postId && !editingContext) {
          setEditingContext({
            postId: firstPersisted.postId,
            draftGroupId: res.threadGroupId,
            status:
              firstPersisted.status === 'PUBLISHED'
                ? 'PUBLISHED'
                : firstPersisted.status === 'SCHEDULED'
                  ? 'SCHEDULED'
                  : 'FAILED',
          });
        }

        const failedItems = res.results.filter((r) => r.status === 'FAILED');
        for (const failed of failedItems) {
          pushApiError(failed.error ?? 'Publishing failed.', failed.platform);
        }

        const parts: string[] = [];
        if (res.liveCount > 0) parts.push(`${res.liveCount} published live`);
        if (res.scheduledCount > 0) parts.push(`${res.scheduledCount} scheduled`);
        if (parts.length > 0) {
          setPublishNotice(parts.join(' • '));
          setProcessState({
            open: true,
            kind: 'publish',
            status: 'success',
            title: res.liveCount > 0 ? 'Published live!' : 'Scheduled successfully!',
            subtitle: parts.join(' • '),
          });
        } else {
          setProcessState({
            open: true,
            kind: 'publish',
            status: 'error',
            title: 'Publish did not complete',
            subtitle: 'No posts were published or scheduled. Check errors and try again.',
          });
        }
      },
      onError: (err) => {
        pushApiError(err, 'posts');
        setProcessState({
          open: true,
          kind: 'publish',
          status: 'error',
          title: 'Publish failed',
          subtitle:
            err instanceof Error ? err.message : 'Could not publish posts. Please try again.',
        });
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
      // Convert local datetime-local values to ISO UTC (same as publish path).
      // Sending the raw local string made the server parse it in ITS timezone,
      // shifting the stored date (wrong day, and wrong year at Jan 1 boundary).
      postsToSave[platform] = (platformPosts[platform] ?? []).map((item) => ({
        ...item,
        scheduledAt: item.scheduledAt?.trim()
          ? new Date(item.scheduledAt.trim()).toISOString()
          : item.scheduledAt,
      }));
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

    // Build AI Studio context for full state persistence
    const aiStudioContext: AiStudioContext = {
      custom_instructions: customInstructions,
      tone_dna: toneDna,
      language,
      master_title: generatedTitle ?? null,
      platform_schedules: platformSchedules as Partial<
        Record<string, PlatformScheduleRecommendation>
      >,
      selected_platforms: selectedPlatforms,
      tone_dna_drive_files: toneDnaDriveFiles,
    };

    const parsed = createDraftSchema.safeParse({
      title: generatedTitle?.trim() || undefined,
      platforms: selectedPlatforms,
      posts: postsToSave,
      ai_studio_context: aiStudioContext,
    });

    if (!parsed.success) {
      setFormError({
        target: 'workspace',
        message: parsed.error.issues[0]?.message ?? 'Invalid draft payload.',
      });
      return;
    }

    // Cast ai_studio_context to ensure platform_schedules type compatibility
    const payloadWithContext = {
      ...parsed.data,
      ai_studio_context: parsed.data.ai_studio_context
        ? {
            ...parsed.data.ai_studio_context,
            platform_schedules: parsed.data.ai_studio_context.platform_schedules as Partial<
              Record<string, PlatformScheduleRecommendation>
            >,
          }
        : undefined,
    };

    if (editingContext?.status === 'DRAFT') {
      setProcessState({
        open: true,
        kind: 'draft',
        status: 'running',
        title: 'Saving draft...',
        subtitle: 'Updating your draft and AI Studio context.',
      });
      updateDraftMutation.mutate(
        { id: editingContext.draftGroupId, payload: payloadWithContext },
        {
          onSuccess: () => {
            setPublishNotice('Draft updated successfully');
            setProcessState({
              open: true,
              kind: 'draft',
              status: 'success',
              title: 'Draft updated!',
              subtitle: 'Your post changes have been saved to your drafts.',
            });
          },
          onError: (err) => {
            pushApiError(err, 'drafts');
            setProcessState({
              open: true,
              kind: 'draft',
              status: 'error',
              title: 'Draft save failed',
              subtitle:
                err instanceof Error
                  ? err.message
                  : 'Could not update the draft. Please try again.',
            });
          },
        },
      );
      return;
    }

    if (editingContext?.status === 'SCHEDULED' || editingContext?.status === 'FAILED') {
      const targetPlatform = selectedPlatforms[0];
      const targetItem = (platformPosts[targetPlatform] ?? [])[0];
      if (targetItem) {
        setProcessState({
          open: true,
          kind: 'draft',
          status: 'running',
          title: 'Saving changes...',
          subtitle: 'Updating your scheduled post content and timing.',
        });
        updatePostMutation.mutate(
          {
            postId: editingContext.postId,
            payload: {
              title: generatedTitle?.trim() || undefined,
              content: targetItem.content,
              mediaUrl: targetItem.mediaUrl?.trim() ?? '',
              driveFileIds: targetItem.driveFiles?.map((f) => f.id) ?? [],
              scheduledAt: targetItem.scheduledAt?.trim()
                ? new Date(targetItem.scheduledAt.trim()).toISOString()
                : '',
            },
          },
          {
            onSuccess: (updated) => {
              setEditingContext((prev) => (prev ? { ...prev, status: updated.status } : prev));
              setPublishNotice('Post updated successfully');
              setProcessState({
                open: true,
                kind: 'draft',
                status: 'success',
                title: 'Post updated!',
                subtitle: 'Your post schedule and content have been updated.',
              });
            },
            onError: (err) => {
              pushApiError(err, 'posts');
              setProcessState({
                open: true,
                kind: 'draft',
                status: 'error',
                title: 'Update failed',
                subtitle:
                  err instanceof Error
                    ? err.message
                    : 'Could not update the post. Please try again.',
              });
            },
          },
        );
        return;
      }
    }

    setProcessState({
      open: true,
      kind: 'draft',
      status: 'running',
      title: 'Saving draft...',
      subtitle: 'Storing your post content and AI Studio context safely.',
    });

    saveDraftMutation.mutate(payloadWithContext, {
      onSuccess: () => {
        setPublishNotice('Draft saved successfully');
        setProcessState({
          open: true,
          kind: 'draft',
          status: 'success',
          title: 'Saved as draft!',
          subtitle: 'Your post and threads are safely stored in your drafts.',
        });
      },
      onError: (err) => {
        pushApiError(err, 'drafts');
        setProcessState({
          open: true,
          kind: 'draft',
          status: 'error',
          title: 'Draft save failed',
          subtitle:
            err instanceof Error ? err.message : 'Could not save the draft. Please try again.',
        });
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

    setPipelineState({
      open: true,
      status: 'running',
    });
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
        saveLabel={
          editingContext?.status === 'DRAFT'
            ? 'Update Draft'
            : editingContext?.status === 'SCHEDULED' || editingContext?.status === 'FAILED'
              ? 'Update Post'
              : 'Save Draft'
        }
        apiErrors={apiErrors}
        onDismissApiError={(id) => setApiErrors((prev) => prev.filter((item) => item.id !== id))}
        onClearApiErrors={() => setApiErrors([])}
        onCancelGeneration={() => {
          cancel();
          setPipelineState(null);
        }}
        onPost={handlePublishPosts}
        onSaveDraft={handleSaveDraft}
        onReset={handleReset}
        canDeletePost={Boolean(editingContext?.postId)}
        isDeletingPost={deletePostMutation.isPending}
        onDeletePost={handleDeletePost}
      />

      <div className="flex-1 min-h-0 w-full p-2.5 md:p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-0 items-stretch">
          <div className="lg:col-span-7 flex flex-col gap-4 min-h-0">
            <div className="lg:h-[calc(100%-290px-1rem)] min-h-0">
              <PostComposerSection
                selectedPlatforms={selectedPlatforms}
                connectedPlatforms={connectedPlatforms}
                isLoadingAccounts={isLoadingAccounts}
                onTogglePlatform={handleTogglePlatform}
                platformPosts={platformPosts}
                onSavePlatformPosts={handleSavePlatformPosts}
                platformSchedules={platformSchedules}
                generatedTitle={generatedTitle}
                onGeneratedTitleChange={setGeneratedTitle}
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
              userId={userId}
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

      <AiPipelineDialog state={pipelineState} onClose={() => setPipelineState(null)} />
      <StudioProcessDialog state={processState} onClose={() => setProcessState(null)} />
      <StudioCelebrationDialog state={celebration} onClose={() => setCelebration(null)} />
    </div>
  );
}
