'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  AITargetPlatform,
  PlatformAccountReport,
  PlatformDailyPoint,
  PlatformMediaBreakdownItem,
  PlatformMediaType,
  PlatformReportRange,
  RankedPostItem,
} from '@aayeshol/types';
import {
  AlertCircle,
  Award,
  BarChart3,
  Bookmark,
  ChevronDown,
  Dna,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  RefreshCw,
  Repeat2,
  Share2,
  Shuffle,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getErrorDescription } from '@/lib/errors';
import { saveAnalyticsHandoff, type AnalyticsHandoffIntent } from '@/lib/analytics-handoff';
import { cn } from '@/lib/utils';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/query-keys';
import { dashboardApi } from '../api/dashboard.api';
import {
  useDashboardPlatformReportQuery,
  useSyncDashboardAnalyticsMutation,
} from '../hooks/use-platform-report';

interface PlatformReportSectionProps {
  timezone: string;
}

const PLATFORM_LABELS: Record<
  AITargetPlatform,
  {
    label: string;
    brand: SupportedPlatformId;
    audienceLabel: string;
    reachLabel: string;
    likesLabel: string;
    soon?: boolean;
  }
> = {
  linkedin: {
    label: 'LinkedIn',
    brand: 'LINKEDIN',
    audienceLabel: 'Connections',
    reachLabel: 'Impressions',
    likesLabel: 'reactions',
  },
  instagram: {
    label: 'Instagram',
    brand: 'INSTAGRAM',
    audienceLabel: 'Followers',
    reachLabel: 'Reach',
    likesLabel: 'likes',
  },
  youtube: {
    label: 'YouTube',
    brand: 'YOUTUBE',
    audienceLabel: 'Subscribers',
    reachLabel: 'Views',
    likesLabel: 'likes',
  },
  twitter: {
    label: 'X',
    brand: 'X_TWITTER',
    audienceLabel: 'Followers',
    reachLabel: 'Impressions',
    likesLabel: 'likes',
    soon: true,
  },
};

const MEDIA_TYPE_LABELS: Record<PlatformMediaType, string> = {
  IMAGE: 'Post',
  VIDEO: 'Video',
  REEL: 'Reel',
  CAROUSEL_ALBUM: 'Carousel',
  STORY: 'Story',
  SHORT: 'Short',
  VIDEO_POST: 'Video',
  POST: 'Post',
};

function mediaTypeLabel(post: RankedPostItem): string | null {
  return post.mediaType ? MEDIA_TYPE_LABELS[post.mediaType] : null;
}

const AI_PLATFORMS: AITargetPlatform[] = ['linkedin', 'instagram', 'youtube'];

const RANGE_OPTIONS: ReadonlyArray<{ value: PlatformReportRange; label: string }> = [
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '365d', label: '12M' },
  { value: 'custom', label: 'Custom' },
];

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCustomDateSpan(start: string, end: string): boolean {
  if (!ISO_DATE_REGEX.test(start) || !ISO_DATE_REGEX.test(end)) return false;
  if (start > end) return false;
  const startMs = Date.parse(`${start}T00:00:00.000Z`);
  const endMs = Date.parse(`${end}T00:00:00.000Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
  const startYear = Number(start.slice(0, 4));
  if (startYear < 2000) return false;
  const spanDays = Math.round((endMs - startMs) / 86_400_000) + 1;
  return spanDays <= 1825;
}

function getDefaultCustomDates(): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date(end.getTime() - 13 * 86_400_000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function formatMetric(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString();
}

function formatCompactMetric(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (Math.abs(value) < 1000) return value.toLocaleString();
  return new Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatSignedDelta(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (value > 0) return `+${value.toLocaleString()}`;
  return value.toLocaleString();
}

function formatWatchTime(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return '—';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return `${hrs}h ${mins}m`;
}

function formatDurationSec(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—';
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function PlatformReportSection({ timezone }: PlatformReportSectionProps) {
  const queryClient = useQueryClient();
  const defaults = React.useMemo(() => getDefaultCustomDates(), []);
  const [range, setRange] = React.useState<PlatformReportRange>('365d');
  const [customStart, setCustomStart] = React.useState(defaults.startDate);
  const [customEnd, setCustomEnd] = React.useState(defaults.endDate);
  const [selectedPlatform, setSelectedPlatform] = React.useState<AITargetPlatform | null>(null);
  const [isForceRefreshing, setIsForceRefreshing] = React.useState(false);

  const isCustomValid = range !== 'custom' || isValidCustomDateSpan(customStart, customEnd);

  const activeQuery = React.useMemo(
    () => ({
      range,
      ...(range === 'custom' ? { startDate: customStart, endDate: customEnd } : {}),
      ...(selectedPlatform ? { platform: selectedPlatform } : {}),
      timezone,
    }),
    [range, customStart, customEnd, selectedPlatform, timezone],
  );

  const {
    data: report,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useDashboardPlatformReportQuery(activeQuery, isCustomValid);

  const syncMutation = useSyncDashboardAnalyticsMutation();

  const handleForceRefresh = async () => {
    if (!isCustomValid || isForceRefreshing) return;
    setIsForceRefreshing(true);
    try {
      const fresh = await dashboardApi.getPlatformReport({ ...activeQuery, refresh: true });
      queryClient.setQueryData(
        queryKeys.analytics.platformReport({
          range: activeQuery.range ?? '365d',
          startDate: activeQuery.startDate ?? null,
          endDate: activeQuery.endDate ?? null,
          platform: activeQuery.platform ?? null,
          timezone: activeQuery.timezone ?? 'UTC',
        }),
        fresh,
      );
    } catch {
      await refetch();
    } finally {
      setIsForceRefreshing(false);
    }
  };

  const activePlatformReport: PlatformAccountReport | null = React.useMemo(() => {
    if (!selectedPlatform || !report) return null;
    return report.platforms.find((p) => p.platform === selectedPlatform) ?? null;
  }, [report, selectedPlatform]);

  const lastUpdatedLabel = React.useMemo(() => {
    if (!report?.generatedAt) return null;
    return new Date(report.generatedAt).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [report?.generatedAt]);

  return (
    <Card className="rounded-xl border-border/80 bg-card overflow-hidden">
      <CardHeader className="flex flex-col gap-3 border-b border-border/60 pb-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
            <BarChart3 className="size-4" />
          </div>
          <CardTitle className="text-sm font-semibold">Platform Report</CardTitle>
          {lastUpdatedLabel && (
            <span
              aria-live="polite"
              className="hidden sm:inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/25 px-2 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums"
            >
              <span className="size-1.5 rounded-full bg-emerald-500" />
              <span>Updated {lastUpdatedLabel}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date range selector */}
          <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={range === opt.value}
                onClick={() => setRange(opt.value)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  range === opt.value
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                aria-label="Report start date"
                value={customStart}
                max={customEnd}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-7 w-[130px] px-2 text-[11px] bg-background"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <Input
                type="date"
                aria-label="Report end date"
                value={customEnd}
                min={customStart}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-7 w-[130px] px-2 text-[11px] bg-background"
              />
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isFetching || syncMutation.isPending}
            onClick={() => void syncMutation.mutateAsync()}
            className="h-7 gap-1.5 px-2.5 text-[11px] cursor-pointer"
          >
            <TrendingUp className={cn('size-3', syncMutation.isPending && 'animate-pulse')} />
            <span>{syncMutation.isPending ? 'Syncing...' : 'Sync Metrics'}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Refresh platform report"
            disabled={isFetching || isForceRefreshing}
            onClick={() => void handleForceRefresh()}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RefreshCw
              className={cn('size-3.5', (isFetching || isForceRefreshing) && 'animate-spin')}
            />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 pt-4">
        {!isCustomValid && (
          <div className="flex items-center gap-2 rounded-lg border border-orange-500/35 bg-orange-500/[0.06] px-3 py-2 text-xs text-orange-600 dark:text-orange-400">
            <AlertCircle className="size-3.5 shrink-0" />
            <span>Select a valid start and end date to load custom report data.</span>
          </div>
        )}

        {isError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <div className="flex items-center gap-2">
              <AlertCircle className="size-3.5 shrink-0" />
              <span>{getErrorDescription(error, 'Unable to load platform report.')}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              className="h-6 px-2 text-[11px] cursor-pointer"
            >
              Retry
            </Button>
          </div>
        )}

        {/* 4 Compact KPI Summary Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiTile
            label="Total Reach"
            value={isLoading ? '...' : formatCompactMetric(report?.kpis.totalReach)}
            icon={<Eye className="size-3.5 text-muted-foreground" />}
          />
          <KpiTile
            label="Net Audience Growth"
            value={isLoading ? '...' : formatSignedDelta(report?.kpis.netFollowers)}
            valueClassName={
              report?.kpis.netFollowers !== null &&
              report?.kpis.netFollowers !== undefined &&
              report.kpis.netFollowers !== 0
                ? report.kpis.netFollowers > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
                : undefined
            }
            icon={<Users className="size-3.5 text-muted-foreground" />}
          />
          <KpiTile
            label="Published Posts"
            value={isLoading ? '...' : formatMetric(report?.kpis.totalPosts ?? 0)}
            icon={<Share2 className="size-3.5 text-muted-foreground" />}
          />
          <KpiTile
            label="Avg Engagement"
            value={
              isLoading
                ? '...'
                : report?.kpis.avgEngagement !== null && report?.kpis.avgEngagement !== undefined
                  ? report.kpis.avgEngagement.toFixed(1)
                  : '—'
            }
            icon={<Heart className="size-3.5 text-muted-foreground" />}
          />
        </div>

        {/* Actionable Next Steps (What to do next) */}
        {!isLoading && report && report.insights.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-orange-500" />
              <span>Recommended Next Actions</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {report.insights.map((insight) => (
                <div
                  key={insight.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'size-1.5 rounded-full shrink-0',
                          insight.type === 'winner' && 'bg-emerald-500',
                          insight.type === 'opportunity' && 'bg-orange-500',
                          insight.type === 'cadence' && 'bg-blue-500',
                          insight.type === 'permission' && 'bg-amber-400',
                        )}
                      />
                      <span className="text-xs font-semibold text-foreground truncate">
                        {insight.title}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      {insight.detail}
                    </p>
                  </div>

                  {insight.ctaHref && insight.ctaLabel && (
                    <Link href={insight.ctaHref} className="shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-[11px] cursor-pointer"
                      >
                        {insight.ctaLabel}
                      </Button>
                    </Link>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Clickable Platform Selector Cards */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">Channels</span>
            {selectedPlatform && (
              <button
                type="button"
                onClick={() => setSelectedPlatform(null)}
                className="text-[11px] font-medium text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                Show all platforms
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[...(report?.platforms ?? [])]
              .sort((a, b) => {
                const rank = (p: PlatformAccountReport) => {
                  if (p.comingSoon) return 3;
                  if (p.platform === 'linkedin') return 2;
                  return p.connected ? 0 : 1;
                };
                return rank(a) - rank(b);
              })
              .map((item) => {
                const meta = PLATFORM_LABELS[item.platform];
                const isUnderDevelopment = item.platform === 'linkedin';
                const isSelected = selectedPlatform === item.platform;
                const isDisabled = item.comingSoon || isUnderDevelopment;

                return (
                  <button
                    key={item.platform}
                    type="button"
                    disabled={isDisabled}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedPlatform((prev) => (prev === item.platform ? null : item.platform))
                    }
                    className={cn(
                      'flex flex-col gap-2.5 rounded-xl border p-3.5 text-left transition-colors',
                      isDisabled
                        ? 'border-border/50 bg-muted/20 opacity-60 cursor-not-allowed'
                        : isSelected
                          ? 'border-orange-500/60 bg-orange-500/[0.04] cursor-pointer'
                          : 'border-border/70 bg-background/60 hover:border-border hover:bg-muted/25 cursor-pointer',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <PlatformBrandIcon
                          platform={meta.brand}
                          className="size-6 rounded-md shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground truncate">
                            {meta.label}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {item.comingSoon
                              ? 'Coming soon'
                              : isUnderDevelopment
                                ? 'Under development'
                                : item.connected
                                  ? item.accountName || 'Connected'
                                  : 'Not connected'}
                          </div>
                        </div>
                      </div>

                      {item.comingSoon ? (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] px-1.5 py-0 text-muted-foreground shrink-0"
                        >
                          Soon
                        </Badge>
                      ) : isUnderDevelopment ? (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] px-1.5 py-0 text-muted-foreground shrink-0"
                        >
                          Under dev
                        </Badge>
                      ) : (
                        <span className="text-xs font-semibold tabular-nums text-foreground shrink-0">
                          {item.postsPublished}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 border-t border-border/50 pt-2 text-[11px]">
                      <div>
                        <div className="text-[10px] text-muted-foreground">Eng.</div>
                        <div className="font-medium tabular-nums text-foreground">
                          {isDisabled ? '—' : formatCompactMetric(item.totalEngagement)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">{meta.reachLabel}</div>
                        <div className="font-medium tabular-nums text-foreground">
                          {isDisabled ? '—' : formatCompactMetric(item.accountReach)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-muted-foreground">
                          {item.audienceLabel ?? meta.audienceLabel}
                        </div>
                        <div className="font-medium tabular-nums text-foreground">
                          {isDisabled ? '—' : formatCompactMetric(item.followersCount)}
                        </div>
                      </div>
                    </div>

                    {!isDisabled && item.connected && item.insights.scopeNotice && (
                      <div
                        className="flex items-start gap-1.5 rounded-md border border-amber-500/35 bg-amber-500/[0.06] px-2 py-1.5 text-[10px] leading-snug text-amber-700 dark:text-amber-400"
                        title={item.insights.scopeNotice}
                      >
                        <AlertCircle className="size-3 shrink-0 mt-px" />
                        <span className="line-clamp-2">{item.insights.scopeNotice}</span>
                      </div>
                    )}
                  </button>
                );
              })}
          </div>
        </div>

        {/* Selected Platform Account Detail Panel */}
        {activePlatformReport && (
          <div className="rounded-xl border border-border/80 bg-muted/15 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PlatformBrandIcon
                  platform={PLATFORM_LABELS[activePlatformReport.platform].brand}
                  className="size-6 rounded-md"
                />
                <span className="text-xs font-semibold text-foreground">
                  {PLATFORM_LABELS[activePlatformReport.platform].label} Account Report
                </span>
                {activePlatformReport.accountName && (
                  <span className="text-[11px] text-muted-foreground">
                    · {activePlatformReport.accountName}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                <span>
                  Avg/post:{' '}
                  <strong className="text-foreground">
                    {activePlatformReport.avgEngagementPerPost !== null
                      ? activePlatformReport.avgEngagementPerPost.toFixed(1)
                      : '—'}
                  </strong>
                </span>
                <span>
                  {PLATFORM_LABELS[activePlatformReport.platform].audienceLabel}:{' '}
                  <strong className="text-foreground">
                    {formatMetric(activePlatformReport.followersCount)}
                  </strong>
                </span>
                <span>
                  {PLATFORM_LABELS[activePlatformReport.platform].reachLabel}:{' '}
                  <strong className="text-foreground">
                    {formatCompactMetric(activePlatformReport.accountReach)}
                  </strong>
                </span>
                <span>
                  Delta:{' '}
                  <strong
                    className={cn(
                      activePlatformReport.followerDelta !== null &&
                        activePlatformReport.followerDelta > 0 &&
                        'text-emerald-600 dark:text-emerald-400',
                      activePlatformReport.followerDelta !== null &&
                        activePlatformReport.followerDelta < 0 &&
                        'text-red-600 dark:text-red-400',
                    )}
                  >
                    {formatSignedDelta(activePlatformReport.followerDelta)}
                  </strong>
                </span>
              </div>
            </div>

            {/* Platform-Specific Deep Analytics */}
            <PlatformInsightsGrid report={activePlatformReport} />

            <MediaBreakdown items={activePlatformReport.insights.mediaBreakdown ?? []} />

            <DailyTrendChart
              points={activePlatformReport.insights.dailySeries ?? []}
              audienceLabel={activePlatformReport.audienceLabel}
            />

            {activePlatformReport.insights.scopeNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/70 px-3 py-2 text-[11px] text-muted-foreground">
                <span>{activePlatformReport.insights.scopeNotice}</span>
                {(activePlatformReport.platform === 'youtube' ||
                  activePlatformReport.platform === 'instagram' ||
                  activePlatformReport.platform === 'linkedin') && (
                  <Link
                    href="/dashboard/integrations"
                    className="font-medium text-orange-600 dark:text-orange-400 hover:underline shrink-0"
                  >
                    Reconnect in Integrations
                  </Link>
                )}
              </div>
            )}

            {activePlatformReport.topPosts.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No published posts in this period for{' '}
                {PLATFORM_LABELS[activePlatformReport.platform].label}.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {activePlatformReport.topPosts.map((post) => (
                  <PlatformPostCard key={post.id} post={post} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Top 10 Ranked Posts Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Award className="size-3.5 text-orange-500" />
              <span>
                Top 10 Posts
                {selectedPlatform ? ` · ${PLATFORM_LABELS[selectedPlatform].label}` : ''}
              </span>
            </div>
            <span
              title="Score = likes + comments×2 + shares×3 + saves×2 + views×0.1"
              className="text-[11px] text-muted-foreground"
            >
              Weighted engagement ranking
            </span>
          </div>

          {isLoading ? (
            <div className="h-48 w-full animate-pulse rounded-lg bg-muted/30" />
          ) : !report || report.topPosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/70 py-10 text-center">
              <span className="text-xs text-muted-foreground">
                No published posts found in this date range.
              </span>
              <Link href="/dashboard/ai-studio">
                <Button variant="outline" size="sm" className="h-7 text-xs cursor-pointer">
                  Create &amp; publish a post
                </Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border/70 divide-y divide-border/50">
              <div
                className="flex items-center gap-2.5 bg-muted/20 px-3 py-1.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
                aria-hidden="true"
              >
                <span className="w-5 shrink-0 text-center">#</span>
                <span className="min-w-0 flex-1">Post</span>
                <div className={`${TOP10_METRICS_GRID} text-right`}>
                  <span className="justify-self-end">Likes</span>
                  <span className="justify-self-end">Comments</span>
                  <span className="justify-self-end">Shares</span>
                  <span className="justify-self-end">Saves</span>
                  <span className="justify-self-end">Views</span>
                </div>
                <span className="hidden w-10 shrink-0 text-right sm:block">Score</span>
                <span className={`${TOP10_ACTIONS_WIDTH} hidden sm:block`} />
              </div>

              {report.topPosts.map((post) => (
                <TopPostRow key={post.id} post={post} />
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function PlatformInsightsGrid({ report }: { report: PlatformAccountReport }) {
  const { insights, platform } = report;

  if (platform === 'youtube') {
    const netSubs =
      insights.subscribersGained !== null || insights.subscribersLost !== null
        ? (insights.subscribersGained ?? 0) - (insights.subscribersLost ?? 0)
        : null;
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        <InsightStat label="Subscribers" value={formatMetric(report.followersCount)} />
        <InsightStat
          label="Subs gained / lost"
          value={
            insights.subscribersGained !== null || insights.subscribersLost !== null
              ? `+${insights.subscribersGained ?? 0} / −${insights.subscribersLost ?? 0}${netSubs !== null ? ` (${formatSignedDelta(netSubs)})` : ''}`
              : '—'
          }
        />
        <InsightStat label="Views (period)" value={formatCompactMetric(insights.views)} />
        <InsightStat
          label="Channel views (all time)"
          value={formatCompactMetric(insights.channelViewsTotal)}
        />
        <InsightStat label="Likes (period)" value={formatCompactMetric(insights.reactionsTotal)} />
        <InsightStat
          label="Comments (period)"
          value={formatCompactMetric(insights.commentsTotal)}
        />
        <InsightStat label="Watch time" value={formatWatchTime(insights.watchTimeMinutes)} />
        <InsightStat
          label="Avg view duration"
          value={formatDurationSec(insights.avgViewDurationSec)}
        />
        <InsightStat
          label="Avg video length"
          value={formatDurationSec(insights.avgContentDurationSec)}
        />
        <InsightStat label="Videos on channel" value={formatMetric(insights.channelVideoCount)} />
        <InsightStat
          label="Eng. Rate"
          value={insights.engagementRatePct !== null ? `${insights.engagementRatePct}%` : '—'}
        />
      </div>
    );
  }

  if (platform === 'instagram') {
    const hasFollowSplit =
      insights.followersReachedPct !== null && insights.nonFollowersReachedPct !== null;
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <InsightStat label="Followers" value={formatMetric(report.followersCount)} />
          <InsightStat label="Reach (period)" value={formatCompactMetric(report.accountReach)} />
          <InsightStat label="Views / plays" value={formatCompactMetric(insights.views)} />
          <InsightStat label="Profile visits" value={formatCompactMetric(insights.profileVisits)} />
          <InsightStat label="Saves" value={formatCompactMetric(insights.savesTotal)} />
          <InsightStat label="Shares" value={formatCompactMetric(insights.sharesTotal)} />
          <InsightStat label="Comments" value={formatCompactMetric(insights.commentsTotal)} />
          <InsightStat label="Media on account" value={formatMetric(insights.mediaCountTotal)} />
          <InsightStat
            label="Stories (24h)"
            value={
              insights.storyCount !== null
                ? `${insights.storyCount} · ${formatCompactMetric(insights.storyViews ?? insights.storyReach)} views`
                : '—'
            }
          />
          <InsightStat
            label="Eng. Rate"
            value={insights.engagementRatePct !== null ? `${insights.engagementRatePct}%` : '—'}
          />
        </div>
        {hasFollowSplit && (
          <div className="flex flex-col gap-1 rounded-lg border border-border/60 bg-background/70 px-3 py-2">
            <span className="text-[10px] text-muted-foreground">
              Reach split — followers {insights.followersReachedPct}% / non-followers{' '}
              {insights.nonFollowersReachedPct}%
            </span>
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted/50">
              <div
                style={{ width: `${insights.followersReachedPct}%` }}
                className="bg-orange-500"
              />
              <div
                style={{ width: `${insights.nonFollowersReachedPct}%` }}
                className="bg-zinc-400 dark:bg-zinc-600"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  if (platform === 'linkedin') {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        <InsightStat label="Connections" value={formatMetric(report.followersCount)} />
        <InsightStat
          label="Impressions (period)"
          value={formatCompactMetric(insights.views ?? report.accountReach)}
        />
        <InsightStat label="Reactions" value={formatCompactMetric(insights.reactionsTotal)} />
        <InsightStat label="Comments" value={formatCompactMetric(insights.commentsTotal)} />
        <InsightStat label="Shares" value={formatCompactMetric(insights.sharesTotal)} />
        <InsightStat
          label="Search appearances"
          value={formatCompactMetric(insights.searchAppearances)}
        />
        <InsightStat
          label="Eng. Rate"
          value={insights.engagementRatePct !== null ? `${insights.engagementRatePct}%` : '—'}
        />
      </div>
    );
  }

  return null;
}

function MediaBreakdown({ items }: { items: PlatformMediaBreakdownItem[] }) {
  if (!items || items.length === 0) return null;
  const engagementOf = (i: PlatformMediaBreakdownItem) =>
    i.likes + i.comments * 2 + i.shares * 3 + i.saves * 2;
  const max = Math.max(1, ...items.map(engagementOf));
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-medium text-muted-foreground">
        Content breakdown — this period
      </div>
      <div className="flex flex-col gap-1.5">
        {items.map((item) => (
          <div key={item.mediaType} className="flex items-center gap-2.5 text-[11px]">
            <span className="w-24 shrink-0 font-medium text-foreground truncate">{item.label}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/50">
              <div
                className="h-full rounded-full bg-orange-500"
                style={{ width: `${Math.max(4, (engagementOf(item) / max) * 100)}%` }}
              />
            </div>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {item.count} · {formatCompactMetric(item.views)} views ·{' '}
              {formatCompactMetric(engagementOf(item))} eng
              {item.saves > 0 ? ` · ${formatCompactMetric(item.saves)} saves` : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

type TrendMetric = 'engagement' | 'views' | 'audience';

function DailyTrendChart({
  points,
  audienceLabel,
}: {
  points: PlatformDailyPoint[];
  audienceLabel: string;
}) {
  const [metric, setMetric] = React.useState<TrendMetric>('engagement');
  const data = React.useMemo(
    () =>
      points.map((point) => ({
        date: point.date,
        label: point.date.slice(5),
        engagement: point.engagement,
        views: point.views,
        audience:
          point.audienceGained !== null || point.audienceLost !== null
            ? (point.audienceGained ?? 0) - (point.audienceLost ?? 0)
            : point.audienceCount,
      })),
    [points],
  );
  const hasAudience = data.some((d) => d.audience !== null && d.audience !== undefined);
  const effectiveMetric: TrendMetric =
    metric === 'audience' && !hasAudience ? 'engagement' : metric;

  if (data.length === 0) return null;

  const tabs: Array<{ value: TrendMetric; label: string }> = [
    { value: 'engagement', label: 'Engagement' },
    { value: 'views', label: 'Views' },
    ...(hasAudience ? [{ value: 'audience' as TrendMetric, label: audienceLabel }] : []),
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-muted-foreground">
          {data.length > 31 ? 'Weekly trend' : 'Daily trend'} — live platform data
        </span>
        <div className="inline-flex items-center rounded-md border border-border/70 bg-muted/30 p-0.5">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={effectiveMetric === tab.value}
              onClick={() => setMetric(tab.value)}
              className={cn(
                'rounded px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                effectiveMetric === tab.value
                  ? 'bg-background text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-[180px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border/50" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              fontSize={10}
              minTickGap={24}
              className="fill-muted-foreground"
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              fontSize={10}
              width={44}
              className="fill-muted-foreground"
              tickFormatter={(v: number) => formatCompactMetric(v)}
            />
            <Tooltip
              formatter={(value: unknown) => [
                formatMetric(typeof value === 'number' ? value : null),
                effectiveMetric,
              ]}
              labelFormatter={(label: unknown, payload: unknown) => {
                const rows = payload as Array<{ payload?: { date?: string } }> | undefined;
                return rows?.[0]?.payload?.date ?? String(label ?? '');
              }}
              contentStyle={{
                background: 'var(--background)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontSize: 11,
              }}
            />
            <Area
              type="monotone"
              dataKey={effectiveMetric}
              stroke="#f97316"
              fill="#f97316"
              fillOpacity={0.18}
              strokeWidth={2}
              connectNulls
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function InsightStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border/60 bg-background/70 px-3 py-2">
      <span className="text-[10px] text-muted-foreground">{label}</span>
      <span className="text-xs font-semibold tabular-nums text-foreground">{value}</span>
    </div>
  );
}

function KpiTile({
  label,
  value,
  icon,
  valueClassName,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-background/60 p-3.5">
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{label}</span>
        {icon}
      </div>
      <div
        className={cn(
          'text-lg font-semibold tracking-tight tabular-nums text-foreground',
          valueClassName,
        )}
      >
        {value}
      </div>
    </div>
  );
}

function PostActions({
  post,
  compact = false,
  variant = 'chips',
}: {
  post: RankedPostItem;
  compact?: boolean;
  variant?: 'chips' | 'icons';
}) {
  const router = useRouter();
  const sourceLabel = PLATFORM_LABELS[post.platform].label;

  const go = (intent: AnalyticsHandoffIntent, targetPlatform: AITargetPlatform) => {
    saveAnalyticsHandoff({
      intent,
      sourcePlatform: post.platform,
      targetPlatform,
      content: post.content || post.contentPreview,
      title: post.title,
      metrics: {
        likes: post.likesCount,
        comments: post.commentsCount,
        shares: post.sharesCount,
        saves: post.savesCount,
        views: post.viewCount,
        score: post.engagementScore,
      },
    });
    router.push('/dashboard/ai-studio');
  };

  const others = AI_PLATFORMS.filter((p) => p !== post.platform);

  if (variant === 'icons') {
    const iconBtnCls =
      'flex size-7 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/40 transition-colors cursor-pointer';
    return (
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          className={iconBtnCls}
          title={`Remix this ${sourceLabel} post in AI Studio`}
          aria-label={`Remix this ${sourceLabel} post in AI Studio`}
          onClick={() => go('remix', post.platform)}
        >
          <Repeat2 className="size-3.5 text-orange-500" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            className={iconBtnCls}
            title="Repurpose for another platform in AI Studio"
            aria-label="Repurpose this post for another platform in AI Studio"
          >
            <Shuffle className="size-3.5 text-orange-500" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {others.map((op) => (
              <DropdownMenuItem
                key={op}
                onClick={() => go('repurpose', op)}
                className="cursor-pointer text-xs"
              >
                <PlatformBrandIcon
                  platform={PLATFORM_LABELS[op].brand}
                  className="size-4 rounded-sm"
                />
                For {PLATFORM_LABELS[op].label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          className={iconBtnCls}
          title="Add to Tone DNA (sample + source URL) in AI Studio"
          aria-label="Add this post to Tone DNA in AI Studio"
          onClick={() => go('tone-sample', post.platform)}
        >
          <Dna className="size-3.5 text-orange-500" />
        </button>
      </div>
    );
  }

  const btnCls =
    'inline-flex h-6 items-center gap-1 rounded-full border border-border/50 bg-muted/20 px-2.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/45 transition-colors cursor-pointer';

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!compact && (
        <span className="text-[10px] font-medium text-muted-foreground/80 mr-0.5">AI Studio:</span>
      )}
      <button type="button" className={btnCls} onClick={() => go('remix', post.platform)}>
        <Repeat2 className="size-3 text-orange-500" />
        Remix for {sourceLabel}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger className={btnCls}>
          <Shuffle className="size-3 text-orange-500" />
          Repurpose
          <ChevronDown className="size-3 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          {others.map((p) => (
            <DropdownMenuItem
              key={p}
              onClick={() => go('repurpose', p)}
              className="cursor-pointer text-xs"
            >
              <PlatformBrandIcon
                platform={PLATFORM_LABELS[p].brand}
                className="size-4 rounded-sm"
              />
              For {PLATFORM_LABELS[p].label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <button type="button" className={btnCls} onClick={() => go('tone-sample', post.platform)}>
        <Dna className="size-3 text-orange-500" />
        Tone DNA sample
      </button>
    </div>
  );
}

function PostMetricStrip({ post }: { post: RankedPostItem }) {
  const meta = PLATFORM_LABELS[post.platform];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
      <span className="inline-flex items-center gap-1">
        <Heart className="size-3" /> {formatCompactMetric(post.likesCount)}{' '}
        <span className="hidden sm:inline">{meta.likesLabel}</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <MessageCircle className="size-3" /> {formatCompactMetric(post.commentsCount)}
      </span>
      <span className="inline-flex items-center gap-1">
        <Share2 className="size-3" /> {formatCompactMetric(post.sharesCount)}
      </span>
      {post.savesCount !== null && (
        <span className="inline-flex items-center gap-1">
          <Bookmark className="size-3" /> {formatCompactMetric(post.savesCount)}
        </span>
      )}
      <span className="inline-flex items-center gap-1">
        <Eye className="size-3" /> {formatCompactMetric(post.viewCount)}{' '}
        <span className="hidden sm:inline">{meta.reachLabel.toLowerCase()}</span>
      </span>
    </div>
  );
}

function PlatformPostCard({ post }: { post: RankedPostItem }) {
  const meta = PLATFORM_LABELS[post.platform];
  const typeLabel = mediaTypeLabel(post);
  const preview = (
    <>
      <div className="flex items-start gap-2.5">
        {post.thumbnailUrl ? (
          <img
            src={post.thumbnailUrl}
            alt=""
            loading="lazy"
            className="size-11 shrink-0 rounded-md object-cover border border-border/60"
          />
        ) : (
          <PlatformBrandIcon platform={meta.brand} className="size-9 shrink-0 rounded-md" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-orange-600 dark:text-orange-400 tabular-nums">
              #{post.rank}
              {typeLabel && (
                <Badge variant="outline" className="rounded-full px-1.5 py-0 text-[10px]">
                  {typeLabel}
                </Badge>
              )}
            </span>
            <span className="font-medium tabular-nums text-muted-foreground">
              {post.engagementScore.toFixed(1)} pts
            </span>
          </div>
          <p className="text-xs text-foreground line-clamp-2">{post.contentPreview}</p>
        </div>
      </div>
      <PostMetricStrip post={post} />
    </>
  );

  const previewCls =
    'flex flex-col justify-between gap-1.5 rounded-md p-0.5 hover:bg-muted/25 transition-colors';

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border/70 bg-card p-2.5">
      {post.dbPostId ? (
        <Link
          href={`/dashboard/ai-studio?postId=${encodeURIComponent(post.dbPostId)}`}
          className={previewCls}
        >
          {preview}
        </Link>
      ) : post.externalUrl ? (
        <a href={post.externalUrl} target="_blank" rel="noopener noreferrer" className={previewCls}>
          {preview}
        </a>
      ) : (
        <div className="flex flex-col justify-between gap-1.5">{preview}</div>
      )}
      <div className="border-t border-border/50 pt-1.5">
        <PostActions post={post} compact />
      </div>
    </div>
  );
}

const TOP10_METRICS_GRID =
  'hidden w-[304px] shrink-0 grid-cols-[52px_68px_52px_44px_56px] items-center gap-2 lg:grid';
const TOP10_ACTIONS_WIDTH = 'w-[92px] shrink-0';

function TopPostRow({ post }: { post: RankedPostItem }) {
  const meta = PLATFORM_LABELS[post.platform];
  const typeLabel = mediaTypeLabel(post);

  const previewInner = (
    <>
      {post.thumbnailUrl ? (
        <img
          src={post.thumbnailUrl}
          alt=""
          loading="lazy"
          className="size-9 shrink-0 rounded-md object-cover border border-border/60"
        />
      ) : (
        <PlatformBrandIcon platform={meta.brand} className="size-8 shrink-0 rounded-md" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground truncate group-hover:underline">
          {post.contentPreview}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-muted-foreground tabular-nums">
          <span>{meta.label}</span>
          <span aria-hidden="true">·</span>
          <span>
            {post.publishAt
              ? new Date(post.publishAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : '—'}
          </span>
          {typeLabel && (
            <span className="rounded border border-border/70 bg-muted/30 px-1 py-px text-[9px] font-medium leading-tight">
              {typeLabel}
            </span>
          )}
          {post.externalUrl && (
            <ExternalLink className="size-2.5" aria-label="Open published post" />
          )}
        </p>
        <div className="mt-1 lg:hidden">
          <PostMetricStrip post={post} />
        </div>
      </div>
    </>
  );

  const previewCls = 'group flex min-w-0 flex-1 items-center gap-2.5';

  return (
    <div className="flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-muted/20">
      <span
        className={cn(
          'inline-flex size-5 shrink-0 items-center justify-center rounded-md border text-[10px] font-semibold tabular-nums',
          post.rank === 1
            ? 'border-orange-500/45 bg-orange-500/15 text-orange-600 dark:text-orange-400'
            : 'border-border/70 bg-background text-muted-foreground',
        )}
      >
        {post.rank}
      </span>

      {post.dbPostId ? (
        <Link
          href={`/dashboard/ai-studio?postId=${encodeURIComponent(post.dbPostId)}`}
          className={previewCls}
        >
          {previewInner}
        </Link>
      ) : post.externalUrl ? (
        <a href={post.externalUrl} target="_blank" rel="noopener noreferrer" className={previewCls}>
          {previewInner}
        </a>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5">{previewInner}</div>
      )}

      <div
        className={`${TOP10_METRICS_GRID} text-[11px] tabular-nums text-muted-foreground`}
        aria-label="Engagement metrics"
      >
        <span
          className="inline-flex items-center justify-end gap-1 justify-self-end"
          title={meta.likesLabel}
        >
          <Heart className="size-3 shrink-0" />
          {formatCompactMetric(post.likesCount)}
        </span>
        <span
          className="inline-flex items-center justify-end gap-1 justify-self-end"
          title="Comments"
        >
          <MessageCircle className="size-3 shrink-0" />
          {formatCompactMetric(post.commentsCount)}
        </span>
        <span
          className="inline-flex items-center justify-end gap-1 justify-self-end"
          title="Shares"
        >
          <Share2 className="size-3 shrink-0" />
          {formatCompactMetric(post.sharesCount)}
        </span>
        <span className="inline-flex items-center justify-end gap-1 justify-self-end" title="Saves">
          <Bookmark className="size-3 shrink-0" />
          {formatCompactMetric(post.savesCount)}
        </span>
        <span
          className="inline-flex items-center justify-end gap-1 justify-self-end"
          title={meta.reachLabel}
        >
          <Eye className="size-3 shrink-0" />
          {formatCompactMetric(post.viewCount)}
        </span>
      </div>

      <div className="hidden w-10 shrink-0 text-right leading-tight sm:block">
        <div className="text-xs font-semibold tabular-nums text-foreground">
          {post.engagementScore.toFixed(1)}
        </div>
        <div className="text-[9px] uppercase tracking-wide text-muted-foreground">score</div>
      </div>

      <PostActions post={post} variant="icons" />
    </div>
  );
}
