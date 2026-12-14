'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { AITargetPlatform } from '@aayeshol/types';
import {
  AlertCircle,
  ArrowUpDown,
  ExternalLink,
  Eye,
  Heart,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import { stripHtmlToText } from '@/components/ui/rich-text-editor';
import { getErrorDescription } from '@/lib/errors';
import { cn } from '@/lib/utils';
import {
  AI_PLATFORM_LABELS,
  AI_PLATFORM_TO_BRAND,
  STATUS_META,
  formatDateHeading,
} from '../constants/calendar.constants';
import {
  useCalendarDayInfiniteQuery,
  useDeletePostMutation,
  // useSyncAnalyticsMutation,
} from '../hooks/use-calendar';
import type { CalendarPostStatus, CalendarSortOrder } from '../types';

interface CalendarDayDialogProps {
  date: string | null;
  timezone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STATUS_OPTIONS: Array<{ value: CalendarPostStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Status' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'FAILED', label: 'Failed' },
];

const PLATFORM_OPTIONS: Array<{ value: AITargetPlatform | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Platforms' },
  { value: 'twitter', label: 'X / Twitter' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'youtube', label: 'YouTube' },
];

export function CalendarDayDialog({ date, timezone, open, onOpenChange }: CalendarDayDialogProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = React.useState<CalendarPostStatus | 'ALL'>('ALL');
  const [platformFilter, setPlatformFilter] = React.useState<AITargetPlatform | 'ALL'>('ALL');
  const [sortOrder, setSortOrder] = React.useState<CalendarSortOrder>('asc');
  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const deletePostMutation = useDeletePostMutation();
  // const syncAnalyticsMutation = useSyncAnalyticsMutation();
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const sentinelRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  React.useEffect(() => {
    if (open) {
      setStatusFilter('ALL');
      setPlatformFilter('ALL');
      setSortOrder('asc');
      setSearchInput('');
      setDebouncedSearch('');
    }
  }, [open, date]);

  const hasActiveFilters =
    statusFilter !== 'ALL' ||
    platformFilter !== 'ALL' ||
    sortOrder !== 'asc' ||
    Boolean(debouncedSearch);

  const handleResetFilters = () => {
    setStatusFilter('ALL');
    setPlatformFilter('ALL');
    setSortOrder('asc');
    setSearchInput('');
    setDebouncedSearch('');
  };

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useCalendarDayInfiniteQuery(open ? date : null, timezone, {
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    platform: platformFilter === 'ALL' ? undefined : platformFilter,
    sort: sortOrder,
    search: debouncedSearch || undefined,
  });

  const items = React.useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
  const totalCount = data?.pages[0]?.totalCount ?? 0;

  React.useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!open || !sentinel || !root || !hasNextPage || isFetchingNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void fetchNextPage();
        }
      },
      { root, rootMargin: '120px', threshold: 0.1 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [open, hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const handleOpenInStudio = (postId: string) => {
    onOpenChange(false);
    router.push(`/dashboard/ai-studio?postId=${encodeURIComponent(postId)}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col rounded-xl p-0 overflow-hidden bg-card border-border">
        <DialogHeader className="shrink-0 gap-3 border-b border-border px-4 py-4 pr-10 sm:px-5 sm:pr-12">
          <div className="flex flex-wrap items-center gap-2.5">
            <DialogTitle className="text-sm font-semibold text-foreground">
              {date ? formatDateHeading(date) : 'Selected Date'}
            </DialogTitle>
            <Badge
              variant="outline"
              className="rounded-full text-[11px] font-medium border-border text-muted-foreground"
            >
              {totalCount} {totalCount === 1 ? 'post' : 'posts'}
            </Badge>
          </div>

          {/* Single Classic Filter & Sort Toolbar */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="relative col-span-2 min-w-0 sm:flex-1 sm:min-w-44">
              <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search..."
                className="h-8 pl-8 pr-7 text-xs bg-background border-border"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as CalendarPostStatus | 'ALL')}
              aria-label="Filter by status"
              className="h-8 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer sm:w-auto"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as AITargetPlatform | 'ALL')}
              aria-label="Filter by platform"
              className="h-8 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer sm:w-auto"
            >
              {PLATFORM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              title="Toggle chronological sort order"
              className="h-8 w-full px-2.5 text-xs gap-1.5 bg-background border-border cursor-pointer shrink-0 sm:w-auto"
            >
              <ArrowUpDown className="size-3.5" />
              <span>{sortOrder === 'asc' ? 'Asc' : 'Desc'}</span>
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                className="h-8 w-full px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0 sm:w-auto"
              >
                Reset
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* Scrollable Post Summary List */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-2.5 min-h-[240px] sm:px-5"
        >
          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {deleteError}
            </div>
          )}
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-foreground" />
              <span>Loading...</span>
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-center">
              <AlertCircle className="size-5 text-destructive" />
              <p className="text-xs text-destructive">
                {error
                  ? getErrorDescription(error, 'Failed to load calendar posts.')
                  : 'Failed to load calendar posts.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                className="h-8 text-xs gap-1.5 cursor-pointer"
              >
                <RefreshCw className="size-3.5" />
                <span>Retry</span>
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-xs font-medium text-foreground">No posts found</p>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={handleResetFilters}
                  className="mt-1 h-auto p-0 text-xs cursor-pointer"
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <>
              {items.map((post) => {
                const statusMeta = STATUS_META[post.status];
                const preview = stripHtmlToText(post.content);
                const timestamp = post.publishAt ?? post.createdAt;
                const formattedTime = new Date(timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: timezone,
                });
                const mediaCount = post.mediaUrls.length + post.driveFileIds.length;

                return (
                  <div
                    key={post.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleOpenInStudio(post.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenInStudio(post.id);
                      }
                    }}
                    className="flex flex-col gap-2 rounded-lg border border-border bg-background p-3.5 text-left transition-colors hover:border-foreground/35 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <PlatformBrandIcon
                          platform={AI_PLATFORM_TO_BRAND[post.platform]}
                          className="size-7 rounded-md shrink-0"
                        />
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="max-w-[160px] truncate font-medium text-foreground sm:max-w-none">
                            {post.title || AI_PLATFORM_LABELS[post.platform]}
                          </span>
                          <span className="hidden text-muted-foreground sm:inline">•</span>
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {formattedTime}
                          </span>
                          {mediaCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <ImageIcon className="size-3" />
                              <span>{mediaCount}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={cn(
                            'gap-1 rounded-full text-[10px] shrink-0',
                            statusMeta.badgeClass,
                          )}
                        >
                          <span className={cn('size-1.5 rounded-full', statusMeta.dotClass)} />
                          <span>{statusMeta.label}</span>
                        </Badge>
                        {post.status !== 'PUBLISHING' &&
                          (confirmDeleteId === post.id ? (
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={deletePostMutation.isPending}
                              onClick={(e) => {
                                e.stopPropagation();
                                deletePostMutation.mutate(post.id, {
                                  onSuccess: () => {
                                    setConfirmDeleteId(null);
                                    setDeleteError(null);
                                  },
                                  onError: (err) => {
                                    setConfirmDeleteId(null);
                                    setDeleteError(
                                      getErrorDescription(err, 'Failed to delete this post.'),
                                    );
                                  },
                                });
                              }}
                              className="h-6 px-2 text-[10px] rounded-full cursor-pointer"
                            >
                              {deletePostMutation.isPending ? 'Deleting...' : 'Confirm'}
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label="Delete post"
                              title="Delete post from database"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(post.id);
                              }}
                              className="size-6 p-0 w-8 border border-accent-foreground/20 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10! cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          ))}
                      </div>
                    </div>

                    {preview ? (
                      <p className="text-xs text-muted-foreground line-clamp-2 whitespace-pre-wrap">
                        {preview}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground/70 italic">Media attachment</p>
                    )}

                    {(post.viewCount != null ||
                      post.likesCount != null ||
                      post.commentsCount != null ||
                      post.sharesCount != null) && (
                      <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] tabular-nums text-muted-foreground">
                        {post.viewCount != null && (
                          <span className="inline-flex items-center gap-1" title="Views">
                            <Eye className="size-3.5" /> {post.viewCount.toLocaleString()}
                          </span>
                        )}
                        {post.likesCount != null && (
                          <span className="inline-flex items-center gap-1" title="Likes">
                            <Heart className="size-3.5" /> {post.likesCount.toLocaleString()}
                          </span>
                        )}
                        {post.commentsCount != null && (
                          <span className="inline-flex items-center gap-1" title="Comments">
                            <MessageCircle className="size-3.5" />{' '}
                            {post.commentsCount.toLocaleString()}
                          </span>
                        )}
                        {post.sharesCount != null && (
                          <span className="inline-flex items-center gap-1" title="Shares">
                            <Share2 className="size-3.5" /> {post.sharesCount.toLocaleString()}
                          </span>
                        )}
                        {post.analyticsSyncedAt && (
                          <span className="text-[10px] text-muted-foreground/70">
                            Synced{' '}
                            {new Date(post.analyticsSyncedAt).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        )}
                      </div>
                    )}

                    {(post.failedReason || post.externalUrl) && (
                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                        {post.failedReason ? (
                          <span className="text-destructive truncate">{post.failedReason}</span>
                        ) : (
                          <span />
                        )}
                        {post.externalUrl && (
                          <a
                            href={post.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-emerald-600 hover:underline shrink-0 dark:text-emerald-400"
                          >
                            <ExternalLink className="size-3" />
                            <span>Live</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              <div ref={sentinelRef} className="flex items-center justify-center py-1.5">
                {isFetchingNextPage ? (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                ) : hasNextPage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchNextPage()}
                    className="h-7 text-xs cursor-pointer"
                  >
                    Load more
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
