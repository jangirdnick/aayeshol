'use client';

import * as React from 'react';
import {
  AlertCircle,
  CalendarClock,
  HardDrive,
  ImagePlus,
  Link2,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { DriveAttachmentStrip, DriveMediaPickerDialog, type DriveMediaItem } from '@/modular/drive';
import {
  PLATFORM_POST_RULES,
  createPlatformPostItemSchema,
  validatePlatformPosts,
} from '../schemas/ai-studio.schema';
import type { AITargetPlatform, PlatformPostItem, PlatformPostItemError } from '../types';

interface PlatformPostDialogProps {
  platform: AITargetPlatform | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPosts: PlatformPostItem[];
  onSave: (platform: AITargetPlatform, posts: PlatformPostItem[]) => void;
}

const PLATFORM_BRAND_MAP: Record<AITargetPlatform, SupportedPlatformId> = {
  twitter: 'X_TWITTER',
  linkedin: 'LINKEDIN',
  instagram: 'INSTAGRAM',
  youtube: 'YOUTUBE',
};

const PLATFORM_TEXTAREA_HEIGHT: Record<AITargetPlatform, string> = {
  twitter: 'min-h-[200px]',
  linkedin: 'min-h-[400px]',
  instagram: 'min-h-[280px]',
  youtube: 'min-h-[420px]',
};

function createEmptyPost(): PlatformPostItem {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return { id, content: '', mediaUrl: '', driveFiles: [], scheduledAt: '' };
}

export function PlatformPostDialog({
  platform,
  open,
  onOpenChange,
  initialPosts,
  onSave,
}: PlatformPostDialogProps) {
  const [draftPosts, setDraftPosts] = React.useState<PlatformPostItem[]>([]);
  const [itemErrors, setItemErrors] = React.useState<Record<string, PlatformPostItemError>>({});
  const [listError, setListError] = React.useState<string | undefined>();
  const [hasAttemptedSave, setHasAttemptedSave] = React.useState(false);
  const [drivePickerPostId, setDrivePickerPostId] = React.useState<string | null>(null);
  const [activeUrlPostIds, setActiveUrlPostIds] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    if (open && platform) {
      setDraftPosts(
        initialPosts.length > 0 ? initialPosts.map((item) => ({ ...item })) : [createEmptyPost()],
      );
      setItemErrors({});
      setListError(undefined);
      setHasAttemptedSave(false);
      setActiveUrlPostIds({});
    }
  }, [open, platform, initialPosts]);

  if (!platform) return null;

  const rule = PLATFORM_POST_RULES[platform];

  const revalidateSingleItem = (post: PlatformPostItem) => {
    if (!hasAttemptedSave) return;
    const itemSchema = createPlatformPostItemSchema(platform);
    const parsed = itemSchema.safeParse(post);

    setItemErrors((prev) => {
      const next = { ...prev };
      if (parsed.success) {
        delete next[post.id];
      } else {
        const nextErr: PlatformPostItemError = {};
        for (const issue of parsed.error.issues) {
          const field = issue.path[0];
          if (field === 'content' && !nextErr.content) nextErr.content = issue.message;
          if (field === 'mediaUrl' && !nextErr.mediaUrl) nextErr.mediaUrl = issue.message;
          if (field === 'scheduledAt' && !nextErr.scheduledAt) nextErr.scheduledAt = issue.message;
        }
        next[post.id] = nextErr;
      }
      return next;
    });
  };

  const handleIncrementCount = () => {
    if (draftPosts.length >= rule.maxPosts) return;
    setDraftPosts((prev) => [...prev, createEmptyPost()]);
    setListError(undefined);
  };

  const handleDecrementCount = () => {
    if (draftPosts.length <= 1) return;
    const removed = draftPosts[draftPosts.length - 1];
    setDraftPosts((prev) => prev.slice(0, -1));
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[removed.id];
      return next;
    });
    setListError(undefined);
  };

  const handleRemovePost = (id: string) => {
    if (draftPosts.length <= 1) return;
    setDraftPosts((prev) => prev.filter((item) => item.id !== id));
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleUpdatePost = (id: string, patch: Partial<PlatformPostItem>) => {
    setDraftPosts((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        revalidateSingleItem(updated);
        return updated;
      }),
    );
  };

  const handleSave = () => {
    setHasAttemptedSave(true);
    const validation = validatePlatformPosts(platform, draftPosts);

    if (!validation.valid) {
      setItemErrors(validation.itemErrors);
      setListError(validation.listError);
      return;
    }

    onSave(
      platform,
      draftPosts.map((item) => ({
        id: item.id,
        content: item.content.trim(),
        mediaUrl: item.mediaUrl?.trim() || undefined,
        driveFiles: item.driveFiles && item.driveFiles.length > 0 ? item.driveFiles : undefined,
        scheduledAt: item.scheduledAt?.trim() || undefined,
      })),
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl max-h-[90vh] h-full flex flex-col rounded-xl p-0 overflow-hidden">
        <DialogHeader className="border-b border-border/70 px-6 py-4 pr-12 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PlatformBrandIcon
                platform={PLATFORM_BRAND_MAP[platform]}
                className="size-9 rounded-lg"
              />
              <div className="flex flex-col gap-0.5 min-w-0">
                <DialogTitle className="text-base font-semibold truncate">
                  {rule.label} Posts
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Max {rule.maxChars.toLocaleString()} chars per {rule.unitLabel.toLowerCase()} • Up
                  to {rule.maxPosts} {rule.unitLabel.toLowerCase()}s
                </DialogDescription>
              </div>
            </div>

            {/* Post Count Increment / Decrement Stepper */}
            <div className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/30 px-2 py-1 shrink-0">
              <span className="text-[11px] font-medium text-muted-foreground px-1">Count:</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleDecrementCount}
                disabled={draftPosts.length <= 1}
                aria-label="Decrease post count"
                className="size-6 p-0 rounded-md cursor-pointer"
              >
                <Minus className="size-3" />
              </Button>
              <span className="text-xs font-semibold text-foreground min-w-5 text-center">
                {draftPosts.length}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleIncrementCount}
                disabled={draftPosts.length >= rule.maxPosts}
                aria-label="Increase post count"
                className="size-6 p-0 rounded-md cursor-pointer"
              >
                <Plus className="size-3" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Independent Post Sections */}
        <div className="flex-1 overflow-y-auto px-6 py-4 grid grid-cols-2 gap-4">
          {listError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{listError}</span>
            </div>
          )}

          {draftPosts.map((post, index) => {
            const errors = itemErrors[post.id];
            const charCount = post.content.trim().length;
            const isOverLimit = charCount > rule.maxChars;

            return (
              <div
                key={post.id}
                className={cn(
                  'h-fit flex flex-col gap-3 rounded-lg border bg-background/50 p-4 transition-colors',
                  errors?.content || errors?.mediaUrl
                    ? 'border-destructive/60'
                    : 'border-border/80',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="rounded-full text-[11px] border-border/70">
                      {rule.unitLabel} #{index + 1}
                    </Badge>
                    <span
                      className={cn(
                        'text-[11px] font-medium',
                        isOverLimit ? 'text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {charCount.toLocaleString()} / {rule.maxChars.toLocaleString()}
                    </span>
                  </div>

                  {draftPosts.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemovePost(post.id)}
                      aria-label={`Remove ${rule.unitLabel} ${index + 1}`}
                      className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive gap-1 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                      <span>Remove</span>
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <textarea
                    value={post.content}
                    onChange={(e) => handleUpdatePost(post.id, { content: e.target.value })}
                    aria-invalid={Boolean(errors?.content)}
                    placeholder={`Write ${rule.label} ${rule.unitLabel.toLowerCase()} #${index + 1}...`}
                    className={cn(
                      'w-full resize-y rounded-lg border border-input bg-background/70 p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      PLATFORM_TEXTAREA_HEIGHT[platform],
                      errors?.content && 'border-destructive focus-visible:ring-destructive',
                    )}
                  />
                  {errors?.content && (
                    <p className="text-xs text-destructive" role="alert">
                      {errors.content}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                      <div className="relative">
                        <CalendarClock className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <Input
                          type="datetime-local"
                          value={post.scheduledAt ?? ''}
                          onChange={(e) =>
                            handleUpdatePost(post.id, { scheduledAt: e.target.value })
                          }
                          aria-label={`Schedule time for ${rule.unitLabel} ${index + 1}`}
                          aria-invalid={Boolean(errors?.scheduledAt)}
                          title="Optional schedule time (leave empty for AI 24/7 peak)"
                          className={cn(
                            'pl-8 h-8 text-xs bg-background/70',
                            errors?.scheduledAt &&
                              'border-destructive focus-visible:ring-destructive',
                          )}
                        />
                      </div>
                      {errors?.scheduledAt && (
                        <p className="text-xs text-destructive" role="alert">
                          {errors.scheduledAt}
                        </p>
                      )}
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            type="button"
                            variant={
                              post.driveFiles?.length || post.mediaUrl?.trim()
                                ? 'secondary'
                                : 'outline'
                            }
                            size="sm"
                            aria-label={`Attach media to ${rule.unitLabel} ${index + 1}`}
                            title="Attach media via URL or Google Drive"
                            className="h-8 px-2.5 text-xs gap-1.5 shrink-0 cursor-pointer"
                          />
                        }
                      >
                        <ImagePlus className="size-3.5" />
                        <span>Media</span>
                        {(post.driveFiles?.length ?? 0) > 0 && (
                          <Badge
                            variant="outline"
                            className="h-4 px-1 text-[10px] rounded-full border-border/70"
                          >
                            {post.driveFiles?.length}
                          </Badge>
                        )}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" side="top" className="min-w-44">
                        <DropdownMenuItem
                          onClick={() => {
                            setActiveUrlPostIds((prev) => ({ ...prev, [post.id]: true }));
                          }}
                        >
                          <Link2 className="size-3.5" />
                          <span>Media URL</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            if (!post.mediaUrl?.trim()) {
                              setActiveUrlPostIds((prev) => ({ ...prev, [post.id]: false }));
                            }
                            setDrivePickerPostId(post.id);
                          }}
                        >
                          <HardDrive className="size-3.5" />
                          <span>Google Drive</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {(activeUrlPostIds[post.id] ||
                    Boolean(post.mediaUrl?.trim()) ||
                    Boolean(errors?.mediaUrl)) && (
                    <div className="flex flex-col gap-1.5">
                      <div className="relative flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <Link2 className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <Input
                            type="url"
                            value={post.mediaUrl ?? ''}
                            onChange={(e) =>
                              handleUpdatePost(post.id, { mediaUrl: e.target.value })
                            }
                            aria-invalid={Boolean(errors?.mediaUrl)}
                            placeholder="Paste media URL (https://...)"
                            className={cn(
                              'pl-8 pr-8 h-8 text-xs bg-background/70',
                              errors?.mediaUrl &&
                                'border-destructive focus-visible:ring-destructive',
                            )}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              handleUpdatePost(post.id, { mediaUrl: '' });
                              setActiveUrlPostIds((prev) => ({ ...prev, [post.id]: false }));
                            }}
                            aria-label="Clear media URL"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      </div>
                      {errors?.mediaUrl && (
                        <p className="text-xs text-destructive" role="alert">
                          {errors.mediaUrl}
                        </p>
                      )}
                    </div>
                  )}

                  <DriveAttachmentStrip
                    items={post.driveFiles ?? []}
                    onRemove={(fileId) =>
                      handleUpdatePost(post.id, {
                        driveFiles: (post.driveFiles ?? []).filter((f) => f.id !== fileId),
                      })
                    }
                  />
                </div>
              </div>
            );
          })}

          {/* {draftPosts.length < rule.maxPosts && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleIncrementCount}
              className="w-full h-9 border-dashed border-border/80 text-xs gap-1.5 cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>
                Add {rule.unitLabel} ({draftPosts.length}/{rule.maxPosts})
              </span>
            </Button>
          )} */}
        </div>

        <DialogFooter className="border-t border-border/70 px-6 py-3.5 mt-0 gap-2 shrink-0 bg-card">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="rounded-md text-xs cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            className="rounded-md text-xs font-semibold cursor-pointer"
          >
            Save {draftPosts.length} {rule.unitLabel}
            {draftPosts.length === 1 ? '' : 's'}
          </Button>
        </DialogFooter>
      </DialogContent>

      <DriveMediaPickerDialog
        open={Boolean(drivePickerPostId)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDrivePickerPostId(null);
        }}
        selectedItems={
          (drivePickerPostId
            ? draftPosts.find((p) => p.id === drivePickerPostId)?.driveFiles
            : undefined) ?? []
        }
        onConfirm={(items: DriveMediaItem[]) => {
          if (drivePickerPostId) {
            handleUpdatePost(drivePickerPostId, { driveFiles: items });
          }
        }}
        title="Attach Google Drive Media to Post"
        description="Selected Drive file IDs are retrieved temporarily by the backend for AI caption generation."
      />
    </Dialog>
  );
}
