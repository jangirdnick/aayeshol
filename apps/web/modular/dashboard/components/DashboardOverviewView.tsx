'use client';

import * as React from 'react';
import Link from 'next/link';
import type { AITargetPlatform, ConnectedSocialAccount } from '@aayeshol/types';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  ExternalLink,
  Layers,
  Plus,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, XAxis } from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { stripHtmlToText } from '@/components/ui/rich-text-editor';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import { useSocialAccountsQuery } from '@/modular/integrations';
import { useAuthStore } from '@/modular/account';
import { getWorkspacePreferences } from '@/modular/settings';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { cn } from '@/lib/utils';
import { useDashboardSummaryQuery } from '../hooks/use-dashboard-summary';
import { PublishingHeatmapCard } from './PublishingHeatmapCard';
import { PlatformReportSection } from './PlatformReportSection';

type RangeOption = 7 | 14 | 30;
type SeriesKey = 'published' | 'scheduled' | 'publishing' | 'draft' | 'failed';

const PLATFORM_META: Record<
  AITargetPlatform,
  { label: string; brand: SupportedPlatformId; barColor: string; soon?: boolean }
> = {
  linkedin: { label: 'LinkedIn', brand: 'LINKEDIN', barColor: '#0A66C2' },
  instagram: { label: 'Instagram', brand: 'INSTAGRAM', barColor: '#E1306C' },
  youtube: { label: 'YouTube', brand: 'YOUTUBE', barColor: '#FF0000' },
  twitter: { label: 'X', brand: 'X_TWITTER', barColor: '#71717A', soon: true },
};

const SERIES_META: Record<SeriesKey, { label: string; color: string; dotClass: string }> = {
  published: { label: 'Published', color: '#10b981', dotClass: 'bg-emerald-500' },
  scheduled: { label: 'Scheduled', color: '#3b82f6', dotClass: 'bg-blue-500' },
  publishing: { label: 'Publishing', color: '#f59e0b', dotClass: 'bg-amber-400' },
  draft: { label: 'Draft', color: '#71717a', dotClass: 'bg-zinc-400' },
  failed: { label: 'Failed', color: '#ef4444', dotClass: 'bg-red-500' },
};

const ACTIVITY_CHART_CONFIG = {
  published: {
    label: 'Published',
    color: '#10b981',
  },
  scheduled: {
    label: 'Scheduled',
    color: '#3b82f6',
  },
  publishing: {
    label: 'Publishing',
    color: '#f59e0b',
  },
  draft: {
    label: 'Draft',
    color: '#71717a',
  },
  failed: {
    label: 'Failed',
    color: '#ef4444',
  },
} satisfies ChartConfig;

const STATUS_DOT: Record<string, string> = {
  PUBLISHED: 'bg-emerald-500',
  SCHEDULED: 'bg-blue-500',
  DRAFT: 'bg-zinc-400',
  FAILED: 'bg-red-500',
  PUBLISHING: 'bg-amber-400',
};

function formatShortDate(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  if (!y || !m || !d) return yyyyMmDd;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getTokenHealth(account?: ConnectedSocialAccount, soon?: boolean) {
  if (soon) {
    return {
      status: 'soon' as const,
      label: 'Soon',
      sublabel: 'Coming soon',
      pct: 0,
      barClass: 'bg-muted/40',
      textClass: 'text-muted-foreground',
      dotClass: 'bg-zinc-400',
    };
  }
  if (!account) {
    return {
      status: 'disconnected' as const,
      label: 'Offline',
      sublabel: 'Connect account',
      pct: 0,
      barClass: 'bg-muted/40',
      textClass: 'text-muted-foreground',
      dotClass: 'bg-zinc-400',
    };
  }

  if (!account.tokenExpiresAt) {
    return {
      status: 'healthy' as const,
      label: account.hasRefreshToken ? 'Auto-refresh' : 'Active',
      sublabel: account.name || account.email || 'Connected',
      pct: 100,
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
      dotClass: 'bg-emerald-500',
    };
  }

  const diffMs = new Date(account.tokenExpiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs)) {
    return {
      status: 'healthy' as const,
      label: 'Active',
      sublabel: account.name || account.email || 'Connected',
      pct: 100,
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
      dotClass: 'bg-emerald-500',
    };
  }

  if (diffMs <= 0) {
    return {
      status: 'expired' as const,
      label: 'Expired',
      sublabel: 'Reconnect required',
      pct: 100,
      barClass: 'bg-red-500',
      textClass: 'text-red-600 dark:text-red-400',
      dotClass: 'bg-red-500',
    };
  }

  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const totalDays = Math.floor(totalHours / 24);
  const timeLabel = totalDays >= 1 ? `${totalDays}d left` : `${Math.max(1, totalHours)}h left`;
  // Normalize against a 60-day OAuth token window for visual health bar
  const pct = Math.min(100, Math.max(10, Math.round((diffMs / (60 * 86_400_000)) * 100)));

  if (totalDays <= 7) {
    return {
      status: 'warning' as const,
      label: timeLabel,
      sublabel: account.hasRefreshToken ? 'Auto-refresh ready' : 'Expiring soon',
      pct,
      barClass: 'bg-orange-500',
      textClass: 'text-orange-600 dark:text-orange-400',
      dotClass: 'bg-orange-500',
    };
  }

  return {
    status: 'healthy' as const,
    label: timeLabel,
    sublabel: account.name || account.email || 'Connected',
    pct,
    barClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    dotClass: 'bg-emerald-500',
  };
}

export function DashboardOverviewView() {
  const [days, setDays] = React.useState<RangeOption>(14);
  const [recentFilter, setRecentFilter] = React.useState<
    'ALL' | 'PUBLISHED' | 'SCHEDULED' | 'DRAFT' | 'FAILED'
  >('ALL');
  const [activeSeries, setActiveSeries] = React.useState<Record<SeriesKey, boolean>>({
    published: true,
    scheduled: true,
    publishing: true,
    draft: true,
    failed: true,
  });

  const userId = useAuthStore((state) => state.user?.id);
  const timezone = React.useMemo(() => getWorkspacePreferences(userId).defaultTimezone, [userId]);

  const { data: summary, isLoading, isError, refetch } = useDashboardSummaryQuery(days, timezone);
  const { data: socialAccounts = [] } = useSocialAccountsQuery();

  const accountByBrand = React.useMemo(() => {
    const map = new Map<string, ConnectedSocialAccount>();
    for (const acc of socialAccounts) {
      map.set(acc.provider, acc);
    }
    return map;
  }, [socialAccounts]);

  const connectedByBrand = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of socialAccounts) {
      map.set(acc.provider, acc.name || acc.email || 'Connected');
    }
    return map;
  }, [socialAccounts]);

  const dailyActivity = summary?.dailyActivity ?? [];

  const totals = summary?.totals ?? {
    published: 0,
    scheduled: 0,
    publishing: 0,
    draft: 0,
    failed: 0,
    upcoming24h: 0,
  };
  const totalPosts =
    totals.published + totals.scheduled + totals.publishing + totals.draft + totals.failed;

  const toggleSeries = (key: SeriesKey) => {
    setActiveSeries((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex flex-col min-h-full w-full">
      {/* Top Header Bar matching AI Studio & Calendar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 md:px-6 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-lg font-semibold tracking-tight text-foreground">
            Dashboard
          </h1>
          <Badge
            variant="outline"
            className="gap-1.5 rounded-full border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground shrink-0"
          >
            <span className="size-1.5 rounded-full bg-foreground/60" />
            <span>{totalPosts} total posts</span>
          </Badge>
          {totals.upcoming24h > 0 && (
            <Badge
              variant="outline"
              className="rounded-full text-xs border-blue-600/30 dark:border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 gap-1"
            >
              <CalendarClock className="size-3" />
              <span>{totals.upcoming24h} in 24h</span>
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
            {([7, 14, 30] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={days === opt}
                onClick={() => setDays(opt)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  days === opt
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt}D
              </button>
            ))}
          </div>

          <Link href="/dashboard/ai-studio">
            <Button size="sm" className="h-8 gap-1.5 text-xs font-medium cursor-pointer">
              <Plus className="size-3.5" />
              <span>New Post</span>
            </Button>
          </Link>
        </div>
      </header>

      <div className="flex flex-col gap-5 p-4 md:p-6">
        {isError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>Unable to load dashboard metrics.</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              className="h-7 gap-1 text-xs cursor-pointer"
            >
              <RefreshCw className="size-3" />
              <span>Retry</span>
            </Button>
          </div>
        )}

        {/* Top Platform Token Health & Expiry Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(['linkedin', 'instagram', 'youtube', 'twitter'] as const).map((platform) => {
            const meta = PLATFORM_META[platform];
            const account = accountByBrand.get(meta.brand);
            const health = getTokenHealth(account, meta.soon);

            return (
              <Link key={platform} href="/dashboard/integrations" className="block group">
                <Card className="rounded-xl border-border/80 bg-card py-0 transition-colors hover:border-border">
                  <CardContent className="flex flex-col gap-3 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlatformBrandIcon
                          platform={meta.brand}
                          className="size-7 rounded-md shrink-0"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground truncate">
                            {health.sublabel}
                          </span>
                        </div>
                      </div>

                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-2 py-0.5 text-[10px] font-medium shrink-0 tabular-nums',
                          health.textClass,
                        )}
                      >
                        <span className={cn('size-1.5 rounded-full', health.dotClass)} />
                        <span>{health.label}</span>
                      </span>
                    </div>

                    {/* Visual Token Lifetime Bar */}
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/70 dark:bg-zinc-900/90">
                      {health.pct > 0 && (
                        <div
                          style={{ width: `${health.pct}%` }}
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            health.barClass,
                          )}
                        />
                      )}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        {/* Row 1: Interactive Activity Chart + Channels & Status */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-8 rounded-xl border-border/80 bg-card">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                  <Activity className="size-4" />
                </div>
                <CardTitle className="text-sm font-semibold">Publishing Activity</CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['published', 'scheduled', 'publishing', 'draft', 'failed'] as const).map(
                  (key) => {
                    const meta = SERIES_META[key];
                    const enabled = activeSeries[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={enabled}
                        onClick={() => toggleSeries(key)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-opacity cursor-pointer',
                          enabled
                            ? 'border-border/70 bg-muted/40 text-foreground'
                            : 'border-border/40 bg-transparent text-muted-foreground opacity-50',
                        )}
                      >
                        <span className={cn('size-1.5 rounded-full', meta.dotClass)} />
                        <span>{meta.label}</span>
                      </button>
                    );
                  },
                )}
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              {isLoading ? (
                <div className="h-56 w-full animate-pulse rounded-lg bg-muted/30" />
              ) : (
                <ChartContainer config={ACTIVITY_CHART_CONFIG} className="h-56 w-full aspect-auto">
                  <AreaChart
                    accessibilityLayer
                    data={dailyActivity}
                    margin={{ left: 12, right: 12, top: 8 }}
                  >
                    <defs>
                      {(['published', 'scheduled', 'publishing', 'draft', 'failed'] as const).map(
                        (key) => (
                          <linearGradient key={key} id={`fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                            <stop
                              offset="5%"
                              stopColor={`var(--color-${key})`}
                              stopOpacity={0.35}
                            />
                            <stop
                              offset="95%"
                              stopColor={`var(--color-${key})`}
                              stopOpacity={0.02}
                            />
                          </linearGradient>
                        ),
                      )}
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" strokeOpacity={0.4} />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      minTickGap={24}
                      tickFormatter={(value) => formatShortDate(String(value))}
                    />
                    <ChartTooltip
                      cursor={false}
                      content={
                        <ChartTooltipContent
                          indicator="line"
                          labelFormatter={(val) => formatShortDate(String(val))}
                        />
                      }
                    />
                    {activeSeries.failed && (
                      <Area
                        dataKey="failed"
                        type="natural"
                        fill="url(#fill-failed)"
                        stroke="var(--color-failed)"
                        strokeWidth={1.75}
                        stackId="a"
                      />
                    )}
                    {activeSeries.draft && (
                      <Area
                        dataKey="draft"
                        type="natural"
                        fill="url(#fill-draft)"
                        stroke="var(--color-draft)"
                        strokeWidth={1.75}
                        stackId="a"
                      />
                    )}
                    {activeSeries.publishing && (
                      <Area
                        dataKey="publishing"
                        type="natural"
                        fill="url(#fill-publishing)"
                        stroke="var(--color-publishing)"
                        strokeWidth={1.75}
                        stackId="a"
                      />
                    )}
                    {activeSeries.scheduled && (
                      <Area
                        dataKey="scheduled"
                        type="natural"
                        fill="url(#fill-scheduled)"
                        stroke="var(--color-scheduled)"
                        strokeWidth={1.75}
                        stackId="a"
                      />
                    )}
                    {activeSeries.published && (
                      <Area
                        dataKey="published"
                        type="natural"
                        fill="url(#fill-published)"
                        stroke="var(--color-published)"
                        strokeWidth={1.75}
                        stackId="a"
                      />
                    )}
                    <ChartLegend content={<ChartLegendContent />} />
                  </AreaChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          {/* 5-Status Pipeline Breakdown + Channels */}
          <Card className="lg:col-span-4 rounded-xl border-border/80 bg-card">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                  <Share2 className="size-4" />
                </div>
                <CardTitle className="text-sm font-semibold">Channels &amp; Status</CardTitle>
              </div>
              <Link
                href="/dashboard/integrations"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <span>Manage</span>
                <ArrowUpRight className="size-3" />
              </Link>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-4">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Published', value: totals.published, dot: 'bg-emerald-500' },
                  { label: 'Scheduled', value: totals.scheduled, dot: 'bg-blue-500' },
                  { label: 'Publishing', value: totals.publishing, dot: 'bg-amber-400' },
                  { label: 'Draft', value: totals.draft, dot: 'bg-zinc-400' },
                  { label: 'Failed', value: totals.failed, dot: 'bg-red-500' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/25 px-2.5 py-1 text-[11px]"
                  >
                    <span className={cn('size-1.5 rounded-full', item.dot)} />
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="font-semibold tabular-nums text-foreground">{item.value}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2.5 border-t border-border/50 pt-3">
                {(summary?.platformBreakdown ?? []).map((row) => {
                  const meta = PLATFORM_META[row.platform];
                  const accountName = connectedByBrand.get(meta.brand);
                  const maxPlatform = Math.max(
                    1,
                    ...(summary?.platformBreakdown ?? []).map((p) => p.total),
                  );
                  const widthPct = row.total > 0 ? Math.max(6, (row.total / maxPlatform) * 100) : 0;

                  return (
                    <div key={row.platform} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlatformBrandIcon
                            platform={meta.brand}
                            className="size-5 rounded-sm shrink-0 px-0.5 py-0"
                          />
                          <span className="font-medium text-foreground">{meta.label}</span>
                          {meta.soon ? (
                            <Badge
                              variant="outline"
                              className="rounded-full text-[10px] px-1.5 py-0 text-muted-foreground"
                            >
                              Soon
                            </Badge>
                          ) : accountName ? (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate max-w-[110px]">
                              {accountName}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Not connected</span>
                          )}
                        </div>
                        <span className="font-medium tabular-nums text-muted-foreground">
                          {row.total}
                        </span>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/40">
                        {widthPct > 0 && (
                          <div
                            style={{ width: `${widthPct}%`, backgroundColor: meta.barColor }}
                            className="h-full rounded-full transition-all duration-300"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Row 2: 12-Month GitHub-Style Activity Heatmap + Peak Hours */}
        <PublishingHeatmapCard
          heatmapDays={summary?.heatmapDays ?? []}
          hourlyActivity={summary?.hourlyActivity ?? []}
          peakWindow={summary?.peakWindow ?? { dayLabel: null, hour: null, count: 0 }}
          isLoading={isLoading}
        />

        {/* Row 2.5: T8 Cross-Platform Performance & Top 10 Report */}
        <PlatformReportSection timezone={timezone} />

        {/* Row 3: Recent Activity Table */}
        <div className="grid grid-cols-1 gap-4">
          <Card className="rounded-xl border-border/80 bg-card overflow-hidden">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                  <Layers className="size-4" />
                </div>
                <CardTitle className="text-sm font-semibold">Recent Activity</CardTitle>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
                  {(['ALL', 'PUBLISHED', 'SCHEDULED', 'DRAFT', 'FAILED'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={recentFilter === status}
                      onClick={() => setRecentFilter(status)}
                      className={cn(
                        'rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                        recentFilter === status
                          ? 'bg-background text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()}
                    </button>
                  ))}
                </div>

                <Link
                  href="/dashboard/calendar"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground pl-1"
                >
                  <span>Calendar</span>
                  <ArrowUpRight className="size-3" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-4">
                  <div className="h-44 animate-pulse rounded-lg bg-muted/30" />
                </div>
              ) : (
                (() => {
                  const filteredRecent = (summary?.recentPosts ?? []).filter((p) =>
                    recentFilter === 'ALL' ? true : p.status === recentFilter,
                  );

                  if (filteredRecent.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                        <span className="text-xs text-muted-foreground">No matching posts</span>
                        <Link href="/dashboard/ai-studio">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs cursor-pointer"
                          >
                            Create post
                          </Button>
                        </Link>
                      </div>
                    );
                  }

                  return (
                    <div className="divide-y divide-border/50">
                      <div className="hidden sm:grid grid-cols-12 gap-3 px-4 py-2 text-[11px] font-medium text-muted-foreground bg-muted/20">
                        <span className="col-span-6">Post</span>
                        <span className="col-span-2">Channel</span>
                        <span className="col-span-2">Time</span>
                        <span className="col-span-2 text-right">Status</span>
                      </div>
                      {filteredRecent.map((post) => {
                        const meta = PLATFORM_META[post.platform];
                        const preview =
                          stripHtmlToText(post.content).trim() || post.title || 'Media post';
                        const timeLabel = new Date(
                          post.publishAt ?? post.updatedAt,
                        ).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        });

                        return (
                          <Link
                            key={post.id}
                            href={`/dashboard/ai-studio?postId=${encodeURIComponent(post.id)}`}
                            className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-3 px-4 py-2.5 hover:bg-muted/30 transition-colors"
                          >
                            <div className="sm:col-span-6 flex items-center gap-2.5 min-w-0">
                              <PlatformBrandIcon
                                platform={meta.brand}
                                className="size-7 rounded-md shrink-0"
                              />
                              <span className="text-xs font-medium text-foreground truncate">
                                {preview}
                              </span>
                            </div>

                            <div className="sm:col-span-2 text-xs text-muted-foreground hidden sm:block">
                              {meta.label}
                            </div>

                            <div className="sm:col-span-2 text-[11px] text-muted-foreground tabular-nums">
                              {timeLabel}
                            </div>

                            <div className="sm:col-span-2 flex items-center sm:justify-end gap-2">
                              {post.externalUrl && (
                                <button
                                  type="button"
                                  aria-label="Open live post"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    window.open(post.externalUrl!, '_blank', 'noopener,noreferrer');
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  <ExternalLink className="size-3" />
                                  <span>Live</span>
                                </button>
                              )}
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                <span
                                  className={cn(
                                    'size-1.5 rounded-full',
                                    STATUS_DOT[post.status] ?? 'bg-zinc-400',
                                  )}
                                />
                                <span>{post.status}</span>
                              </span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
