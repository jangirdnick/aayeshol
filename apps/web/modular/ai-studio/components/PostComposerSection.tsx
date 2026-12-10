'use client';

import * as React from 'react';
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
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
  onTogglePlatform: (platform: AITargetPlatform) => void;
  platformPosts: PlatformPostsMap;
  onSavePlatformPosts: (
    platform: AITargetPlatform,
    posts: PlatformPostsMap[AITargetPlatform],
  ) => void;
  platformSchedules?: PlatformScheduleMap;
  generatedTitle?: string | null;
  isGenerating: boolean;
  validationError?: string | null;
}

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
  onTogglePlatform,
  platformPosts,
  onSavePlatformPosts,
  platformSchedules,
  generatedTitle,
  isGenerating,
  validationError,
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
      <Card className="flex flex-col h-fit border-border/80 bg-card">
        <CardHeader className="border-b border-border/60 pb-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
                <PenLine className="size-4" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <CardTitle className="text-sm font-semibold">1. Post Workspace</CardTitle>
                <CardDescription className="text-xs truncate">
                  {generatedTitle ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <Sparkles className="size-3 shrink-0" />
                      <span className="truncate">{generatedTitle}</span>
                    </span>
                  ) : (
                    'Select target platforms and click any card to write multiple posts.'
                  )}
                </CardDescription>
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
                const isSelected = selectedPlatforms.includes(platform);

                return (
                  <button
                    key={platform}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => onTogglePlatform(platform)}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition-all cursor-pointer disabled:opacity-50',
                      isSelected
                        ? 'border-primary/60 bg-primary/10 shadow-xs'
                        : 'border-border/70 bg-muted/20 hover:border-border hover:bg-muted/40',
                    )}
                  >
                    <PlatformBrandIcon platform={meta.brandId} className="size-8 rounded-md" />
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="text-xs font-medium text-foreground truncate">
                        {meta.label}
                      </span>
                      <span className="text-[10px] text-muted-foreground truncate">
                        {meta.hint}
                      </span>
                    </div>
                    {isSelected && (
                      <div className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-2.5" />
                      </div>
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
              <span className="text-[11px] text-muted-foreground">
                Click a card to write or add posts
              </span>
            </div>

            {selectedPlatforms.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedPlatforms.map((platform) => {
                  const meta = PLATFORM_META[platform];
                  const rule = PLATFORM_POST_RULES[platform];
                  const posts = platformPosts[platform] ?? [];
                  const nonEmptyCount = posts.filter((p) => p.content.trim().length > 0).length;
                  const validation = validatePlatformPosts(platform, posts);
                  const firstPreview = posts.find((p) => p.content.trim().length > 0)?.content;
                  const aiSchedule = platformSchedules?.[platform];
                  const manualScheduledCount = posts.filter((p) =>
                    Boolean(p.scheduledAt?.trim()),
                  ).length;

                  return (
                    <button
                      key={platform}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setActiveDialogPlatform(platform)}
                      className={cn(
                        'group flex flex-col justify-between gap-3 rounded-lg border p-4 text-left transition-all cursor-pointer disabled:opacity-50',
                        validation.valid
                          ? 'border-emerald-500/35 bg-emerald-500/5 hover:border-emerald-500/60'
                          : 'border-border/80 bg-muted/20 hover:border-primary/50 hover:bg-muted/35',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlatformBrandIcon
                            platform={meta.brandId}
                            className="size-9 rounded-lg"
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold text-foreground truncate">
                              {meta.label}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {posts.length} {rule.unitLabel.toLowerCase()}
                              {posts.length === 1 ? '' : 's'} • max {rule.maxChars} chars
                            </span>
                          </div>
                        </div>

                        {validation.valid ? (
                          <Badge
                            variant="outline"
                            className="gap-1 rounded-full text-[10px] border-emerald-500/35 bg-emerald-500/10 text-emerald-400 shrink-0"
                          >
                            <CheckCircle2 className="size-3" />
                            <span>Ready</span>
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="rounded-full text-[10px] border-border/70 text-muted-foreground shrink-0"
                          >
                            {nonEmptyCount > 0 ? 'Needs review' : 'Empty'}
                          </Badge>
                        )}
                      </div>

                      <div className="rounded-md border border-border/60 bg-background/60 px-3 py-2.5 min-h-[58px] w-full">
                        {firstPreview ? (
                          <p className="text-xs text-foreground line-clamp-2 whitespace-pre-wrap">
                            {firstPreview}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">
                            Click to write {rule.label} {rule.unitLabel.toLowerCase()}s...
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 w-full text-[11px] text-muted-foreground">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="shrink-0">
                            {nonEmptyCount}/{posts.length} filled
                          </span>
                          {aiSchedule ? (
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
                          ) : manualScheduledCount > 0 ? (
                            <span className="inline-flex items-center gap-1 text-primary font-medium truncate">
                              <CalendarClock className="size-3 shrink-0" />
                              <span>{manualScheduledCount} scheduled</span>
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
          </div>
        </CardContent>

        <CardFooter className="border-t border-border/60 py-3 text-[11px] text-muted-foreground justify-between">
          <span>Each platform enforces its own Zod character &amp; post-count rules.</span>
          <span>Click card to edit</span>
        </CardFooter>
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
