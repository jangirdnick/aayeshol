'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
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
import { useDriveFilePreview, useDriveFilesInfiniteQuery } from '../hooks/use-drive-files-query';
import type { DriveMediaCategory, DriveMediaItem } from '../types';
import { buildAiStudioDriveLink } from '../utils/ai-studio-link.util';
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
        className="h-full w-full object-contain"
        draggable={false}
      />
    );
  }

  const Icon = CATEGORY_META[item.category].icon;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
      <Icon className="size-10 opacity-60" />
      <span>Preview unavailable for this file type</span>
    </div>
  );
}

export function AssetsLibraryView() {
  const [category, setCategory] = React.useState<DriveMediaCategory | 'all'>('all');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [previewItem, setPreviewItem] = React.useState<DriveMediaItem | null>(null);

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

  const previewHref = previewItem ? buildAiStudioDriveLink(previewItem) : '/dashboard/ai-studio';
  const PreviewIcon = previewItem ? CATEGORY_META[previewItem.category].icon : ImageIcon;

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

            {hasNextPage && (
              <div className="flex justify-center pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isFetchingNextPage}
                  onClick={() => void fetchNextPage()}
                  className="h-8 cursor-pointer gap-1.5 text-xs"
                >
                  {isFetchingNextPage && <Loader2 className="size-3.5 animate-spin" />}
                  <span>{isFetchingNextPage ? 'Loading...' : 'Load more'}</span>
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={Boolean(previewItem)} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col overflow-hidden rounded-xl p-0">
          <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                <PreviewIcon className="size-4" />
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <DialogTitle className="truncate text-sm font-semibold">
                  {previewItem?.name}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {previewItem ? CATEGORY_META[previewItem.category].label : 'Asset'} •{' '}
                  {previewItem ? formatDriveFileSize(previewItem.size) : ''}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {previewItem && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-[220px] flex-1 items-center justify-center overflow-hidden bg-black/90">
                <AssetPreview item={previewItem} />
              </div>
              <div className="flex flex-col gap-1 border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground">
                <span className="truncate">{previewItem.mimeType}</span>
                {previewItem.modifiedTime && (
                  <span className="tabular-nums">
                    Modified {new Date(previewItem.modifiedTime).toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="shrink-0 border-t border-border/70 px-5 py-3">
            {previewItem && (
              <a
                href={`https://drive.google.com/file/d/${encodeURIComponent(previewItem.id)}/view`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowUpRight className="size-3.5" />
                Open in Drive
              </a>
            )}
            <Link href={previewHref} onClick={() => setPreviewItem(null)}>
              <Button size="sm" className="h-8 w-full cursor-pointer gap-1.5 text-xs sm:w-auto">
                <Sparkles className="size-3.5" />
                Use in AI Studio
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
