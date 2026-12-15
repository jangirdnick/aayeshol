'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  FileText,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { stripHtmlToText } from '@/components/ui/rich-text-editor';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { PLATFORM_POST_RULES, validatePlatformPosts } from '../schemas/ai-studio.schema';
import {
  AI_TARGET_PLATFORMS,
  type AITargetPlatform,
  type PlatformPostsMap,
  type PlatformScheduleMap,
} from '../types';
import { PlatformPostDialog } from './PlatformPostDialog';

interface PostComposerSectionProps {
  selectedPlatforms: AITargetPlatform[];
  connectedPlatforms: AITargetPlatform[];
  isLoadingAccounts?: boolean;
  onTogglePlatform: (platform: AITargetPlatform) => void;
  platformPosts: PlatformPostsMap;
  onSavePlatformPosts: (
    platform: AITargetPlatform,
    posts: PlatformPostsMap[AITargetPlatform],
  ) => void;
  platformSchedules?: PlatformScheduleMap;
  generatedTitle?: string | null;
  onGeneratedTitleChange?: (title: string | null) => void;
  failedPlatforms?: AITargetPlatform[];
  isGenerating: boolean;
  validationError?: string | null;
  publishNotice?: string | null;
}

const PLATFORM_CARD_LAYOUT: Record<
  AITargetPlatform,
  {
    colSpan: string;
    cardClass: string;
    previewClass: string;
    badgeClass: string;
    lineClamp: string;
    formatLabel: string;
  }
> = {
  twitter: {
    colSpan: 'md:col-span-5',
    cardClass:
      'rounded-2xl border-foreground/20 bg-background/80 hover:border-foreground/40 hover:bg-foreground/[0.03]',
    previewClass: 'min-h-[60px] rounded-xl border-foreground/15',
    badgeClass: 'border-foreground/25 bg-foreground/10 text-foreground',
    lineClamp: 'line-clamp-2',
    formatLabel: 'Thread Card',
  },
  linkedin: {
    colSpan: 'md:col-span-7',
    cardClass:
      'rounded-xl border-[#0A66C2]/40 bg-[#0A66C2]/[0.04] hover:border-[#0A66C2]/65 hover:bg-[#0A66C2]/[0.07]',
    previewClass: 'min-h-[78px] rounded-md border-[#0A66C2]/25',
    badgeClass: 'border-[#0A66C2]/45 bg-[#0A66C2]/15 text-[#70B5F9]',
    lineClamp: 'line-clamp-3',
    formatLabel: 'B2B Editorial',
  },
  instagram: {
    colSpan: 'md:col-span-5',
    cardClass:
      'rounded-2xl border-[#E1306C]/35 bg-[#E1306C]/[0.04] hover:border-[#E1306C]/60 hover:bg-[#E1306C]/[0.07]',
    previewClass: 'min-h-[68px] rounded-lg border-[#E1306C]/25',
    badgeClass: 'border-[#E1306C]/45 bg-[#E1306C]/15 text-[#F472B6]',
    lineClamp: 'line-clamp-2',
    formatLabel: 'Visual Caption',
  },
  youtube: {
    colSpan: 'md:col-span-7',
    cardClass:
      'rounded-xl border-[#FF0000]/35 bg-[#FF0000]/[0.04] hover:border-[#FF0000]/60 hover:bg-[#FF0000]/[0.07]',
    previewClass: 'min-h-[78px] rounded-md border-[#FF0000]/25',
    badgeClass: 'border-[#FF0000]/45 bg-[#FF0000]/15 text-[#F87171]',
    lineClamp: 'line-clamp-3',
    formatLabel: 'Video & Chapters',
  },
};

const PLATFORM_META: Record<
  AITargetPlatform,
  { label: string; brandId: SupportedPlatformId; hint: string }
> = {
  twitter: { label: 'X / Twitter', brandId: 'X_TWITTER', hint: '1–5 tweet thread' },
  linkedin: { label: 'LinkedIn', brandId: 'LINKEDIN', hint: 'B2B deep dive' },
  instagram: { label: 'Instagram', brandId: 'INSTAGRAM', hint: 'Visual caption' },
  youtube: { label: 'YouTube', brandId: 'YOUTUBE', hint: 'Titles & chapters' },
};

export function PostComposerSection({
  selectedPlatforms,
  connectedPlatforms,
  isLoadingAccounts = false,
  onTogglePlatform,
  platformPosts,
  onSavePlatformPosts,
  platformSchedules,
  generatedTitle,
  onGeneratedTitleChange,
  failedPlatforms = [],
  isGenerating,
  validationError,
  publishNotice,
}: PostComposerSectionProps) {
  const [activeDialogPlatform, setActiveDialogPlatform] = React.useState<AITargetPlatform | null>(
    null,
  );

  const totalPostsCount = React.useMemo(
    () =>
      selectedPlatforms.reduce(
        (sum, platform) =>
          sum + (platformPosts[platform]?.filter((p) => p.content.trim()).length ?? 0),
        0,
      ),
    [selectedPlatforms, platformPosts],
  );

  return (
    <>
      <Card
        className={cn(
          'flex flex-col h-fit bg-card',
          validationError ? 'border-destructive/60' : 'border-border/80',
        )}
      >
        <CardHeader className="border-b border-border/60 pb-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                <PenLine className="size-4" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <CardTitle className="text-sm font-semibold">Post Workspace</CardTitle>
                {generatedTitle || onGeneratedTitleChange ? (
                  <CardDescription className="text-xs">
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <Sparkles className="size-3 shrink-0" />
                      {onGeneratedTitleChange ? (
                        <input
                          value={generatedTitle ?? ''}
                          onChange={(e) => onGeneratedTitleChange(e.target.value || null)}
                          maxLength={160}
                          aria-label="Master title (editable)"
                          title="Master title — edit before generating, saving, or publishing"
                          className="w-full min-w-0 bg-transparent font-medium text-emerald-600 dark:text-emerald-400 outline-none truncate placeholder:text-emerald-600/50 focus:ring-1 focus:ring-emerald-500/40 rounded px-0.5"
                          placeholder="Master title — type your own or let AI generate"
                        />
                      ) : (
                        <span className="truncate">{generatedTitle}</span>
                      )}
                    </span>
                  </CardDescription>
                ) : null}
              </div>
            </div>
            <Badge variant="outline" className="rounded-full text-[11px] border-border/70">
              {totalPostsCount} {totalPostsCount === 1 ? 'post' : 'posts'} ready
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-5 pt-5 flex-1">
          {/* Target Platforms Selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-foreground">Target Platforms</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {AI_TARGET_PLATFORMS.map((platform) => {
                const meta = PLATFORM_META[platform];
                const isComingSoon = platform === 'twitter';
                const isConnected = !isComingSoon && connectedPlatforms.includes(platform);
                const isSelected = isConnected && selectedPlatforms.includes(platform);

                return (
                  <button
                    key={platform}
                    type="button"
                    disabled={isGenerating || isLoadingAccounts || !isConnected || isComingSoon}
                    onClick={() => !isComingSoon && onTogglePlatform(platform)}
                    aria-pressed={isSelected}
                    title={
                      isComingSoon
                        ? 'X (Twitter) integration is coming soon'
                        : !isLoadingAccounts && !isConnected
                          ? `Connect ${meta.label} in Integrations first`
                          : undefined
                    }
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                      isSelected
                        ? 'border-foreground/50 bg-foreground/[0.06] shadow-xs'
                        : 'border-border/70 bg-muted/20 hover:border-border hover:bg-muted/40',
                    )}
                  >
                    <PlatformBrandIcon platform={meta.brandId} className="size-8 rounded-md" />
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="text-xs font-medium text-foreground truncate">
                        {meta.label}
                      </span>
                      <span className="text-[10px] text-muted-foreground truncate">
                        {isComingSoon
                          ? 'Coming Soon'
                          : !isLoadingAccounts && !isConnected
                            ? 'Not connected'
                            : meta.hint}
                      </span>
                    </div>
                    {isComingSoon ? (
                      <Badge
                        variant="outline"
                        className="rounded-full text-[9px] px-1.5 py-0 text-muted-foreground border-border/70 shrink-0"
                      >
                        Soon
                      </Badge>
                    ) : (
                      isSelected && (
                        <div className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check className="size-2.5" />
                        </div>
                      )
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Platform Post Cards */}
          <div className="flex flex-col gap-2.5 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground">Platform Post Cards</span>
            </div>

            {!isLoadingAccounts && connectedPlatforms.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/15 py-10 px-4 text-center">
                <p className="text-xs font-medium text-foreground">
                  No social platforms connected yet.
                </p>
                <p className="text-xs text-muted-foreground">
                  Connect at least one social account before generating AI posts or saving drafts.
                </p>
                <Link
                  href="/dashboard/integrations"
                  className="mt-1 inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                  Connect in Integrations
                </Link>
              </div>
            ) : selectedPlatforms.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                {selectedPlatforms.map((platform) => {
                  const meta = PLATFORM_META[platform];
                  const cardStyle = PLATFORM_CARD_LAYOUT[platform];
                  const rule = PLATFORM_POST_RULES[platform];
                  const posts = platformPosts[platform] ?? [];
                  const nonEmptyCount = posts.filter(
                    (p) => stripHtmlToText(p.content).length > 0,
                  ).length;
                  const mediaCount = posts.reduce(
                    (acc, p) => acc + (p.driveFiles?.length ?? 0) + (p.mediaUrl?.trim() ? 1 : 0),
                    0,
                  );
                  const validation = validatePlatformPosts(platform, posts);
                  const rawPreview = posts.find(
                    (p) => stripHtmlToText(p.content).length > 0,
                  )?.content;
                  const firstPreview = rawPreview ? stripHtmlToText(rawPreview) : undefined;
                  const aiSchedule = platformSchedules?.[platform];
                  const firstManualSchedule = posts.find((p) =>
                    Boolean(p.scheduledAt?.trim()),
                  )?.scheduledAt;
                  const manualScheduledCount = posts.filter((p) =>
                    Boolean(p.scheduledAt?.trim()),
                  ).length;
                  const hasPlatformError =
                    failedPlatforms.includes(platform) || (nonEmptyCount > 0 && !validation.valid);

                  return (
                    <button
                      key={platform}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setActiveDialogPlatform(platform)}
                      className={cn(
                        'group col-span-1 flex flex-col justify-between gap-3 rounded-xl border p-4 text-left transition-all duration-150 active:scale-[0.99] cursor-pointer disabled:opacity-50',
                        selectedPlatforms.length === 1 ? 'md:col-span-12' : cardStyle.colSpan,
                        hasPlatformError
                          ? 'border-destructive/65 bg-destructive/[0.06] hover:border-destructive'
                          : cardStyle.cardClass,
                      )}
                    >
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlatformBrandIcon
                            platform={meta.brandId}
                            className="size-9 rounded-lg shrink-0"
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold text-foreground truncate">
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-muted-foreground truncate">
                              {cardStyle.formatLabel} • {posts.length}{' '}
                              {rule.unitLabel.toLowerCase()}
                              {posts.length === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {mediaCount > 0 && (
                            <Badge
                              variant="outline"
                              className="rounded-full text-[10px] border-border/70 text-muted-foreground"
                            >
                              {mediaCount} media
                            </Badge>
                          )}
                          {hasPlatformError ? (
                            <Badge
                              variant="outline"
                              className="gap-1 rounded-full text-[10px] border-destructive/50 bg-destructive/15 text-destructive"
                            >
                              <AlertCircle className="size-3" />
                              <span>
                                {failedPlatforms.includes(platform) ? 'Failed' : 'Invalid'}
                              </span>
                            </Badge>
                          ) : validation.valid ? (
                            <Badge
                              variant="outline"
                              className="gap-1 rounded-full text-[10px] border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                            >
                              <CheckCircle2 className="size-3" />
                              <span>Ready</span>
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className={cn('rounded-full text-[10px]', cardStyle.badgeClass)}
                            >
                              Empty
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div
                        className={cn(
                          'border bg-background/65 px-3 py-2.5 w-full',
                          cardStyle.previewClass,
                        )}
                      >
                        {firstPreview ? (
                          <p
                            className={cn(
                              'text-xs text-foreground whitespace-pre-wrap',
                              cardStyle.lineClamp,
                            )}
                          >
                            {firstPreview}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">
                            Click to compose styled {rule.label} {rule.unitLabel.toLowerCase()}s...
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 w-full text-[11px] text-muted-foreground">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">
                            {nonEmptyCount}/{posts.length} filled
                          </span>
                          {manualScheduledCount > 0 && firstManualSchedule ? (
                            <span className="inline-flex items-center gap-1 text-primary font-medium truncate">
                              <CalendarClock className="size-3 shrink-0" />
                              <span className="truncate">
                                {new Date(firstManualSchedule).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                                {manualScheduledCount > 1 ? ` (+${manualScheduledCount - 1})` : ''}
                              </span>
                            </span>
                          ) : aiSchedule ? (
                            <span
                              title={aiSchedule.reason}
                              className="inline-flex items-center gap-1 text-emerald-400 font-medium truncate"
                            >
                              <CalendarClock className="size-3 shrink-0" />
                              <span className="truncate">{aiSchedule.display_time_local}</span>
                              {aiSchedule.thread_gap_minutes ? (
                                <span className="shrink-0">
                                  ({aiSchedule.thread_gap_minutes}m gap)
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                        <span className="font-medium text-primary group-hover:underline shrink-0">
                          Open Editor →
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/10 p-8 text-center flex-1">
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground mb-2.5">
                  <FileText className="size-5" />
                </div>
                <p className="text-xs font-medium text-foreground">No platform selected</p>
                <p className="text-[11px] text-muted-foreground mt-1 max-w-xs">
                  Select one or more platforms above to create platform-specific post cards.
                </p>
              </div>
            )}

            {validationError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertCircle className="size-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {publishNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400"
              >
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{publishNotice}</span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <PlatformPostDialog
        platform={activeDialogPlatform}
        open={Boolean(activeDialogPlatform)}
        onOpenChange={(open) => {
          if (!open) setActiveDialogPlatform(null);
        }}
        initialPosts={activeDialogPlatform ? platformPosts[activeDialogPlatform] : []}
        onSave={onSavePlatformPosts}
      />
    </>
  );
}
