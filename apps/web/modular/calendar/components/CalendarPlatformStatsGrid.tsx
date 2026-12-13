'use client';

import * as React from 'react';
import type { AITargetPlatform } from '@aayeshol/types';
import { CalendarRange, Globe2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import { cn } from '@/lib/utils';
import {
  AI_PLATFORM_LABELS,
  AI_PLATFORM_TO_BRAND,
  STATUS_META,
  formatMonthLabel,
} from '../constants/calendar.constants';
import type { CalendarPostStatus, PlatformCalendarStats } from '../types';

interface CalendarPlatformStatsGridProps {
  activeMonth: string;
  allTimeStats: PlatformCalendarStats;
  monthStats: PlatformCalendarStats;
}

const PLATFORMS: AITargetPlatform[] = ['twitter', 'linkedin', 'instagram', 'youtube'];

const STATUS_ROWS: Array<{ key: CalendarPostStatus; label: string }> = [
  { key: 'PUBLISHING', label: 'Pending' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'PUBLISHED', label: 'Published' },
  { key: 'DRAFT', label: 'Draft' },
  { key: 'FAILED', label: 'Failed' },
];

export function CalendarPlatformStatsGrid({
  activeMonth,
  allTimeStats,
  monthStats,
}: CalendarPlatformStatsGridProps) {
  const [scope, setScope] = React.useState<'all' | 'month'>('all');
  const activeStats = scope === 'all' ? allTimeStats : monthStats;

  return (
    <section className="flex flex-col gap-3 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">Platform Summary</h2>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5">
          <Button
            type="button"
            size="sm"
            variant={scope === 'all' ? 'default' : 'ghost'}
            onClick={() => setScope('all')}
            className="h-7 px-2.5 text-[11px] gap-1.5 cursor-pointer transition-transform active:scale-95"
          >
            <Globe2 className="size-3.5" />
            <span>All Time</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={scope === 'month' ? 'default' : 'ghost'}
            onClick={() => setScope('month')}
            className="h-7 px-2.5 text-[11px] gap-1.5 cursor-pointer transition-transform active:scale-95"
          >
            <CalendarRange className="size-3.5" />
            <span>{formatMonthLabel(activeMonth)}</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {PLATFORMS.map((platform) => {
          const counts = activeStats[platform];
          return (
            <div
              key={platform}
              className="group flex flex-col gap-3 rounded-xl border border-border bg-card p-4 transition-all duration-150 hover:border-foreground/30"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <PlatformBrandIcon
                    platform={AI_PLATFORM_TO_BRAND[platform]}
                    className="size-8 rounded-lg shrink-0 transition-transform duration-150 group-hover:scale-105"
                  />
                  <span className="text-xs font-semibold text-foreground truncate">
                    {AI_PLATFORM_LABELS[platform]}
                  </span>
                  {platform === 'twitter' && (
                    <Badge
                      variant="outline"
                      className="rounded-full text-[9px] px-1.5 py-0 text-muted-foreground border-border/70 shrink-0"
                    >
                      Soon
                    </Badge>
                  )}
                </div>
                <Badge
                  variant="outline"
                  className="rounded-full text-[11px] border-border text-foreground shrink-0"
                >
                  {counts.total}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {STATUS_ROWS.map(({ key, label }) => {
                  const meta = STATUS_META[key];
                  const val = counts[key];
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-[11px] transition-colors duration-150 group-hover:border-border"
                    >
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                        <span className={cn('size-1.5 rounded-full shrink-0', meta.dotClass)} />
                        <span>{label}</span>
                      </span>
                      <span className="font-semibold text-foreground">{val}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
