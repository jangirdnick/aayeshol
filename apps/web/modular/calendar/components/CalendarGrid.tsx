'use client';

import * as React from 'react';
import { ArrowUpRight, Bookmark } from 'lucide-react';
import { cn } from '@/lib/utils';
import { STATUS_META } from '../constants/calendar.constants';
import type { CalendarDaySummary, CalendarPostStatus } from '../types';

interface CalendarGridProps {
  activeMonth: string;
  days: CalendarDaySummary[];
  todayDateKey: string;
  onSelectDate: (dateKey: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const STATUS_ORDER: CalendarPostStatus[] = [
  'SCHEDULED',
  'DRAFT',
  'PUBLISHED',
  'PUBLISHING',
  'FAILED',
];

function buildMonthCells(
  monthKey: string,
): Array<{ dateKey: string | null; dayNumber: number | null }> {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return [];

  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');

  const cells: Array<{ dateKey: string | null; dayNumber: number | null }> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ dateKey: null, dayNumber: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateKey: `${year}-${pad(month)}-${pad(day)}`,
      dayNumber: day,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateKey: null, dayNumber: null });
  }
  return cells;
}

export function CalendarGrid({ activeMonth, days, todayDateKey, onSelectDate }: CalendarGridProps) {
  const dayLookup = React.useMemo(() => {
    const map = new Map<string, CalendarDaySummary>();
    for (const day of days) {
      map.set(day.date, day);
    }
    return map;
  }, [days]);

  const cells = React.useMemo(() => buildMonthCells(activeMonth), [activeMonth]);

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-border bg-background">
        {WEEKDAYS.map((label) => (
          <div
            key={label}
            className="py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {label}
          </div>
        ))}
      </div>

      {/* Month Days Grid */}
      <div className="grid grid-cols-7 divide-x divide-y divide-border/70">
        {cells.map((cell, index) => {
          if (!cell.dateKey || !cell.dayNumber) {
            return (
              <div
                key={`empty-${index}`}
                className="min-h-20 bg-background sm:min-h-24 md:min-h-28"
              />
            );
          }

          const summary = dayLookup.get(cell.dateKey);
          const total = summary?.counts.total ?? 0;
          const isToday = cell.dateKey === todayDateKey;
          const activeStatuses = summary ? STATUS_ORDER.filter((st) => summary.counts[st] > 0) : [];

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => total > 0 && onSelectDate(cell.dateKey!)}
              disabled={total === 0}
              aria-label={
                total > 0
                  ? `${cell.dateKey}: ${total} post${total === 1 ? '' : 's'}`
                  : `${cell.dateKey}: no posts`
              }
              className={cn(
                'group relative flex flex-col justify-between min-h-20 sm:min-h-24 md:min-h-28 p-1.5 sm:p-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                total > 0
                  ? 'bg-card hover:bg-background hover:ring-1 hover:ring-inset hover:ring-foreground/30 active:scale-[0.985] cursor-pointer'
                  : 'bg-background text-muted-foreground/45 cursor-default',
                isToday && 'ring-1 ring-inset ring-foreground/45',
              )}
            >
              {/* Top Row: Day number + Bookmark count badge */}
              <div className="flex items-start justify-between gap-1 w-full">
                <span
                  className={cn(
                    'inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold transition-transform duration-150',
                    isToday
                      ? 'bg-foreground text-background'
                      : total > 0
                        ? 'text-foreground group-hover:scale-105'
                        : 'text-muted-foreground/50',
                  )}
                >
                  {cell.dayNumber}
                </span>

                {total > 0 && (
                  <div className="flex items-center gap-0.5 sm:gap-1">
                    <ArrowUpRight className="hidden size-3 text-muted-foreground opacity-0 -translate-x-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-x-0 sm:block" />
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-border bg-background px-1 py-0.5 text-[9px] font-semibold text-foreground transition-transform duration-150 group-hover:scale-105 sm:gap-1 sm:px-2 sm:text-[10px]">
                      <Bookmark className="hidden size-2.5 fill-current text-foreground transition-transform duration-150 group-hover:scale-110 sm:block" />
                      <span>{total}</span>
                    </span>
                  </div>
                )}
              </div>

              {/* Mobile: compact status dots (pills below are sm+) */}
              {activeStatuses.length > 0 && summary && (
                <span className="flex items-center gap-1 pt-1 sm:hidden" aria-hidden="true">
                  {activeStatuses.map((status) => (
                    <span
                      key={status}
                      className={cn('size-1.5 rounded-full', STATUS_META[status].dotClass)}
                    />
                  ))}
                </span>
              )}

              {/* Bottom Row: Status Bookmark Pills & Counts */}
              {activeStatuses.length > 0 && summary && (
                <div className="hidden flex-wrap gap-1 pt-2 w-full sm:flex">
                  {activeStatuses.map((status) => {
                    const meta = STATUS_META[status];
                    const count = summary.counts[status];
                    return (
                      <span
                        key={status}
                        title={`${meta.label}: ${count}`}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium leading-none transition-transform duration-150 group-hover:translate-y-[-1px]',
                          meta.badgeClass,
                        )}
                      >
                        <span className={cn('size-1.5 rounded-full shrink-0', meta.dotClass)} />
                        <span>{count}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
