'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  Eye,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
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
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ApiClientError } from '@/lib/http/axios-client';
import { getErrorDescription } from '@/lib/errors';
import { useDriveFilesInfiniteQuery } from '../hooks/use-drive-files-query';
import { DRIVE_MAX_ATTACHMENTS, type DriveMediaCategory, type DriveMediaItem } from '../types';
import { DriveThumbnail, formatDriveFileSize } from './DriveThumbnail';

interface DriveMediaPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedItems: DriveMediaItem[];
  onConfirm: (items: DriveMediaItem[]) => void;
  maxSelection?: number;
  title?: string;
  description?: string;
}

const CATEGORY_OPTIONS: ReadonlyArray<{ id: DriveMediaCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All Media' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'document', label: 'PDFs' },
];

export function DriveMediaPickerDialog({
  open,
  onOpenChange,
  selectedItems,
  onConfirm,
  maxSelection = DRIVE_MAX_ATTACHMENTS,
  title = 'Select Media from Google Drive',
  description = 'Browse images, videos, and PDFs from your connected Google Drive. Only authorized file IDs are sent for temporary AI analysis.',
}: DriveMediaPickerDialogProps) {
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [category, setCategory] = React.useState<DriveMediaCategory | 'all'>('all');
  const [draftSelected, setDraftSelected] = React.useState<DriveMediaItem[]>([]);
  const [previewItem, setPreviewItem] = React.useState<DriveMediaItem | null>(null);

  React.useEffect(() => {
    if (open) {
      setDraftSelected(selectedItems);
      setPreviewItem(null);
    }
  }, [open, selectedItems]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    data,
    error,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useDriveFilesInfiniteQuery({
    search: debouncedSearch,
    category,
    enabled: open,
  });

  const files = React.useMemo(() => data?.pages.flatMap((page) => page.files) ?? [], [data?.pages]);

  const selectedIds = React.useMemo(
    () => new Set(draftSelected.map((item) => item.id)),
    [draftSelected],
  );

  const isPermissionError =
    error instanceof ApiClientError && (error.status === 401 || error.status === 403);

  const handleToggleItem = (item: DriveMediaItem) => {
    setDraftSelected((prev) => {
      if (prev.some((existing) => existing.id === item.id)) {
        return prev.filter((existing) => existing.id !== item.id);
      }
      if (prev.length >= maxSelection) {
        return prev;
      }
      return [...prev, item];
    });
  };

  const handleRemoveSelected = (fileId: string) => {
    setDraftSelected((prev) => prev.filter((item) => item.id !== fileId));
  };

  const handleConfirm = () => {
    onConfirm(draftSelected);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col rounded-xl p-0 overflow-hidden">
        <DialogHeader className="border-b border-border/70 px-6 py-4 pr-12 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                <HardDrive className="size-4.5" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <DialogTitle className="text-base font-semibold truncate">{title}</DialogTitle>
                <DialogDescription className="text-xs">{description}</DialogDescription>
              </div>
            </div>

            <Badge variant="outline" className="rounded-full text-[11px] border-border/70 shrink-0">
              {draftSelected.length} / {maxSelection} selected
            </Badge>
          </div>
        </DialogHeader>

        {/* Dedicated Selected Attachments Section at Top */}
        {draftSelected.length > 0 && (
          <div className="border-b border-border/70 bg-muted/20 px-6 py-3 shrink-0 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Selected Attachments ({draftSelected.length})
              </span>
              <button
                type="button"
                onClick={() => setDraftSelected([])}
                className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Clear all
              </button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {draftSelected.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-background/80 p-1.5 pr-2 shrink-0"
                >
                  <DriveThumbnail
                    fileId={item.id}
                    name={item.name}
                    category={item.category}
                    hasThumbnail={item.hasThumbnail}
                    className="size-7 rounded-md shrink-0"
                  />
                  <div className="flex flex-col max-w-[130px]">
                    <span className="text-[11px] font-medium text-foreground truncate">
                      {item.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {formatDriveFileSize(item.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSelected(item.id)}
                    aria-label={`Deselect ${item.name}`}
                    className="rounded-full p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Search & Category Filter Toolbar */}
        <div className="border-b border-border/60 px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Drive files by name..."
              className="pl-8 h-8 text-xs bg-background/60"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {CATEGORY_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                variant={category === opt.id ? 'default' : 'outline'}
                size="sm"
                onClick={() => setCategory(opt.id)}
                className={cn(
                  'h-7 px-2.5 text-[11px] rounded-md cursor-pointer',
                  category !== opt.id &&
                    'border-border/70 text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
              </Button>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              aria-label="Refresh Drive files"
              className="h-7 px-2 border-border/70 cursor-pointer"
            >
              <RefreshCw className={cn('size-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>

        {/* Media Grid / Preview / Status States */}
        <div className="flex-1 overflow-y-auto px-6 py-4 min-h-[280px]">
          {previewItem ? (
            <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-muted/20 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-semibold text-foreground truncate">
                    {previewItem.name}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {previewItem.mimeType} • {formatDriveFileSize(previewItem.size)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedIds.has(previewItem.id) ? 'secondary' : 'default'}
                    onClick={() => handleToggleItem(previewItem)}
                    className="h-7 text-xs cursor-pointer"
                  >
                    {selectedIds.has(previewItem.id) ? 'Deselect' : 'Select File'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPreviewItem(null)}
                    className="h-7 text-xs cursor-pointer"
                  >
                    Back to Grid
                  </Button>
                </div>
              </div>
              <DriveThumbnail
                fileId={previewItem.id}
                name={previewItem.name}
                category={previewItem.category}
                hasThumbnail={previewItem.hasThumbnail}
                className="w-full h-72 rounded-lg border border-border/60"
              />
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <div
                  key={n}
                  className="flex flex-col gap-2 rounded-lg border border-border/60 bg-muted/20 p-2 animate-pulse"
                >
                  <div className="h-28 w-full rounded-md bg-muted" />
                  <div className="h-3.5 w-3/4 rounded bg-muted" />
                  <div className="h-3 w-1/2 rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : isPermissionError ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-border/80 bg-muted/15 p-8 text-center">
              <div className="flex size-11 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500 border border-amber-500/20 mb-3">
                <ShieldAlert className="size-5" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                Google Drive Connection Required
              </p>
              <p className="text-xs text-muted-foreground mt-1 max-w-md">
                {getErrorDescription(
                  error,
                  'Connect your YouTube & Google Drive account in Integrations to browse files.',
                )}
              </p>
              <Link
                href="/dashboard/integrations"
                onClick={() => onOpenChange(false)}
                className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Go to Integrations
              </Link>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center">
              <AlertCircle className="size-6 text-destructive mb-2" />
              <p className="text-sm font-semibold text-foreground">Failed to load Drive files</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-md">
                {getErrorDescription(error, 'An unexpected error occurred.')}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                className="mt-4 text-xs cursor-pointer"
              >
                Retry
              </Button>
            </div>
          ) : files.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/10 p-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground mb-2.5">
                <FolderOpen className="size-5" />
              </div>
              <p className="text-xs font-medium text-foreground">No matching media found</p>
              <p className="text-[11px] text-muted-foreground mt-1 max-w-sm">
                Supported formats include JPEG, PNG, WebP, GIF, MP4, MOV, WebM, and PDF up to 25MB.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {files.map((file) => {
                  const isSelected = selectedIds.has(file.id);
                  const limitReached = !isSelected && draftSelected.length >= maxSelection;

                  return (
                    <div
                      key={file.id}
                      onClick={() => {
                        if (!limitReached) handleToggleItem(file);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !limitReached) {
                          e.preventDefault();
                          handleToggleItem(file);
                        }
                      }}
                      aria-pressed={isSelected}
                      className={cn(
                        'group relative flex flex-col gap-2 rounded-lg border p-2 text-left transition-all cursor-pointer',
                        isSelected
                          ? 'border-emerald-500/70 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                          : limitReached
                            ? 'border-border/50 bg-muted/10 opacity-50 cursor-not-allowed'
                            : 'border-border/70 bg-background/50 hover:border-primary/50 hover:bg-muted/30',
                      )}
                    >
                      <div className="relative">
                        <DriveThumbnail
                          fileId={file.id}
                          name={file.name}
                          category={file.category}
                          hasThumbnail={file.hasThumbnail}
                          className="h-28 w-full rounded-md"
                        />

                        {isSelected && (
                          <div className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs">
                            <Check className="size-3" />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewItem(file);
                          }}
                          aria-label={`Preview ${file.name}`}
                          title="Preview file"
                          className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 p-1 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Eye className="size-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-col gap-0.5 px-0.5 min-w-0">
                        <span className="text-xs font-medium text-foreground truncate">
                          {file.name}
                        </span>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                          <span className="uppercase">{file.category}</span>
                          <span>{formatDriveFileSize(file.size)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasNextPage && (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchNextPage()}
                    disabled={isFetchingNextPage}
                    className="h-8 text-xs gap-1.5 cursor-pointer"
                  >
                    {isFetchingNextPage ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        <span>Loading more...</span>
                      </>
                    ) : (
                      <span>Load More Files</span>
                    )}
                  </Button>
                </div>
              )}
            </div>
          )}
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
            onClick={handleConfirm}
            className="rounded-md text-xs font-semibold cursor-pointer"
          >
            Attach {draftSelected.length} File{draftSelected.length === 1 ? '' : 's'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
