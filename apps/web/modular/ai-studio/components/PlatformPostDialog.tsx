'use client';

import * as React from 'react';
import {
  AlertCircle,
  Bookmark,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Globe,
  HardDrive,
  Heart,
  ImagePlus,
  Link2,
  ExternalLink,
  MessageCircle,
  MessageSquare,
  Minus,
  Play,
  Plus,
  Repeat2,
  Send,
  ThumbsUp,
  Trash2,
  Video,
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
import { RichTextEditor, stripHtmlToText } from '@/components/ui/rich-text-editor';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import { useSocialAccountsQuery } from '@/modular/integrations';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { DriveMediaPickerDialog, DriveThumbnail, type DriveMediaItem } from '@/modular/drive';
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
  twitter: 'min-h-[120px]',
  linkedin: 'min-h-[260px]',
  instagram: 'min-h-[200px]',
  youtube: 'min-h-[280px]',
};

const PLATFORM_DIALOG_STYLE: Record<
  AITargetPlatform,
  {
    dialogWidth: string;
    cardClass: string;
    badgeClass: string;
    headerAccent: string;
    saveBtnClass: string;
    getListClass: (count: number) => string;
  }
> = {
  twitter: {
    dialogWidth: 'max-w-2xl',
    cardClass: 'rounded-2xl border-zinc-800 bg-[#000000]',
    badgeClass: 'border-zinc-700 bg-zinc-900 text-zinc-100',
    headerAccent: 'border-t border-t-[#1D9BF0]/20',
    saveBtnClass: 'bg-[#EFF3F4] text-[#0F1419] hover:bg-[#D7DBDC]',
    getListClass: () => 'flex flex-col max-w-xl mx-auto w-full',
  },
  linkedin: {
    dialogWidth: 'max-w-3xl',
    cardClass: 'rounded-xl border-[#38434F] bg-[#1B1F23]',
    badgeClass: 'border-[#0A66C2]/50 bg-[#0A66C2]/15 text-[#70B5F9]',
    headerAccent: 'border-t border-t-[#0A66C2]/20',
    saveBtnClass: 'bg-[#0A66C2] text-white hover:bg-[#004182]',
    getListClass: () => 'flex flex-col gap-4 max-w-2xl mx-auto w-full',
  },
  instagram: {
    dialogWidth: 'max-w-4xl',
    cardClass: 'rounded-2xl border-zinc-800 bg-[#121214]',
    badgeClass: 'border-[#E1306C]/45 bg-[#E1306C]/15 text-[#F472B6]',
    headerAccent: 'border-t border-t-[#E1306C]/20',
    saveBtnClass: 'bg-[#0095F6] text-white hover:bg-[#1877F2]',
    getListClass: () => 'flex flex-col gap-5 max-w-4xl mx-auto w-full',
  },
  youtube: {
    dialogWidth: 'max-w-5xl',
    cardClass: 'rounded-xl border-zinc-800 bg-[#0F0F0F]',
    badgeClass: 'border-[#FF0000]/45 bg-[#FF0000]/15 text-[#F87171]',
    headerAccent: 'border-t border-t-[#FF0000]/20',
    saveBtnClass: 'bg-[#FF0000] text-white hover:bg-[#CC0000]',
    getListClass: () => 'flex flex-col gap-5 max-w-4xl mx-auto w-full',
  },
};

type ResolvedMediaItem =
  { key: string; kind: 'drive'; file: DriveMediaItem } | { key: string; kind: 'url'; url: string };

function buildResolvedMedia(post: PlatformPostItem): ResolvedMediaItem[] {
  const items: ResolvedMediaItem[] = (post.driveFiles ?? []).map((file) => ({
    key: `drive-${file.id}`,
    kind: 'drive',
    file,
  }));
  const trimmedUrl = post.mediaUrl?.trim();
  if (trimmedUrl) {
    items.push({ key: `url-${trimmedUrl}`, kind: 'url', url: trimmedUrl });
  }
  return items;
}

function isDirectImageUrl(url: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(url) || url.startsWith('data:image/');
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function mediaItemIsVideo(item: ResolvedMediaItem): boolean {
  return item.kind === 'drive'
    ? item.file.category === 'video'
    : /\.(mp4|mov|webm|m4v)(\?|$)/i.test(item.url);
}

function MediaTile({
  item,
  onRemove,
  extraCount,
  showVideoBadge,
  onIntrinsicSize,
}: {
  item: ResolvedMediaItem;
  onRemove: () => void;
  extraCount?: number;
  showVideoBadge?: boolean;
  onIntrinsicSize?: (width: number, height: number) => void;
}) {
  const isVideo = mediaItemIsVideo(item);

  return (
    <div className="group relative h-full w-full overflow-hidden bg-zinc-950">
      {item.kind === 'drive' ? (
        <DriveThumbnail
          fileId={item.file.id}
          name={item.file.name}
          category={item.file.category}
          hasThumbnail={item.file.hasThumbnail}
          className="h-full w-full"
          onIntrinsicSize={onIntrinsicSize}
        />
      ) : isVideo ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-zinc-950 p-3 text-center">
          <Video className="size-6 text-muted-foreground" />
          <span className="text-[11px] text-muted-foreground truncate max-w-full">{item.url}</span>
        </div>
      ) : item.kind === 'url' && !isDirectImageUrl(item.url) ? (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-zinc-950 p-3 text-center"
          title={item.url}
        >
          <span className="flex size-9 items-center justify-center rounded-full bg-zinc-900 border border-zinc-800 text-orange-400">
            <Link2 className="size-4" />
          </span>
          <span className="text-[11px] font-semibold text-foreground/90">
            {hostnameOf(item.url) || 'Source post'}
          </span>
          <span className="max-w-full truncate text-[11px] text-muted-foreground">{item.url}</span>
          <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
            Open source post
            <ExternalLink className="size-3" />
          </span>
        </a>
      ) : (
        <img
          src={item.url}
          alt="Attached media"
          className="h-full w-full object-cover"
          onLoad={(e) =>
            onIntrinsicSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)
          }
        />
      )}

      {(isVideo || showVideoBadge) && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
          <div className="flex size-10 items-center justify-center rounded-full bg-black/70 text-white border border-white/20">
            <Play className="size-4 fill-current ml-0.5" />
          </div>
        </div>
      )}

      {extraCount && extraCount > 0 ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/60 text-lg font-bold text-white">
          +{extraCount}
        </div>
      ) : null}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label="Remove media"
        className="absolute right-2 top-2 z-10 flex size-6 items-center justify-center rounded-full bg-black/75 text-white/90 hover:bg-black hover:text-white border border-white/15 transition-opacity cursor-pointer"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function PlatformMediaCollage({
  platform,
  items,
  onRemoveItem,
}: {
  platform: 'twitter' | 'linkedin';
  items: ResolvedMediaItem[];
  onRemoveItem: (item: ResolvedMediaItem) => void;
}) {
  if (items.length === 0) return null;

  const visible = items.slice(0, 4);
  const overflow = items.length > 4 ? items.length - 4 : 0;

  if (platform === 'twitter') {
    const gridClass =
      visible.length === 1
        ? 'grid-cols-1 aspect-video max-h-72'
        : visible.length === 2
          ? 'grid-cols-2 aspect-[16/9]'
          : 'grid-cols-2 grid-rows-2 aspect-[16/9]';

    return (
      <div
        className={cn(
          'grid gap-0.5 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900',
          gridClass,
        )}
      >
        {visible.map((item, idx) => (
          <div
            key={item.key}
            className={cn(
              'relative overflow-hidden',
              visible.length === 3 && idx === 0 && 'row-span-2',
            )}
          >
            <MediaTile
              item={item}
              onRemove={() => onRemoveItem(item)}
              extraCount={idx === 3 ? overflow : undefined}
            />
          </div>
        ))}
      </div>
    );
  }

  // LinkedIn feed collage — single media uses LinkedIn's native feed ratio:
  // photos render at 1200x627 (1.91:1), videos at 16:9.
  if (visible.length === 1) {
    const singleIsVideo = mediaItemIsVideo(visible[0]);
    return (
      <div
        className={cn(
          'overflow-hidden rounded-lg border border-[#38434F] bg-zinc-950',
          singleIsVideo ? 'aspect-video' : 'aspect-[1200/627]',
        )}
      >
        <MediaTile item={visible[0]} onRemove={() => onRemoveItem(visible[0])} />
      </div>
    );
  }

  if (visible.length === 2) {
    return (
      <div className="grid grid-cols-2 gap-0.5 overflow-hidden rounded-lg border border-[#38434F] aspect-[16/10] bg-zinc-900">
        {visible.map((item) => (
          <MediaTile key={item.key} item={item} onRemove={() => onRemoveItem(item)} />
        ))}
      </div>
    );
  }

  const bottomItems = visible.slice(1, 4);
  return (
    <div className="flex flex-col gap-0.5 overflow-hidden rounded-lg border border-[#38434F] bg-zinc-900">
      <div className="aspect-[16/9] max-h-60 overflow-hidden">
        <MediaTile item={visible[0]} onRemove={() => onRemoveItem(visible[0])} />
      </div>
      <div
        className={cn(
          'grid gap-0.5 aspect-[21/9]',
          bottomItems.length === 2 ? 'grid-cols-2' : 'grid-cols-3',
        )}
      >
        {bottomItems.map((item, idx) => (
          <MediaTile
            key={item.key}
            item={item}
            onRemove={() => onRemoveItem(item)}
            extraCount={idx === bottomItems.length - 1 ? overflow : undefined}
          />
        ))}
      </div>
    </div>
  );
}

function InstagramMediaCarousel({
  items,
  onRemoveItem,
  onOpenDrive,
}: {
  items: ResolvedMediaItem[];
  onRemoveItem: (item: ResolvedMediaItem) => void;
  onOpenDrive: () => void;
}) {
  const [slideIndex, setSlideIndex] = React.useState(0);
  const safeIndex = items.length > 0 ? Math.min(slideIndex, items.length - 1) : 0;
  const activeItem = items[safeIndex];
  const [measuredRatio, setMeasuredRatio] = React.useState<number | null>(null);
  React.useEffect(() => {
    setMeasuredRatio(null);
  }, [activeItem?.key]);
  const activeIsVideo = activeItem ? mediaItemIsVideo(activeItem) : false;
  // Instagram-native framing: reels/videos fill a tall 9:16 stage, photos keep
  // their own intrinsic ratio (clamped to Instagram's 9:16–1.91:1 feed range).
  const rawRatio = activeIsVideo ? 9 / 16 : (measuredRatio ?? 4 / 5);
  const frameRatio = Math.min(Math.max(rawRatio, 9 / 16), 1.91);
  const frameLabel = activeIsVideo ? 'Reel \u00b7 9:16' : 'Photo';

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex size-12 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-muted-foreground">
          <ImagePlus className="size-5" />
        </div>
        <span className="text-xs text-muted-foreground">Attach photo or reel</span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenDrive}
            className="h-7 px-2.5 text-[11px] gap-1 cursor-pointer"
          >
            <HardDrive className="size-3" />
            <span>Drive</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled
            title="Media URL coming soon — use Google Drive"
            className="h-7 px-2.5 text-[11px] gap-1 opacity-60 cursor-not-allowed"
          >
            <Link2 className="size-3" />
            <span>URL · Soon</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black p-3">
      {activeItem && (
        <div
          className="relative mx-auto w-full overflow-hidden"
          style={{
            aspectRatio: String(frameRatio),
            maxWidth: `min(100%, calc(560px * ${frameRatio}))`,
          }}
        >
          <MediaTile
            item={activeItem}
            onRemove={() => onRemoveItem(activeItem)}
            onIntrinsicSize={(width, height) => {
              if (width > 0 && height > 0) setMeasuredRatio(width / height);
            }}
          />
          <span className="pointer-events-none absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white border border-white/15">
            {frameLabel}
          </span>
        </div>
      )}

      {items.length > 1 && (
        <>
          <div className="absolute left-3 top-2.5 z-10 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-medium text-white border border-white/15 tabular-nums">
            {safeIndex + 1} / {items.length}
          </div>
          <button
            type="button"
            onClick={() => setSlideIndex((prev) => (prev - 1 + items.length) % items.length)}
            aria-label="Previous media"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 flex size-7 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black border border-white/15 cursor-pointer"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setSlideIndex((prev) => (prev + 1) % items.length)}
            aria-label="Next media"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex size-7 items-center justify-center rounded-full bg-black/75 text-white hover:bg-black border border-white/15 cursor-pointer"
          >
            <ChevronRight className="size-4" />
          </button>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1">
            {items.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSlideIndex(idx)}
                aria-label={`View media ${idx + 1}`}
                className={cn(
                  'size-1.5 rounded-full transition-all cursor-pointer',
                  idx === safeIndex ? 'bg-white scale-125' : 'bg-white/40 hover:bg-white/70',
                )}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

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

  const prevOpenRef = React.useRef(false);
  const prevPlatformRef = React.useRef<AITargetPlatform | null>(null);

  React.useEffect(() => {
    const justOpened = open && (!prevOpenRef.current || prevPlatformRef.current !== platform);
    prevOpenRef.current = open;
    prevPlatformRef.current = platform;

    if (justOpened && platform) {
      setDraftPosts(
        initialPosts.length > 0 ? initialPosts.map((item) => ({ ...item })) : [createEmptyPost()],
      );
      setItemErrors({});
      setListError(undefined);
      setHasAttemptedSave(false);
      setActiveUrlPostIds({});
    }
  }, [open, platform, initialPosts]);

  const { data: socialAccounts = [] } = useSocialAccountsQuery();
  const connectedAccount = React.useMemo(
    () =>
      platform
        ? socialAccounts.find((acc) => acc.provider === PLATFORM_BRAND_MAP[platform])
        : undefined,
    [platform, socialAccounts],
  );

  const authorName =
    connectedAccount?.name || (platform ? PLATFORM_POST_RULES[platform].label : '');
  const authorHandle = connectedAccount?.name
    ? `@${connectedAccount.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`
    : `@${platform ?? 'account'}`;
  const authorAvatar = connectedAccount?.avatar ?? null;

  if (!platform) return null;

  const rule = PLATFORM_POST_RULES[platform];
  const dialogStyle = PLATFORM_DIALOG_STYLE[platform];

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
    setDraftPosts((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        revalidateSingleItem(updated);
        return updated;
      });
      onSave(platform, next);
      return next;
    });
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
      <DialogContent
        className={cn(
          'max-h-[90vh] h-full flex flex-col rounded-xl p-0 overflow-hidden bg-[#09090B] border-zinc-800',
          dialogStyle.headerAccent,
          dialogStyle.dialogWidth,
        )}
      >
        <DialogHeader className="border-b border-border/70 px-4 py-3 pr-10 shrink-0 sm:px-6 sm:py-4 sm:pr-12">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PlatformBrandIcon
                platform={PLATFORM_BRAND_MAP[platform]}
                className="size-9 rounded-lg"
              />
              <div className="flex flex-col gap-0.5 min-w-0">
                <DialogTitle className="text-base font-semibold truncate">{rule.label}</DialogTitle>
                <DialogDescription className="text-xs">
                  Max {rule.maxChars.toLocaleString()} chars • Up to {rule.maxPosts}{' '}
                  {rule.unitLabel.toLowerCase()}s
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

        {/* Scrollable Platform-Tailored Post Cards */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div className={dialogStyle.getListClass(draftPosts.length)}>
            {listError && (
              <div
                role="alert"
                className="col-span-full mb-3 flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertCircle className="size-4 shrink-0" />
                <span>{listError}</span>
              </div>
            )}

            {draftPosts.map((post, index) => {
              const errors = itemErrors[post.id];
              const charCount = stripHtmlToText(post.content).length;
              const isOverLimit = charCount > rule.maxChars;
              const hasNextTwitterThread = platform === 'twitter' && index < draftPosts.length - 1;
              const hasMedia = Boolean(post.driveFiles?.length || post.mediaUrl?.trim());
              const resolvedMedia = buildResolvedMedia(post);
              const handleRemoveResolvedMedia = (item: ResolvedMediaItem) => {
                if (item.kind === 'drive') {
                  handleUpdatePost(post.id, {
                    driveFiles: (post.driveFiles ?? []).filter((f) => f.id !== item.file.id),
                  });
                } else {
                  handleUpdatePost(post.id, { mediaUrl: '' });
                  setActiveUrlPostIds((prev) => ({ ...prev, [post.id]: false }));
                }
              };
              const showUrlInput =
                activeUrlPostIds[post.id] ||
                Boolean(post.mediaUrl?.trim()) ||
                Boolean(errors?.mediaUrl);

              const avatarNode = authorAvatar ? (
                <img
                  src={authorAvatar}
                  alt={authorName}
                  className="size-10 rounded-full object-cover border border-border/70 shrink-0"
                />
              ) : (
                <PlatformBrandIcon
                  platform={PLATFORM_BRAND_MAP[platform]}
                  className="size-10 rounded-full shrink-0"
                />
              );

              const mediaMenu = (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        type="button"
                        variant={hasMedia ? 'secondary' : 'outline'}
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
                    <DropdownMenuItem disabled className="opacity-60 cursor-not-allowed">
                      <Link2 className="size-3.5" />
                      <span>Media URL</span>
                      <Badge
                        variant="outline"
                        className="ml-auto h-4 px-1.5 text-[9px] rounded-full border-orange-500/45 bg-orange-500/10 text-orange-600 dark:text-orange-400"
                      >
                        Soon
                      </Badge>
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
              );

              const scheduleInput = (
                <div className="flex flex-col gap-1 flex-1 min-w-0">
                  <div className="relative">
                    <CalendarClock className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      type="datetime-local"
                      value={post.scheduledAt ?? ''}
                      onChange={(e) => handleUpdatePost(post.id, { scheduledAt: e.target.value })}
                      aria-label={`Schedule time for ${rule.unitLabel} ${index + 1}`}
                      aria-invalid={Boolean(errors?.scheduledAt)}
                      className={cn(
                        'pl-8 h-8 text-xs bg-background/70',
                        errors?.scheduledAt && 'border-destructive focus-visible:ring-destructive',
                      )}
                    />
                  </div>
                  {errors?.scheduledAt && (
                    <p className="text-xs text-destructive" role="alert">
                      {errors.scheduledAt}
                    </p>
                  )}
                </div>
              );

              const mediaAttachmentsBlock = showUrlInput ? (
                <div className="flex flex-col gap-1.5">
                  <div className="relative flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Link2 className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        type="url"
                        value={post.mediaUrl ?? ''}
                        disabled
                        aria-label="Media URL (coming soon)"
                        aria-invalid={Boolean(errors?.mediaUrl)}
                        placeholder="Media URL coming soon — use Google Drive"
                        className={cn(
                          'pl-8 pr-8 h-8 text-xs bg-background/70 opacity-70',
                          errors?.mediaUrl && 'border-destructive focus-visible:ring-destructive',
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
                  <p className="text-[10px] text-muted-foreground">
                    URL media is coming soon — attach from Google Drive for now. Any existing URL
                    stays until cleared.
                  </p>
                </div>
              ) : null;

              if (platform === 'twitter') {
                return (
                  <div
                    key={post.id}
                    className={cn(
                      'flex gap-3 px-4 pt-4 pb-3 border-x border-border/80 bg-[#000000] transition-colors',
                      index === 0 && 'rounded-t-2xl border-t',
                      !hasNextTwitterThread && 'rounded-b-2xl border-b',
                      (errors?.content || errors?.mediaUrl) && 'border-destructive/60',
                    )}
                  >
                    {/* Left Avatar + Thread Line */}
                    <div className="flex flex-col items-center shrink-0">
                      {avatarNode}
                      {hasNextTwitterThread && (
                        <div className="w-0.5 flex-1 bg-border/80 mt-2 rounded-full min-h-6" />
                      )}
                    </div>

                    {/* Right Tweet Column */}
                    <div className="flex flex-col gap-2.5 flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 text-xs">
                          <span className="font-semibold text-foreground truncate">
                            {authorName}
                          </span>
                          <span className="text-muted-foreground truncate">
                            {authorHandle} · #{index + 1}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={cn(
                              'text-[11px] font-medium tabular-nums',
                              isOverLimit ? 'text-destructive' : 'text-muted-foreground',
                            )}
                          >
                            {charCount} / {rule.maxChars}
                          </span>
                          {draftPosts.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemovePost(post.id)}
                              aria-label={`Remove ${rule.unitLabel} ${index + 1}`}
                              className="size-6 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <RichTextEditor
                          value={post.content}
                          onChange={(html) => handleUpdatePost(post.id, { content: html })}
                          ariaInvalid={Boolean(errors?.content)}
                          placeholder={
                            index === 0 ? "What's happening?" : `Add tweet #${index + 1}...`
                          }
                          editorMinHeightClassName={PLATFORM_TEXTAREA_HEIGHT.twitter}
                        />
                        {errors?.content && (
                          <p className="text-xs text-destructive" role="alert">
                            {errors.content}
                          </p>
                        )}
                      </div>

                      <PlatformMediaCollage
                        platform="twitter"
                        items={resolvedMedia}
                        onRemoveItem={handleRemoveResolvedMedia}
                      />

                      {mediaAttachmentsBlock}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          {mediaMenu}
                          {scheduleInput}
                        </div>
                        <div
                          className="hidden sm:flex items-center gap-3.5 text-muted-foreground/60 pl-2"
                          aria-hidden="true"
                        >
                          <MessageCircle className="size-3.5" />
                          <Repeat2 className="size-3.5" />
                          <Heart className="size-3.5" />
                          <Bookmark className="size-3.5" />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              if (platform === 'linkedin') {
                return (
                  <div
                    key={post.id}
                    className={cn(
                      'flex flex-col gap-3 border p-4 transition-colors',
                      dialogStyle.cardClass,
                      (errors?.content || errors?.mediaUrl) && 'border-destructive/60',
                    )}
                  >
                    {/* LinkedIn Author Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {avatarNode}
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-foreground truncate">
                              {authorName}
                            </span>
                            <span className="text-xs text-muted-foreground">• You</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span>Post to Anyone</span>
                            <span>•</span>
                            <Globe className="size-3" />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={cn(
                            'text-[11px] font-medium tabular-nums',
                            isOverLimit ? 'text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {charCount.toLocaleString()} / {rule.maxChars.toLocaleString()}
                        </span>
                        {draftPosts.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemovePost(post.id)}
                            aria-label={`Remove ${rule.unitLabel} ${index + 1}`}
                            className="size-7 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <RichTextEditor
                        value={post.content}
                        onChange={(html) => handleUpdatePost(post.id, { content: html })}
                        ariaInvalid={Boolean(errors?.content)}
                        placeholder="Share your thoughts ..."
                        editorMinHeightClassName={PLATFORM_TEXTAREA_HEIGHT.linkedin}
                      />
                      {errors?.content && (
                        <p className="text-xs text-destructive" role="alert">
                          {errors.content}
                        </p>
                      )}
                    </div>

                    <PlatformMediaCollage
                      platform="linkedin"
                      items={resolvedMedia}
                      onRemoveItem={handleRemoveResolvedMedia}
                    />

                    {mediaAttachmentsBlock}

                    {/* LinkedIn Controls + Action Bar */}
                    <div className="flex items-center gap-2 pt-1">
                      {scheduleInput}
                      {mediaMenu}
                    </div>

                    <div
                      className="grid grid-cols-4 border-t border-border/50 pt-2.5 text-xs text-muted-foreground/75"
                      aria-hidden="true"
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <ThumbsUp className="size-3.5" />
                        <span>Like</span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5">
                        <MessageSquare className="size-3.5" />
                        <span>Comment</span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5">
                        <Repeat2 className="size-3.5" />
                        <span>Repost</span>
                      </div>
                      <div className="flex items-center justify-center gap-1.5">
                        <Send className="size-3.5" />
                        <span>Send</span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (platform === 'instagram') {
                return (
                  <div
                    key={post.id}
                    className={cn(
                      'grid grid-cols-1 md:grid-cols-12 overflow-hidden border transition-colors',
                      dialogStyle.cardClass,
                      (errors?.content || errors?.mediaUrl) && 'border-destructive/60',
                    )}
                  >
                    {/* Left Media Stage (Instagram Split View / Carousel) */}
                    <div className="md:col-span-5 bg-black border-b md:border-b-0 md:border-r border-zinc-800 flex flex-col items-center justify-center min-h-[280px]">
                      <InstagramMediaCarousel
                        items={resolvedMedia}
                        onRemoveItem={handleRemoveResolvedMedia}
                        onOpenDrive={() => setDrivePickerPostId(post.id)}
                      />
                    </div>

                    {/* Right Caption + Settings Column */}
                    <div className="md:col-span-7 flex flex-col gap-3 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {avatarNode}
                          <span className="text-xs font-semibold text-foreground truncate">
                            {authorHandle}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={cn(
                              'text-[11px] font-medium tabular-nums',
                              isOverLimit ? 'text-destructive' : 'text-muted-foreground',
                            )}
                          >
                            {charCount.toLocaleString()} / {rule.maxChars.toLocaleString()}
                          </span>
                          {draftPosts.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemovePost(post.id)}
                              aria-label={`Remove ${rule.unitLabel} ${index + 1}`}
                              className="size-7 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <RichTextEditor
                          value={post.content}
                          onChange={(html) => handleUpdatePost(post.id, { content: html })}
                          ariaInvalid={Boolean(errors?.content)}
                          placeholder="Add a caption..."
                          editorMinHeightClassName={PLATFORM_TEXTAREA_HEIGHT.instagram}
                        />
                        {errors?.content && (
                          <p className="text-xs text-destructive" role="alert">
                            {errors.content}
                          </p>
                        )}
                      </div>

                      {mediaAttachmentsBlock}

                      <div className="flex items-center gap-2 pt-1 border-t border-border/50">
                        {scheduleInput}
                        {mediaMenu}
                      </div>
                    </div>
                  </div>
                );
              }

              // YouTube Studio 2-Column Layout
              const primaryYoutubeMedia = resolvedMedia[0];
              return (
                <div
                  key={post.id}
                  className={cn(
                    'grid grid-cols-1 md:grid-cols-12 gap-4 border p-4 transition-colors',
                    dialogStyle.cardClass,
                    (errors?.content || errors?.mediaUrl) && 'border-destructive/60',
                  )}
                >
                  <div className="md:col-span-7 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {avatarNode}
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {authorName}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            Video #{index + 1}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={cn(
                            'text-[11px] font-medium tabular-nums',
                            isOverLimit ? 'text-destructive' : 'text-muted-foreground',
                          )}
                        >
                          {charCount.toLocaleString()} / {rule.maxChars.toLocaleString()}
                        </span>
                        {draftPosts.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemovePost(post.id)}
                            aria-label={`Remove ${rule.unitLabel} ${index + 1}`}
                            className="size-7 p-0 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <RichTextEditor
                        value={post.content}
                        onChange={(html) => handleUpdatePost(post.id, { content: html })}
                        ariaInvalid={Boolean(errors?.content)}
                        placeholder="Tell viewers about your video..."
                        editorMinHeightClassName={PLATFORM_TEXTAREA_HEIGHT.youtube}
                      />
                      {errors?.content && (
                        <p className="text-xs text-destructive" role="alert">
                          {errors.content}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right 16:9 Video Stage & Schedule */}
                  <div className="md:col-span-5 flex flex-col gap-3">
                    <div className="relative aspect-video rounded-lg overflow-hidden border border-zinc-800 bg-black flex flex-col items-center justify-center text-center">
                      {primaryYoutubeMedia && (
                        <span className="pointer-events-none absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-white border border-white/15 tabular-nums">
                          16:9
                        </span>
                      )}
                      {primaryYoutubeMedia ? (
                        <MediaTile
                          item={primaryYoutubeMedia}
                          showVideoBadge
                          extraCount={
                            resolvedMedia.length > 1 ? resolvedMedia.length - 1 : undefined
                          }
                          onRemove={() => handleRemoveResolvedMedia(primaryYoutubeMedia)}
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-2 p-3">
                          <div className="flex size-10 items-center justify-center rounded-full bg-zinc-900 text-muted-foreground">
                            <Play className="size-4" />
                          </div>
                          <span className="text-[11px] text-muted-foreground">
                            16:9 Video Preview
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {mediaMenu}
                      {scheduleInput}
                    </div>

                    {mediaAttachmentsBlock}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <DialogFooter className="border-t border-border/70 px-4 py-3 sm:px-6 sm:py-3.5 mt-0 gap-2 shrink-0 bg-card">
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
            className={cn(
              'rounded-md text-xs font-semibold cursor-pointer',
              dialogStyle.saveBtnClass,
            )}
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
