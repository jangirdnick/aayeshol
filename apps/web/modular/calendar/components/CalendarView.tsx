'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, CalendarX2, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/modular/account';
import { getWorkspacePreferences } from '@/modular/settings';
import { getErrorDescription } from '@/lib/errors';
import { useCalendarOverviewQuery } from '../hooks/use-calendar';
import { CalendarDayDialog } from './CalendarDayDialog';
import { CalendarGrid } from './CalendarGrid';
import { CalendarHeader } from './CalendarHeader';
import { CalendarPlatformStatsGrid } from './CalendarPlatformStatsGrid';

export function CalendarView() {
  const userId = useAuthStore((state) => state.user?.id);
  const timezone = React.useMemo(() => getWorkspacePreferences(userId).defaultTimezone, [userId]);

  const todayDateKey = React.useMemo(
    () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date()),
    [timezone],
  );

  const [requestedMonth, setRequestedMonth] = React.useState<string | undefined>(undefined);
  const [selectedDate, setSelectedDate] = React.useState<string | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useCalendarOverviewQuery(
    requestedMonth,
    timezone,
  );

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-12 text-xs text-muted-foreground">
        <Loader2 className="size-6 animate-spin text-primary" />
        <span>Loading publishing calendar...</span>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
        <AlertCircle className="size-7 text-destructive" />
        <p className="text-sm font-medium text-foreground">Failed to load publishing calendar</p>
        <p className="text-xs text-destructive max-w-md">
          {error ? getErrorDescription(error) : 'Unable to fetch calendar overview.'}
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
    );
  }

  return (
    <div className="flex flex-col min-h-full w-full">
      <CalendarHeader
        months={data.months}
        activeMonth={data.activeMonth}
        onSelectMonth={(m) => setRequestedMonth(m)}
        totals={data.totals}
        isFetching={isFetching}
        onRefresh={() => void refetch()}
      />

      <div className="flex flex-col gap-5 p-4 md:p-6">
        {data.months.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border/80 bg-card p-12 text-center">
            <div className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <CalendarX2 className="size-6" />
            </div>
            <div className="flex flex-col gap-1 max-w-md">
              <p className="text-sm font-semibold text-foreground">No posts on your calendar yet</p>
              <p className="text-xs text-muted-foreground">
                Save a draft, schedule a post, or publish from AI Studio to populate your publishing
                calendar.
              </p>
            </div>
            <Link
              href="/dashboard/ai-studio"
              className="mt-1 inline-flex h-8 items-center rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Go to AI Studio
            </Link>
          </div>
        ) : (
          <>
            <CalendarGrid
              activeMonth={data.activeMonth}
              days={data.days}
              todayDateKey={todayDateKey}
              onSelectDate={(dateKey) => setSelectedDate(dateKey)}
            />

            <CalendarPlatformStatsGrid
              activeMonth={data.activeMonth}
              allTimeStats={data.platformStatsAllTime}
              monthStats={data.platformStatsMonth}
            />
          </>
        )}

        <CalendarDayDialog
          date={selectedDate}
          timezone={timezone}
          open={Boolean(selectedDate)}
          onOpenChange={(isOpen) => {
            if (!isOpen) setSelectedDate(null);
          }}
        />
      </div>
    </div>
  );
}
