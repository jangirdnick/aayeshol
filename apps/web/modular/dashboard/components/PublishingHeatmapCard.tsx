'use client';

import * as React from 'react';
import type { DashboardHeatmapDay, DashboardHourlyBucket } from '@aayeshol/types';
import { ArrowUpRight, CalendarDays, Clock, Flame } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface PublishingHeatmapCardProps {
  heatmapDays: DashboardHeatmapDay[];
  hourlyActivity: DashboardHourlyBucket[];
  peakWindow: {
    dayLabel: string | null;
    hour: number | null;
    count: number;
  };
  isLoading: boolean;
}

type HeatmapWindow = '3M' | '6M' | '12M';

const WINDOW_DAYS: Record<HeatmapWindow, number> = {
  '3M': 91,
  '6M': 182,
  '12M': 365,
};

function formatHourLabel(hour: number | null): string {
  if (hour === null || Number.isNaN(hour)) return '—';
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
}

function formatFullDate(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  if (!y || !m || !d) return yyyyMmDd;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getTileColorClass(count: number, maxCount: number): string {
  if (count <= 0) {
    return 'bg-zinc-200/70 dark:bg-zinc-900/90 border-zinc-300/60 dark:border-zinc-800/80';
  }
  const ratio = count / Math.max(1, maxCount);
  if (ratio <= 0.25) {
    return 'bg-orange-500/20 border-orange-500/30';
  }
  if (ratio <= 0.5) {
    return 'bg-orange-500/40 border-orange-500/50';
  }
  if (ratio <= 0.75) {
    return 'bg-orange-500/65 border-orange-400/70';
  }
  return 'bg-orange-500 border-orange-400 shadow-xs';
}

export function PublishingHeatmapCard({
  heatmapDays,
  hourlyActivity,
  peakWindow,
  isLoading,
}: PublishingHeatmapCardProps) {
  const [windowRange, setWindowRange] = React.useState<HeatmapWindow>('12M');
  const [hoveredDay, setHoveredDay] = React.useState<DashboardHeatmapDay | null>(null);
  const [hoveredHour, setHoveredHour] = React.useState<DashboardHourlyBucket | null>(null);

  const visibleDays = React.useMemo(() => {
    const sliceLen = WINDOW_DAYS[windowRange];
    return heatmapDays.length > sliceLen ? heatmapDays.slice(-sliceLen) : heatmapDays;
  }, [heatmapDays, windowRange]);

  const stats = React.useMemo(() => {
    let total = 0;
    let activeDays = 0;
    let peakDay: DashboardHeatmapDay | null = null;

    for (const day of visibleDays) {
      total += day.count;
      if (day.count > 0) activeDays += 1;
      if (!peakDay || day.count > peakDay.count) {
        peakDay = day;
      }
    }

    return {
      total,
      activeDays,
      maxCount: peakDay?.count ?? 0,
      peakDayDate: peakDay && peakDay.count > 0 ? formatFullDate(peakDay.date) : 'No activity',
    };
  }, [visibleDays]);

  const maxHourCount = React.useMemo(
    () => Math.max(1, ...hourlyActivity.map((h) => h.count)),
    [hourlyActivity],
  );

  // Organize visible days into full-width weekly columns (7 rows Sun-Sat)
  const { weeks, monthLabels } = React.useMemo(() => {
    if (visibleDays.length === 0) {
      return {
        weeks: [] as Array<Array<DashboardHeatmapDay | null>>,
        monthLabels: [] as Array<{ col: number; label: string }>,
      };
    }

    const firstParts = visibleDays[0].date.split('-').map(Number);
    const firstWeekday =
      firstParts.length === 3
        ? new Date(firstParts[0], firstParts[1] - 1, firstParts[2]).getDay()
        : 0;

    const padded: Array<DashboardHeatmapDay | null> = [
      ...Array.from({ length: firstWeekday }, () => null),
      ...visibleDays,
    ];

    const cols: Array<Array<DashboardHeatmapDay | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      const slice = padded.slice(i, i + 7);
      while (slice.length < 7) slice.push(null);
      cols.push(slice);
    }

    const labels: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    cols.forEach((col, colIdx) => {
      const firstReal = col.find((cell): cell is DashboardHeatmapDay => cell !== null);
      if (!firstReal) return;
      const month = Number(firstReal.date.split('-')[1]);
      if (month !== lastMonth) {
        lastMonth = month;
        const [y, m, d] = firstReal.date.split('-').map(Number);
        labels.push({
          col: colIdx,
          label: new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short' }),
        });
      }
    });

    return { weeks: cols, monthLabels: labels };
  }, [visibleDays]);

  return (
    <Card className="rounded-xl border-border/80 bg-card overflow-hidden">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
            <CalendarDays className="size-4" />
          </div>
          <CardTitle className="text-sm font-semibold">Activity Heatmap</CardTitle>
          {peakWindow.count > 0 && peakWindow.dayLabel && peakWindow.hour !== null && (
            <Badge
              variant="outline"
              className="gap-1.5 rounded-full text-[11px] border-orange-600/30 dark:border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400"
            >
              <Flame className="size-3" />
              <span>
                Peak: {peakWindow.dayLabel} {formatHourLabel(peakWindow.hour)}
              </span>
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Range Switcher */}
          <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
            {(['3M', '6M', '12M'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={windowRange === opt}
                onClick={() => setWindowRange(opt)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                  windowRange === opt
                    ? 'bg-background text-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt}
              </button>
            ))}
          </div>

          {/* Intensity Scale */}
          <div className="hidden sm:flex items-center gap-1 text-[10px] text-muted-foreground">
            <span>Less</span>
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => (
              <span
                key={idx}
                className={cn(
                  'size-2.5 rounded-[3px] border',
                  ratio === 0
                    ? 'bg-zinc-200/70 dark:bg-zinc-900/90 border-zinc-300/60 dark:border-zinc-800/80'
                    : getTileColorClass(
                        Math.ceil(ratio * Math.max(1, stats.maxCount)),
                        Math.max(1, stats.maxCount),
                      ),
                )}
              />
            ))}
            <span>More</span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 pt-4">
        {isLoading ? (
          <div className="h-56 w-full animate-pulse rounded-lg bg-muted/30" />
        ) : (
          <>
            {/* Top Summary Callouts + Live Hover Readout */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="grid grid-cols-3 gap-6 sm:gap-10">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1 font-heading text-2xl font-semibold tabular-nums text-foreground">
                    <span>{stats.total}</span>
                    <ArrowUpRight className="size-3.5 text-muted-foreground" />
                  </div>
                  <span className="text-[11px] text-muted-foreground">Total ({windowRange})</span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1 font-heading text-2xl font-semibold tabular-nums text-foreground">
                    <span>{stats.activeDays}</span>
                    <ArrowUpRight className="size-3.5 text-muted-foreground" />
                  </div>
                  <span className="text-[11px] text-muted-foreground">Active Days</span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1 font-heading text-2xl font-semibold tabular-nums text-foreground">
                    <span>{stats.maxCount}</span>
                    <ArrowUpRight className="size-3.5 text-orange-500" />
                  </div>
                  <span className="text-[11px] text-muted-foreground truncate max-w-[140px]">
                    {stats.peakDayDate}
                  </span>
                </div>
              </div>

              {/* Interactive Tooltip Readout */}
              <div
                aria-live="polite"
                className="flex min-h-8 items-center rounded-lg border border-border/60 bg-background/60 px-3 py-1.5 text-xs"
              >
                {hoveredDay ? (
                  <div className="flex flex-wrap items-center gap-2.5 text-foreground">
                    <span className="font-medium">{formatFullDate(hoveredDay.date)}</span>
                    <span className="tabular-nums font-semibold text-orange-600 dark:text-orange-400">
                      {hoveredDay.count} {hoveredDay.count === 1 ? 'post' : 'posts'}
                    </span>
                    {hoveredDay.peakHour !== null && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="size-3" />
                        <span>{formatHourLabel(hoveredDay.peakHour)}</span>
                      </span>
                    )}
                    <span className="text-[11px] text-muted-foreground">
                      ({hoveredDay.published} pub · {hoveredDay.scheduled} sch ·{' '}
                      {hoveredDay.publishing} live · {hoveredDay.draft} draft · {hoveredDay.failed}{' '}
                      fail)
                    </span>
                  </div>
                ) : hoveredHour ? (
                  <div className="flex items-center gap-2 text-foreground">
                    <Clock className="size-3.5 text-orange-600 dark:text-orange-400" />
                    <span className="font-medium">{formatHourLabel(hoveredHour.hour)}</span>
                    <span className="tabular-nums font-semibold text-orange-600 dark:text-orange-400">
                      {hoveredHour.count} {hoveredHour.count === 1 ? 'post' : 'posts'}
                    </span>
                  </div>
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    Hover a tile or hour bar for exact breakdown
                  </span>
                )}
              </div>
            </div>

            {/* Full-Width Rounded Pill-Tile Matrix */}
            <div className="overflow-x-auto pb-1">
              <div className="flex flex-col gap-1.5 min-w-[640px] w-full">
                {/* Month Headers */}
                <div className="flex items-center pl-8 text-[10px] font-medium text-muted-foreground">
                  {weeks.map((_, colIdx) => {
                    const match = monthLabels.find((m) => m.col === colIdx);
                    return (
                      <div key={colIdx} className="flex-1 min-w-0 text-left">
                        {match ? match.label : ''}
                      </div>
                    );
                  })}
                </div>

                <div className="flex gap-2">
                  {/* Weekday Labels */}
                  <div className="grid grid-rows-7 gap-1.5 w-6 shrink-0 text-[10px] text-muted-foreground items-center">
                    <span>Sun</span>
                    <span>Mon</span>
                    <span>Tue</span>
                    <span>Wed</span>
                    <span>Thu</span>
                    <span>Fri</span>
                    <span>Sat</span>
                  </div>

                  {/* Weekly Columns stretching evenly across card */}
                  <div className="flex flex-1 gap-1.5">
                    {weeks.map((col, colIdx) => (
                      <div key={colIdx} className="grid flex-1 grid-rows-7 gap-1.5">
                        {col.map((cell, rowIdx) => {
                          if (!cell) {
                            return <div key={rowIdx} className="h-3.5 w-full" />;
                          }
                          const isPeak = cell.count > 0 && cell.count === stats.maxCount;
                          return (
                            <button
                              key={cell.date}
                              type="button"
                              onMouseEnter={() => setHoveredDay(cell)}
                              onMouseLeave={() => setHoveredDay(null)}
                              onFocus={() => setHoveredDay(cell)}
                              aria-label={`${formatFullDate(cell.date)}: ${cell.count} posts`}
                              className={cn(
                                'h-3.5 w-full rounded-[4px] border transition-transform duration-150 hover:scale-110 focus:outline-none focus:ring-1 focus:ring-foreground cursor-pointer',
                                getTileColorClass(cell.count, Math.max(1, stats.maxCount)),
                                isPeak && 'ring-1 ring-orange-300/80',
                              )}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* 24-Hour Peak Time Bar Strip */}
            <div className="flex flex-col gap-2 border-t border-border/50 pt-3.5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="font-medium text-foreground">Hourly Distribution (12M)</span>
                <span>00:00 — 23:00</span>
              </div>
              <div
                style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                className="grid gap-1.5 h-12 items-end"
              >
                {hourlyActivity.map((bucket) => {
                  const pct =
                    bucket.count > 0 ? Math.max(20, (bucket.count / maxHourCount) * 100) : 12;
                  const isPeak = bucket.count > 0 && bucket.count === maxHourCount;
                  return (
                    <button
                      key={bucket.hour}
                      type="button"
                      onMouseEnter={() => setHoveredHour(bucket)}
                      onMouseLeave={() => setHoveredHour(null)}
                      onFocus={() => setHoveredHour(bucket)}
                      aria-label={`${formatHourLabel(bucket.hour)}: ${bucket.count} posts`}
                      style={{ height: `${pct}%` }}
                      className={cn(
                        'w-full rounded-t-[4px] transition-all duration-150 cursor-pointer',
                        bucket.count === 0
                          ? 'bg-zinc-200/70 dark:bg-zinc-900/90'
                          : isPeak
                            ? 'bg-orange-500 shadow-xs'
                            : 'bg-zinc-400/60 dark:bg-zinc-700/80 hover:bg-orange-500/70',
                      )}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
                <span>12 AM</span>
                <span>6 AM</span>
                <span>12 PM</span>
                <span>6 PM</span>
                <span>11 PM</span>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
