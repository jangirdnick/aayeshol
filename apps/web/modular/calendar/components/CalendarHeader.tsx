'use client';

import * as React from 'react';
import Link from 'next/link';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { STATUS_META, formatMonthLabel } from '../constants/calendar.constants';
import type { CalendarPostStatus, CalendarStatusCounts } from '../types';

interface CalendarHeaderProps {
  months: string[];
  activeMonth: string;
  todayMonth?: string;
  onSelectMonth: (month: string) => void;
  totals: CalendarStatusCounts;
  isFetching: boolean;
  onRefresh: () => void;
}

const ORDERED_STATUSES: CalendarPostStatus[] = [
  'SCHEDULED',
  'DRAFT',
  'PUBLISHED',
  'PUBLISHING',
  'FAILED',
];

export function CalendarHeader({
  months,
  activeMonth,
  todayMonth,
  onSelectMonth,
  totals,
  isFetching,
  onRefresh,
}: CalendarHeaderProps) {
  const activeIdx = months.indexOf(activeMonth);
  const hasPrev = activeIdx > 0;
  const hasNext = activeIdx !== -1 && activeIdx < months.length - 1;
  const canGoToday = Boolean(
    todayMonth && activeMonth !== todayMonth && months.includes(todayMonth),
  );

  return (
    <header className="flex flex-col gap-3 border-b border-border/80 bg-background/95 px-4 md:px-6 py-3 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-lg font-semibold tracking-tight text-foreground">
            Calendar
          </h1>
          <Badge
            variant="outline"
            className="gap-1.5 rounded-full border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground shrink-0"
          >
            <CalendarDays className="size-3 text-muted-foreground" />
            <span>{formatMonthLabel(activeMonth)}</span>
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={isFetching}
            className="h-8 text-xs gap-1.5 bg-card border-border cursor-pointer transition-transform active:scale-95"
          >
            <RefreshCw className={cn('size-3.5', isFetching && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
          <Link
            href="/dashboard/ai-studio"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-all active:scale-95"
          >
            <Plus className="size-3.5" />
            <span>New Post</span>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-card p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!hasPrev}
              onClick={() => hasPrev && onSelectMonth(months[activeIdx - 1])}
              aria-label="Previous active month"
              className="size-7 p-0 cursor-pointer transition-transform active:scale-90"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="px-3 text-xs font-semibold text-foreground min-w-36 text-center">
              {formatMonthLabel(activeMonth)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!hasNext}
              onClick={() => hasNext && onSelectMonth(months[activeIdx + 1])}
              aria-label="Next active month"
              className="size-7 p-0 cursor-pointer transition-transform active:scale-90"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          {canGoToday && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => todayMonth && onSelectMonth(todayMonth)}
              aria-label="Go to current month"
              className="h-9 px-2.5 text-xs bg-card border-border cursor-pointer transition-transform active:scale-95"
            >
              Today
            </Button>
          )}

          {months.length > 1 && (
            <div className="flex max-w-full items-center gap-1 overflow-x-auto pb-0.5">
              {months.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSelectMonth(m)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11px] font-medium transition-all duration-150 active:scale-95 cursor-pointer border',
                    m === activeMonth
                      ? 'border-foreground/40 bg-card text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground hover:border-foreground/25',
                  )}
                >
                  {formatMonthLabel(m)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-muted-foreground mr-0.5">
            {formatMonthLabel(activeMonth)} totals
          </span>
          {ORDERED_STATUSES.map((status) => {
            const meta = STATUS_META[status];
            const count = totals[status];
            return (
              <Badge
                key={status}
                variant="outline"
                className={cn(
                  'gap-1.5 rounded-full text-[11px] px-2.5 py-0.5 transition-colors',
                  meta.badgeClass,
                )}
              >
                <span className={cn('size-1.5 rounded-full', meta.dotClass)} />
                <span>{meta.label}</span>
                <strong className="font-semibold">{count}</strong>
              </Badge>
            );
          })}
        </div>
      </div>
    </header>
  );
}
