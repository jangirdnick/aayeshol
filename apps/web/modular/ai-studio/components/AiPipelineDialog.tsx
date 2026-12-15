'use client';

import * as React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export type AiPipelineStatus = 'running' | 'success' | 'error';

export interface AiPipelineState {
  open: boolean;
  status: AiPipelineStatus;
  errorMessage?: string;
}

interface AiPipelineDialogProps {
  state: AiPipelineState | null;
  onClose: () => void;
}

type StepStatus = 'pending' | 'active' | 'done' | 'error';

interface PipelineStep {
  id: string;
  label: string;
  description: string;
}

const STEPS: PipelineStep[] = [
  {
    id: 'analyze',
    label: 'Analyze Prompt',
    description: 'Reading instructions, tone DNA, and platform context.',
  },
  {
    id: 'generate',
    label: 'Generate Content',
    description: 'Drafting platform-specific posts and thread structure.',
  },
  {
    id: 'schedule',
    label: 'Plan Schedule',
    description: 'Calculating optimal posting times and intervals.',
  },
];

const TELEMETRY_CELLS = 18;

const APD_CSS = `
.apd-p {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
}
.apd-draw {
  animation: apd-draw 380ms cubic-bezier(0.22, 1, 0.36, 1) var(--dl, 0s) both;
}
.apd-cell-pulse {
  animation: apd-cell-pulse 2.1s ease-in-out var(--dl, 0s) infinite;
}
.apd-dot-pulse {
  animation: apd-dot-pulse 1.4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
.apd-fault-recoil {
  animation: apd-fault-recoil 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes apd-draw {
  from { stroke-dashoffset: 1; opacity: 0; }
  10% { opacity: 1; }
  to { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes apd-cell-pulse {
  0%, 100% { opacity: 0.22; }
  45% { opacity: 0.95; }
}
@keyframes apd-dot-pulse {
  0%, 100% { transform: scale(0.85); opacity: 0.65; }
  50% { transform: scale(1.2); opacity: 1; }
}
@keyframes apd-fault-recoil {
  0% { transform: translateX(0); }
  20% { transform: translateX(-4px); }
  45% { transform: translateX(3.5px); }
  70% { transform: translateX(-2px); }
  100% { transform: translateX(0); }
}

@media (prefers-reduced-motion: reduce) {
  .apd-cell-pulse,
  .apd-dot-pulse,
  .apd-fault-recoil {
    animation: none !important;
  }
  .apd-p {
    stroke-dashoffset: 0;
    opacity: 1;
  }
}
`;

function computeStepStatuses(status: AiPipelineStatus, activeIndex: number): StepStatus[] {
  return STEPS.map((_, idx) => {
    if (status === 'success') return 'done';
    if (status === 'error') {
      if (idx < activeIndex) return 'done';
      if (idx === activeIndex) return 'error';
      return 'pending';
    }
    if (idx < activeIndex) return 'done';
    if (idx === activeIndex) return 'active';
    return 'pending';
  });
}

export function AiPipelineDialog({ state, onClose }: AiPipelineDialogProps) {
  const [activeIndex, setActiveIndex] = React.useState(0);

  React.useEffect(() => {
    if (!state?.open || state.status !== 'running') return;
    setActiveIndex(0);

    const t1 = setTimeout(() => setActiveIndex(1), 8000);
    const t2 = setTimeout(() => setActiveIndex(2), 18000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [state?.open, state?.status]);

  React.useEffect(() => {
    if (!state?.open) return;
    if (state.status === 'success') setActiveIndex(STEPS.length - 1);
  }, [state?.open, state?.status]);

  React.useEffect(() => {
    if (!state?.open || state.status !== 'success') return;
    const timer = setTimeout(() => onClose(), 1800);
    return () => clearTimeout(timer);
  }, [state?.open, state?.status, onClose]);

  if (!state) return null;

  const isRunning = state.status === 'running';
  const isSuccess = state.status === 'success';
  const isError = state.status === 'error';
  const statuses = computeStepStatuses(state.status, activeIndex);

  return (
    <Dialog
      open={state.open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isRunning) onClose();
      }}
    >
      <DialogContent
        showCloseButton={!isRunning}
        className="max-w-[420px] rounded-xl border-border/80 bg-card p-0 shadow-xl"
      >
        <style>{APD_CSS}</style>

        {/* Header matching Dashboard & Calendar cards */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 border-b border-border/60 px-5 py-4',
            isRunning && 'pr-5',
            !isRunning && 'pr-11',
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-lg border bg-background transition-colors duration-300',
                isError && 'apd-fault-recoil border-red-500/35 text-red-500',
                isSuccess && 'border-emerald-500/35 text-emerald-500',
                isRunning && 'border-border text-orange-500',
              )}
            >
              <HeaderStatusIcon status={state.status} />
            </div>
            <div className="min-w-0">
              <DialogTitle className="font-heading text-sm font-semibold tracking-tight text-foreground truncate">
                {isSuccess
                  ? 'Content Generated'
                  : isError
                    ? 'Generation Failed'
                    : 'Generating Posts'}
              </DialogTitle>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-muted/25 px-2.5 py-1 text-[11px] font-medium text-foreground">
            <span
              className={cn(
                'size-1.5 rounded-full',
                isRunning && 'apd-dot-pulse bg-orange-500',
                isSuccess && 'bg-emerald-500',
                isError && 'bg-red-500',
              )}
            />
            <span>{isSuccess ? 'Ready' : isError ? 'Failed' : 'Running'}</span>
          </span>
        </div>

        <div className="space-y-4 px-5 py-4">
          {/* Heatmap-inspired compact telemetry strip */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-18 gap-1" aria-hidden="true">
              {Array.from({ length: TELEMETRY_CELLS }, (_, idx) => {
                const filledThreshold = isSuccess
                  ? TELEMETRY_CELLS
                  : isError
                    ? Math.max(
                        2,
                        Math.round(((activeIndex + 1) / STEPS.length) * TELEMETRY_CELLS) - 2,
                      )
                    : Math.round(((activeIndex + 0.5) / STEPS.length) * TELEMETRY_CELLS);

                const isDoneCell = idx < filledThreshold;
                const isActiveWave =
                  isRunning && idx >= filledThreshold - 4 && idx <= filledThreshold + 2;

                return (
                  <span
                    key={idx}
                    style={{ '--dl': `${(idx % 6) * 110}ms` } as React.CSSProperties}
                    className={cn(
                      'h-2 rounded-[3px] transition-colors duration-300',
                      isSuccess && 'bg-emerald-500/85',
                      isError &&
                        (isDoneCell
                          ? idx >= filledThreshold - 3
                            ? 'bg-red-500/85'
                            : 'bg-orange-500/45'
                          : 'bg-muted/40'),
                      isRunning &&
                        (isActiveWave
                          ? 'apd-cell-pulse bg-orange-500'
                          : isDoneCell
                            ? 'bg-orange-500/75'
                            : 'bg-muted/40'),
                    )}
                  />
                );
              })}
            </div>
          </div>

          {/* Pipeline steps */}
          <div className="space-y-2">
            {STEPS.map((step, idx) => {
              const stepStatus = statuses[idx];
              return (
                <div
                  key={step.id}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-200',
                    stepStatus === 'active' && 'border-orange-500/35 bg-orange-500/[0.04]',
                    stepStatus === 'done' && 'border-border/70 bg-muted/20',
                    stepStatus === 'error' &&
                      'apd-fault-recoil border-red-500/35 bg-red-500/[0.05]',
                    stepStatus === 'pending' && 'border-border/50 bg-background/50 opacity-60',
                  )}
                >
                  <StepIcon status={stepStatus} index={idx} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={cn(
                          'text-xs font-medium',
                          stepStatus === 'pending' ? 'text-muted-foreground' : 'text-foreground',
                        )}
                      >
                        {step.label}
                      </p>
                      <span
                        className={cn(
                          'text-[11px] font-medium tabular-nums',
                          stepStatus === 'active' && 'text-orange-600 dark:text-orange-400',
                          stepStatus === 'done' && 'text-emerald-600 dark:text-emerald-400',
                          stepStatus === 'error' && 'text-red-600 dark:text-red-400',
                          stepStatus === 'pending' && 'text-muted-foreground',
                        )}
                      >
                        {stepStatus === 'active'
                          ? 'Running'
                          : stepStatus === 'done'
                            ? 'Done'
                            : stepStatus === 'error'
                              ? 'Failed'
                              : 'Queued'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {isError && state.errorMessage && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/[0.06] px-3 py-2 text-xs leading-relaxed text-red-600 dark:text-red-400">
              {state.errorMessage}
            </div>
          )}

          {isRunning && (
            <p className="text-center text-[11px] text-muted-foreground">
              Press <span className="font-medium text-foreground">Stop</span> in the header to
              cancel.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function HeaderStatusIcon({ status }: { status: AiPipelineStatus }) {
  if (status === 'success') {
    return (
      <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden="true">
        <path
          d="M3.5 8.5L6.5 11.5L12.5 5"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="apd-p apd-draw"
        />
      </svg>
    );
  }
  if (status === 'error') {
    return (
      <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden="true">
        <path
          d="M4.5 4.5L11.5 11.5"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="apd-p apd-draw"
        />
        <path
          d="M11.5 4.5L4.5 11.5"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="apd-p apd-draw"
          style={{ '--dl': '0.1s' } as React.CSSProperties}
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" fill="none" className="size-4" aria-hidden="true">
      <rect
        x="2.5"
        y="2.5"
        width="4.5"
        height="4.5"
        rx="1"
        fill="currentColor"
        className="apd-cell-pulse"
      />
      <rect
        x="9"
        y="2.5"
        width="4.5"
        height="4.5"
        rx="1"
        fill="currentColor"
        className="apd-cell-pulse"
        style={{ '--dl': '0.2s' } as React.CSSProperties}
      />
      <rect
        x="2.5"
        y="9"
        width="4.5"
        height="4.5"
        rx="1"
        fill="currentColor"
        className="apd-cell-pulse"
        style={{ '--dl': '0.4s' } as React.CSSProperties}
      />
      <rect
        x="9"
        y="9"
        width="4.5"
        height="4.5"
        rx="1"
        fill="currentColor"
        className="apd-cell-pulse"
        style={{ '--dl': '0.6s' } as React.CSSProperties}
      />
    </svg>
  );
}

function StepIcon({ status, index }: { status: StepStatus; index: number }) {
  if (status === 'done') {
    return (
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <svg viewBox="0 0 16 16" fill="none" className="size-3" aria-hidden="true">
          <path
            d="M3.5 8.5L6.5 11.5L12.5 5"
            pathLength={1}
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="apd-p apd-draw"
          />
        </svg>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-red-500/35 bg-red-500/15 text-red-600 dark:text-red-400">
        <svg viewBox="0 0 16 16" fill="none" className="size-3" aria-hidden="true">
          <path
            d="M4.5 4.5L11.5 11.5"
            pathLength={1}
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="apd-p apd-draw"
          />
          <path
            d="M11.5 4.5L4.5 11.5"
            pathLength={1}
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="apd-p apd-draw"
            style={{ '--dl': '0.1s' } as React.CSSProperties}
          />
        </svg>
      </span>
    );
  }
  if (status === 'active') {
    return (
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-orange-500/40 bg-orange-500/15">
        <span className="apd-dot-pulse size-1.5 rounded-full bg-orange-500 dark:bg-orange-400" />
      </span>
    );
  }
  return (
    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border border-border bg-background text-[10px] font-semibold tabular-nums text-muted-foreground">
      {index + 1}
    </span>
  );
}
