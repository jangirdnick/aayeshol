'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { getErrorDescription } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import { useSocialAccountsQuery } from '@/modular/integrations/hooks/use-social-accounts-query';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { useDriveFilePreview, useDriveFilesInfiniteQuery } from '../hooks/use-drive-files-query';
import type { DriveMediaCategory, DriveMediaItem } from '../types';
import {
  AI_STUDIO_DRIVE_PLATFORMS,
  buildAiStudioDriveLink,
  type AiStudioDrivePlatform,
} from '../utils/ai-studio-link.util';
import { DriveThumbnail, formatDriveFileSize } from './DriveThumbnail';

const CATEGORY_TABS: Array<{ id: DriveMediaCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'document', label: 'Docs' },
];

const CATEGORY_META: Record<
  DriveMediaCategory,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  image: { label: 'Image', icon: ImageIcon },
  video: { label: 'Video', icon: Video },
  document: { label: 'Document', icon: FileText },
};

/** Platforms offered in the "Use in AI Studio" picker (X is coming soon, as in AI Studio). */
const STUDIO_PLATFORM_META: Record<
  AiStudioDrivePlatform,
  { label: string; brandId: SupportedPlatformId; hint: string }
> = {
  linkedin: { label: 'LinkedIn', brandId: 'LINKEDIN', hint: 'B2B post' },
  instagram: { label: 'Instagram', brandId: 'INSTAGRAM', hint: 'Visual caption' },
  youtube: { label: 'YouTube', brandId: 'YOUTUBE', hint: 'Video post' },
};

const PROVIDER_TO_STUDIO_PLATFORM: Partial<Record<string, AiStudioDrivePlatform>> = {
  LINKEDIN: 'linkedin',
  INSTAGRAM: 'instagram',
  YOUTUBE: 'youtube',
};

function formatModifiedDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function AssetPreview({ item }: { item: DriveMediaItem }) {
  const canFetchPreview = item.category === 'image' || item.hasThumbnail;
  const { previewUrl, isLoading, isError } = useDriveFilePreview(item.id, canFetchPreview);

  if (isLoading) {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        <span>Loading preview...</span>
      </div>
    );
  }

  if (previewUrl && !isError) {
    return (
      <img
        src={previewUrl}
        alt={item.name}
        className="max-h-full max-w-full object-contain"
        draggable={false}
      />
    );
  }

  const Icon = CATEGORY_META[item.category].icon;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 px-6 py-10 text-center text-xs text-muted-foreground">
      <span className="flex size-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
        <Icon className="size-6 opacity-70" />
      </span>
      <span className="max-w-xs truncate font-medium text-white/80" title={item.name}>
        {item.name}
      </span>
      <span>Preview unavailable for this file type</span>
    </div>
  );
}

export function AssetsLibraryView() {
  const [category, setCategory] = React.useState<DriveMediaCategory | 'all'>('all');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [previewItem, setPreviewItem] = React.useState<DriveMediaItem | null>(null);
  const [selectedStudioPlatform, setSelectedStudioPlatform] =
    React.useState<AiStudioDrivePlatform | null>(null);
  const sentinelRef = React.useRef<HTMLDivElement>(null);
  const studioPlatformForPreviewRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    isError,
    error,
    refetch,
  } = useDriveFilesInfiniteQuery({
    search: debouncedSearch,
    category,
    pageSize: 24,
  });

  const files = React.useMemo(() => data?.pages.flatMap((page) => page.files) ?? [], [data]);

  // Infinite scroll: fetch the next page when the sentinel nears the viewport.
  // (Same IntersectionObserver pattern as CalendarDayDialog, but this page
  // scrolls with the window, so no scroll-container root is needed.)
  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage || isFetchingNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchNextPage();
        }
      },
      { rootMargin: '400px', threshold: 0 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, files.length]);

  // Connected platforms for the "Use in AI Studio" picker.
  const { data: socialAccounts = [], isLoading: isLoadingAccounts } = useSocialAccountsQuery();
  const connectedStudioPlatforms = React.useMemo<AiStudioDrivePlatform[]>(() => {
    const set = new Set<AiStudioDrivePlatform>();
    for (const acc of socialAccounts) {
      const mapped = PROVIDER_TO_STUDIO_PLATFORM[acc.provider];
      if (mapped) set.add(mapped);
    }
    return AI_STUDIO_DRIVE_PLATFORMS.filter((p) => set.has(p));
  }, [socialAccounts]);

  // Default the picker to the first connected platform each time a preview opens.
  React.useEffect(() => {
    if (!previewItem) {
      studioPlatformForPreviewRef.current = null;
      return;
    }
    if (studioPlatformForPreviewRef.current === previewItem.id) return;
    if (isLoadingAccounts) return;
    studioPlatformForPreviewRef.current = previewItem.id;
    setSelectedStudioPlatform(connectedStudioPlatforms[0] ?? null);
  }, [previewItem, isLoadingAccounts, connectedStudioPlatforms]);

  const previewHref = previewItem
    ? buildAiStudioDriveLink(previewItem, selectedStudioPlatform)
    : '/dashboard/ai-studio';
  const PreviewIcon = previewItem ? CATEGORY_META[previewItem.category].icon : ImageIcon;
  const selectedPlatformLabel = selectedStudioPlatform
    ? STUDIO_PLATFORM_META[selectedStudioPlatform].label
    : null;
  const previewModifiedDate = previewItem ? formatModifiedDate(previewItem.modifiedTime) : null;

  return (
    <div className="flex min-h-full w-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 py-3 md:px-6">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-lg font-semibold tracking-tight text-foreground">
            Assets
          </h1>
          <Badge
            variant="outline"
            className="shrink-0 gap-1.5 rounded-full border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground"
          >
            <HardDrive className="size-3 text-muted-foreground" />
            <span>{files.length} files</span>
          </Badge>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Drive files..."
              aria-label="Search Google Drive files"
              className="h-8 border-border/70 bg-card pl-8 pr-8 text-xs"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter assets by category"
            className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5"
          >
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={category === tab.id}
                onClick={() => setCategory(tab.id)}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  category === tab.id
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Refresh Drive files"
            className="h-8 cursor-pointer gap-1.5 border-border/70 text-xs"
          >
            <RefreshCw className={cn('size-3.5', isFetching && 'animate-spin')} />
            <span className="hidden sm:inline">Sync</span>
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-5 p-4 md:p-6">
        {/* Screen-reader and low-vision status feedback */}
        <p className="sr-only" role="status" aria-live="polite">
          {isLoading
            ? 'Loading Google Drive assets.'
            : isError
              ? 'Unable to load Google Drive assets.'
              : `${files.length} Google Drive ${files.length === 1 ? 'file' : 'files'} loaded${
                  debouncedSearch ? ` matching "${debouncedSearch}"` : ''
                }.`}
        </p>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <div className="aspect-square animate-pulse rounded-xl bg-muted/30" />
                <div className="h-3 w-3/4 animate-pulse rounded bg-muted/30" />
                <div className="h-2.5 w-1/3 animate-pulse rounded bg-muted/20" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <Card className="rounded-xl border-border/80 bg-card">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <AlertCircle className="size-7 text-destructive" />
              <p className="max-w-md text-sm font-medium text-foreground">
                {getErrorDescription(error, 'Unable to load Google Drive files.')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refetch()}
                  className="h-8 cursor-pointer text-xs"
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
                <Link href="/dashboard/integrations">
                  <Button size="sm" className="h-8 cursor-pointer text-xs">
                    Check Integrations
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : files.length === 0 ? (
          <Card className="rounded-xl border-dashed border-border/80 bg-card">
            <CardContent className="flex flex-col items-center justify-center gap-2.5 py-14 text-center">
              <div className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <HardDrive className="size-5" />
              </div>
              <span className="text-sm font-medium text-foreground">
                {debouncedSearch || category !== 'all'
                  ? 'No matching Drive files'
                  : 'No Drive media found'}
              </span>
              <p className="max-w-sm text-xs text-muted-foreground">
                {debouncedSearch || category !== 'all'
                  ? 'Try a different search term or category filter.'
                  : 'Connect YouTube & Drive in Integrations to browse your media library here.'}
              </p>
              {debouncedSearch || category !== 'all' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput('');
                    setCategory('all');
                  }}
                  className="h-8 cursor-pointer text-xs"
                >
                  Clear filters
                </Button>
              ) : (
                <Link href="/dashboard/integrations">
                  <Button variant="outline" size="sm" className="h-8 cursor-pointer text-xs">
                    Connect YouTube &amp; Drive
                  </Button>
                </Link>
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {files.map((item) => {
                const CatIcon = CATEGORY_META[item.category].icon;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    aria-label={`Preview ${item.name}`}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border/80 bg-card text-left transition-colors hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-muted/20">
                      <DriveThumbnail
                        fileId={item.id}
                        name={item.name}
                        category={item.category}
                        hasThumbnail={item.hasThumbnail}
                        className="h-full w-full transition-transform duration-200 group-hover:scale-105"
                      />
                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-medium text-white">
                        <CatIcon className="size-2.5" />
                        <span>{CATEGORY_META[item.category].label}</span>
                      </span>
                      <span className="absolute inset-x-0 bottom-0 flex translate-y-2 items-center justify-center gap-1 bg-gradient-to-t from-black/80 to-transparent pb-2 pt-6 text-[10px] font-medium text-white opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                        <Sparkles className="size-3" />
                        Open preview
                      </span>
                    </div>
                    <div className="flex flex-col gap-0.5 p-2.5">
                      <span className="truncate text-xs font-medium text-foreground">
                        {item.name}
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {formatDriveFileSize(item.size)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Infinite-scroll sentinel + status (replaces the Load more button) */}
            <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-2 pb-1 pt-1 text-xs text-muted-foreground"
            >
              {isFetchingNextPage ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Loading more assets...</span>
                </>
              ) : hasNextPage ? (
                <span>Scroll for more assets</span>
              ) : (
                <span>
                  You&apos;ve reached the end · {files.length}{' '}
                  {files.length === 1 ? 'file' : 'files'}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      <Dialog open={Boolean(previewItem)} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="flex max-h-[92dvh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
          {/* Header: file identity + meta badges */}
          <DialogHeader className="shrink-0 border-b border-border/70 px-4 py-4 pr-12 sm:px-5">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/40 text-muted-foreground">
                <PreviewIcon className="size-4.5" />
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <DialogTitle className="truncate text-sm font-semibold" title={previewItem?.name}>
                  {previewItem?.name}
                </DialogTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  {previewItem && (
                    <>
                      <Badge
                        variant="outline"
                        className="rounded-full border-border/70 bg-muted/40 px-2 py-0 text-[10px] font-medium"
                      >
                        {CATEGORY_META[previewItem.category].label}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="rounded-full border-border/70 bg-muted/40 px-2 py-0 text-[10px] font-medium tabular-nums"
                      >
                        {formatDriveFileSize(previewItem.size)}
                      </Badge>
                      {previewModifiedDate && (
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          Modified {previewModifiedDate}
                        </span>
                      )}
                    </>
                  )}
                </div>
                <DialogDescription className="truncate text-[11px]" title={previewItem?.mimeType}>
                  {previewItem?.mimeType}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {previewItem && (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              {/* Preview stage: capped height so header/platform picker/footer stay visible */}
              <div className="flex min-h-[240px] items-center justify-center bg-black/[0.97] px-2 py-2 max-h-[48dvh] overflow-hidden sm:max-h-[52dvh]">
                <AssetPreview item={previewItem} />
              </div>

              {/* Platform picker: which AI Studio platform this asset is for */}
              <div className="flex shrink-0 flex-col gap-2.5 border-t border-border/70 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <span className="text-xs font-medium text-foreground">Use in AI Studio for</span>
                  <span className="text-[11px] text-muted-foreground">
                    {isLoadingAccounts
                      ? 'Checking connected platforms...'
                      : connectedStudioPlatforms.length === 0
                        ? 'No platform connected yet'
                        : 'Media attaches to the selected platform card'}
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="Platform to use this asset for in AI Studio"
                  className="grid grid-cols-3 gap-2"
                >
                  {AI_STUDIO_DRIVE_PLATFORMS.map((platform) => {
                    const meta = STUDIO_PLATFORM_META[platform];
                    const isConnected = connectedStudioPlatforms.includes(platform);
                    const isSelected = selectedStudioPlatform === platform;
                    return (
                      <button
                        key={platform}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={`${meta.label}${isConnected ? '' : ' (not connected)'}`}
                        disabled={isLoadingAccounts || !isConnected}
                        onClick={() => setSelectedStudioPlatform(platform)}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 sm:flex-row sm:text-left',
                          isSelected
                            ? 'border-foreground/50 bg-foreground/[0.06] shadow-xs'
                            : 'border-border/70 bg-muted/20 hover:border-border hover:bg-muted/40',
                        )}
                      >
                        <PlatformBrandIcon platform={meta.brandId} className="size-8 rounded-md" />
                        <span className="flex min-w-0 flex-1 flex-col items-center gap-0.5 sm:items-start">
                          <span className="truncate text-xs font-medium text-foreground">
                            {meta.label}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {isLoadingAccounts
                              ? 'Checking...'
                              : isConnected
                                ? meta.hint
                                : 'Not connected'}
                          </span>
                        </span>
                        {isSelected && (
                          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {!isLoadingAccounts && connectedStudioPlatforms.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    Connect a platform first.{' '}
                    <Link
                      href="/dashboard/integrations"
                      onClick={() => setPreviewItem(null)}
                      className="font-medium text-foreground underline underline-offset-2 hover:no-underline"
                    >
                      Go to Integrations
                    </Link>
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Footer: Drive link + primary action (stays pinned, stacks on mobile) */}
          <DialogFooter className="mt-0 shrink-0 flex-col-reverse gap-2 border-t border-border/70 bg-card px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
            {previewItem && (
              <a
                href={`https://drive.google.com/file/d/${encodeURIComponent(previewItem.id)}/view`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:shrink-0"
              >
                <ArrowUpRight className="size-3.5" />
                Open in Drive
              </a>
            )}
            <span className="hidden flex-1 sm:block" />
            {selectedStudioPlatform ? (
              <Link
                href={previewHref}
                onClick={() => setPreviewItem(null)}
                className="w-full sm:w-auto"
              >
                <Button size="sm" className="h-9 w-full cursor-pointer gap-1.5 text-xs sm:w-auto">
                  <Sparkles className="size-3.5" />
                  Use in AI Studio · {selectedPlatformLabel}
                </Button>
              </Link>
            ) : (
              <Button
                size="sm"
                disabled
                className="h-9 w-full cursor-pointer gap-1.5 text-xs sm:w-auto"
              >
                <Sparkles className="size-3.5" />
                Use in AI Studio
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
