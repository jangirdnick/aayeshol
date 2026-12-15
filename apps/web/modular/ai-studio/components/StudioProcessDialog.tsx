'use client';

import * as React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export type StudioProcessKind = 'draft' | 'publish';
export type StudioProcessStatus = 'running' | 'success' | 'error';

export interface StudioProcessState {
  open: boolean;
  kind: StudioProcessKind;
  status: StudioProcessStatus;
  title: string;
  subtitle: string;
}

interface StudioProcessDialogProps {
  state: StudioProcessState | null;
  onClose: () => void;
}

const AUTO_CLOSE_MS = 2200;

const ERROR_COLORS = {
  accent: '#ef4444',
  accentMid: '#f87171',
  accentEnd: '#fecaca',
} as const;

const SUCCESS_COLORS = {
  accent: '#10b981',
  accentMid: '#34d399',
  accentEnd: '#a7f3d0',
} as const;

const KIND_COLORS = {
  draft: {
    accent: '#e4e4e7',
    accentMid: '#a1a1aa',
    accentEnd: '#ffffff',
  },
  publish: {
    accent: '#f97316',
    accentMid: '#fb923c',
    accentEnd: '#fed7aa',
  },
} as const;

const SPARKS = [
  { angle: -65, dist: 68, len: 10, delay: 0.16, tone: 0 },
  { angle: -22, dist: 74, len: 7, delay: 0.21, tone: 1 },
  { angle: 18, dist: 66, len: 9, delay: 0.19, tone: 2 },
  { angle: 58, dist: 72, len: 8, delay: 0.24, tone: 0 },
  { angle: 115, dist: 68, len: 10, delay: 0.18, tone: 1 },
  { angle: 158, dist: 72, len: 7, delay: 0.23, tone: 2 },
  { angle: 205, dist: 66, len: 9, delay: 0.17, tone: 0 },
  { angle: 248, dist: 74, len: 8, delay: 0.22, tone: 1 },
] as const;

const SPD_CSS = `
.spd-root {
  --spd-a: #a78bfa;
  --spd-b: #60a5fa;
  --spd-c: #e0e7ff;
  position: relative;
}

.spd-stage {
  position: relative;
  width: 128px;
  height: 128px;
  display: grid;
  place-items: center;
}

.spd-aura {
  position: absolute;
  inset: 4px;
  border-radius: 9999px;
  background: radial-gradient(circle, color-mix(in srgb, var(--spd-a) 26%, transparent) 0%, transparent 68%);
  transition: background 450ms cubic-bezier(0.22, 1, 0.36, 1), transform 450ms cubic-bezier(0.22, 1, 0.36, 1), opacity 450ms ease;
  pointer-events: none;
}
.spd-aura[data-status="running"] {
  animation: spd-aura-breathe 2.4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
.spd-aura[data-status="success"] {
  animation: spd-aura-bloom 750ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.spd-aura[data-status="error"] {
  animation: spd-aura-fault 750ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.spd-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.spd-ticks {
  transform-origin: 64px 64px;
  transition: opacity 400ms ease;
}
.spd-ticks-spin {
  animation: spd-spin-slow 16s linear infinite;
}

.spd-comet {
  transform-origin: 64px 64px;
  animation: spd-spin 1.35s cubic-bezier(0.55, 0.15, 0.45, 0.85) infinite;
}

.spd-ring-complete {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: spd-draw 620ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.spd-ripple {
  position: absolute;
  inset: 14px;
  border-radius: 9999px;
  border: 1.5px solid var(--spd-a);
  opacity: 0;
  pointer-events: none;
}
.spd-ripple-1 {
  animation: spd-ripple 900ms cubic-bezier(0.16, 1, 0.3, 1) 60ms both;
}
.spd-ripple-2 {
  border-color: var(--spd-b);
  animation: spd-ripple 1050ms cubic-bezier(0.16, 1, 0.3, 1) 200ms both;
}

.spd-spark {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--len);
  height: 2px;
  margin-top: -1px;
  border-radius: 9999px;
  background: linear-gradient(90deg, transparent, var(--sc));
  box-shadow: 0 0 8px var(--sc);
  transform-origin: left center;
  opacity: 0;
  animation: spd-spark-shoot 680ms cubic-bezier(0.16, 1, 0.3, 1) var(--dl) both;
}

.spd-core {
  position: absolute;
  inset: 18px;
  border-radius: 9999px;
  display: grid;
  place-items: center;
  background:
    radial-gradient(circle at 32% 24%, rgba(255, 255, 255, 0.11), transparent 58%),
    #070709;
  border: 1px solid color-mix(in srgb, var(--spd-a) 28%, rgba(255, 255, 255, 0.12));
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.12),
    0 12px 32px -10px color-mix(in srgb, var(--spd-a) 55%, transparent);
  transition:
    border-color 420ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 420ms cubic-bezier(0.22, 1, 0.36, 1);
}
.spd-core[data-status="running"] {
  animation: spd-core-enter 380ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.spd-core[data-status="success"] {
  animation: spd-core-pop 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.spd-core[data-status="error"] {
  animation: spd-core-recoil 560ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.spd-icon {
  width: 44px;
  height: 44px;
  overflow: visible;
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--spd-a) 45%, transparent));
}

.spd-p {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
}
.spd-draw {
  animation: spd-draw 480ms cubic-bezier(0.22, 1, 0.36, 1) var(--dl, 0s) both;
}

/* Publish: Paper Plane choreography */
.spd-plane-cruise {
  transform-origin: 24px 24px;
  animation: spd-plane-cruise 2.2s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
}
.spd-stream {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: spd-stream 1.3s cubic-bezier(0.4, 0, 0.2, 1) var(--dl, 0s) infinite;
}
.spd-plane-launch {
  transform-origin: 24px 24px;
  animation: spd-plane-launch 650ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.spd-plane-stall {
  transform-origin: 24px 24px;
  animation: spd-plane-stall 620ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

/* Draft: Bookmark choreography */
.spd-bookmark-breathe {
  transform-origin: 24px 24px;
  animation: spd-float 2.4s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
}
.spd-ink {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: spd-ink-write 1.8s cubic-bezier(0.4, 0, 0.2, 1) var(--dl, 0s) infinite;
}
.spd-bookmark-lock {
  transform-origin: 24px 24px;
  animation: spd-bookmark-lock 540ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.spd-bookmark-fault {
  transform-origin: 24px 24px;
  animation: spd-bookmark-fault 580ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.spd-title-enter {
  animation: spd-rise 360ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes spd-spin {
  to { transform: rotate(360deg); }
}
@keyframes spd-spin-slow {
  to { transform: rotate(-360deg); }
}
@keyframes spd-draw {
  from { stroke-dashoffset: 1; opacity: 0; }
  8% { opacity: 1; }
  to { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes spd-aura-breathe {
  0%, 100% { transform: scale(0.94); opacity: 0.65; }
  50% { transform: scale(1.06); opacity: 1; }
}
@keyframes spd-aura-bloom {
  0% { transform: scale(0.85); opacity: 0.4; }
  45% { transform: scale(1.18); opacity: 1; }
  100% { transform: scale(1); opacity: 0.85; }
}
@keyframes spd-aura-fault {
  0% { transform: scale(0.9); opacity: 0.5; }
  30% { transform: scale(1.22); opacity: 1; }
  100% { transform: scale(1); opacity: 0.8; }
}
@keyframes spd-ripple {
  0% { transform: scale(0.96); opacity: 0.75; }
  100% { transform: scale(1.52); opacity: 0; }
}
@keyframes spd-spark-shoot {
  0% { transform: rotate(var(--a)) translateX(42px) scaleX(0.4); opacity: 0; }
  25% { opacity: 1; }
  100% { transform: rotate(var(--a)) translateX(var(--d)) scaleX(1); opacity: 0; }
}
@keyframes spd-core-enter {
  from { transform: scale(0.9); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}
@keyframes spd-core-pop {
  0% { transform: scale(0.94); }
  45% { transform: scale(1.06); }
  100% { transform: scale(1); }
}
@keyframes spd-core-recoil {
  0% { transform: translateX(0) rotate(0deg); }
  18% { transform: translateX(-5px) rotate(-3.5deg); }
  38% { transform: translateX(4.5px) rotate(2.5deg); }
  58% { transform: translateX(-3px) rotate(-1.5deg); }
  78% { transform: translateX(1.5px) rotate(0.5deg); }
  100% { transform: translateX(0) rotate(0deg); }
}
@keyframes spd-plane-cruise {
  0%, 100% { transform: translate(-1.5px, 1.5px) rotate(-2deg); }
  50% { transform: translate(2.5px, -2.5px) rotate(2deg); }
}
@keyframes spd-stream {
  0% { stroke-dashoffset: 1; opacity: 0; }
  20% { opacity: 0.9; }
  65% { stroke-dashoffset: 0; opacity: 0.85; }
  100% { stroke-dashoffset: -1; opacity: 0; }
}
@keyframes spd-plane-launch {
  0% { transform: translate(-5px, 5px) scale(0.92); opacity: 0.7; }
  50% { transform: translate(3px, -3px) scale(1.04); opacity: 1; }
  100% { transform: translate(0, 0) scale(1); opacity: 1; }
}
@keyframes spd-plane-stall {
  0% { transform: translate(2px, -2px) rotate(0deg); }
  35% { transform: translate(-2px, 3px) rotate(-10deg); }
  68% { transform: translate(1px, 1px) rotate(4deg); }
  100% { transform: translate(0, 0) rotate(-4deg); }
}
@keyframes spd-float {
  0%, 100% { transform: translateY(1.5px); }
  50% { transform: translateY(-2px); }
}
@keyframes spd-ink-write {
  0% { stroke-dashoffset: 1; opacity: 0.25; }
  40% { stroke-dashoffset: 0; opacity: 1; }
  75% { stroke-dashoffset: 0; opacity: 1; }
  100% { stroke-dashoffset: 0; opacity: 0.25; }
}
@keyframes spd-bookmark-lock {
  0% { transform: translateY(-4px) scale(0.92); }
  55% { transform: translateY(1.5px) scale(1.04); }
  100% { transform: translateY(0) scale(1); }
}
@keyframes spd-bookmark-fault {
  0% { transform: rotate(0deg) scale(1); }
  25% { transform: rotate(-7deg) scale(0.97); }
  55% { transform: rotate(4deg) scale(1.01); }
  100% { transform: rotate(0deg) scale(1); }
}
@keyframes spd-rise {
  from { opacity: 0; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .spd-aura,
  .spd-ticks-spin,
  .spd-comet,
  .spd-ripple,
  .spd-spark,
  .spd-core,
  .spd-plane-cruise,
  .spd-stream,
  .spd-plane-launch,
  .spd-plane-stall,
  .spd-bookmark-breathe,
  .spd-ink,
  .spd-bookmark-lock,
  .spd-bookmark-fault,
  .spd-title-enter {
    animation: none !important;
  }
  .spd-spark,
  .spd-ripple {
    display: none;
  }
  .spd-p,
  .spd-stream,
  .spd-ink,
  .spd-ring-complete {
    stroke-dashoffset: 0;
    opacity: 1;
  }
}
`;

export function StudioProcessDialog({ state, onClose }: StudioProcessDialogProps) {
  const uid = React.useId().replace(/:/g, '');

  React.useEffect(() => {
    if (!state?.open || state.status !== 'success') return;
    const timer = setTimeout(() => {
      onClose();
    }, AUTO_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [state?.open, state?.status, onClose]);

  if (!state) return null;

  const isRunning = state.status === 'running';
  const isSuccess = state.status === 'success';
  const isError = state.status === 'error';

  const colors = isError ? ERROR_COLORS : isSuccess ? SUCCESS_COLORS : KIND_COLORS[state.kind];
  const ringGradId = `${uid}-ring`;
  const iconGradId = `${uid}-icon`;
  const sparkColors = [colors.accent, colors.accentMid, colors.accentEnd];

  return (
    <Dialog
      open={state.open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !isRunning) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-w-xs border-0 bg-transparent p-0 shadow-none"
      >
        <div
          className="spd-root"
          style={
            {
              '--spd-a': colors.accent,
              '--spd-b': colors.accentMid,
              '--spd-c': colors.accentEnd,
            } as React.CSSProperties
          }
        >
          <style>{SPD_CSS}</style>

          <div
            onClick={() => {
              if (!isRunning) onClose();
            }}
            className={cn(
              'relative flex flex-col items-center gap-4 py-4 text-center select-none',
              !isRunning && 'cursor-pointer',
            )}
          >
            {/* Animated Circular Stage */}
            <div className="spd-stage">
              <div className="spd-aura" data-status={state.status} aria-hidden="true" />

              {/* Expanding Shockwave Ripples on Success & Error */}
              {!isRunning && (
                <React.Fragment key={`ripple-${state.status}`}>
                  <span className="spd-ripple spd-ripple-1" aria-hidden="true" />
                  <span className="spd-ripple spd-ripple-2" aria-hidden="true" />
                </React.Fragment>
              )}

              {/* Precision Orbital Rings */}
              <svg viewBox="0 0 128 128" className="spd-svg text-foreground" aria-hidden="true">
                <defs>
                  <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={colors.accent} />
                    <stop offset="55%" stopColor={colors.accentMid} />
                    <stop offset="100%" stopColor={colors.accentEnd} />
                  </linearGradient>
                </defs>

                {/* Subtle outer precision track */}
                <circle
                  cx="64"
                  cy="64"
                  r="60"
                  fill="none"
                  stroke={colors.accent}
                  strokeOpacity={isRunning ? '0.2' : '0.28'}
                  strokeWidth="1"
                  strokeDasharray="2 5"
                  className={cn('spd-ticks', isRunning && 'spd-ticks-spin')}
                />

                {/* Base ring */}
                <circle
                  cx="64"
                  cy="64"
                  r="54"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.1"
                  strokeWidth="1.5"
                />

                {/* Completed ring on success / error */}
                {!isRunning && (
                  <circle
                    key={`ring-${state.status}`}
                    cx="64"
                    cy="64"
                    r="54"
                    fill="none"
                    stroke={`url(#${ringGradId})`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    pathLength={1}
                    transform="rotate(-90 64 64)"
                    className="spd-ring-complete"
                  />
                )}
              </svg>

              {/* Running Orbital Comet */}
              {isRunning && (
                <svg viewBox="0 0 128 128" className="spd-svg spd-comet" aria-hidden="true">
                  <circle
                    cx="64"
                    cy="64"
                    r="54"
                    fill="none"
                    stroke={`url(#${ringGradId})`}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    pathLength={1}
                    strokeDasharray="0.28 0.72"
                  />
                  <circle cx="118" cy="64" r="3" fill={colors.accentEnd} />
                </svg>
              )}

              {/* Directional Micro-Sparks on Success */}
              {isSuccess && (
                <div className="spd-svg" aria-hidden="true">
                  {SPARKS.map((s, i) => (
                    <span
                      key={i}
                      className="spd-spark"
                      style={
                        {
                          '--a': `${s.angle}deg`,
                          '--d': `${s.dist}px`,
                          '--len': `${s.len}px`,
                          '--dl': `${s.delay}s`,
                          '--sc': sparkColors[s.tone],
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </div>
              )}

              {/* Core stays mounted so aura/border/shadow transition smoothly */}
              <div className="spd-core" data-status={state.status}>
                {isRunning ? (
                  <RunningIcon
                    kind={state.kind}
                    gradId={iconGradId}
                    accent={colors.accent}
                    accentMid={colors.accentMid}
                  />
                ) : isSuccess ? (
                  <SuccessIcon
                    kind={state.kind}
                    gradId={iconGradId}
                    accent={colors.accent}
                    accentMid={colors.accentMid}
                  />
                ) : (
                  <ErrorIcon
                    kind={state.kind}
                    gradId={iconGradId}
                    accent={colors.accent}
                    accentMid={colors.accentMid}
                  />
                )}
              </div>
            </div>

            <DialogTitle
              key={`${state.status}-${state.title}`}
              role="status"
              aria-live="polite"
              className={cn(
                'spd-title-enter font-heading text-sm font-semibold tracking-tight',
                isError ? 'text-red-600 dark:text-red-400' : 'text-foreground',
              )}
            >
              {state.title}
            </DialogTitle>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* SVG Icons: Status reflected directly on Plane / Bookmark           */
/* ------------------------------------------------------------------ */

const dl = (v: string) => ({ '--dl': v }) as React.CSSProperties;

const BOOKMARK =
  'M14 10.5C14 9.67 14.67 9 15.5 9H32.5C33.33 9 34 9.67 34 10.5V39L24 32.5L14 39V10.5Z';
const PLANE = 'M40 9L28.5 39L22.5 26.5L10 20.5L40 9Z';

interface IconProps {
  kind: StudioProcessKind;
  gradId: string;
  accent: string;
  accentMid: string;
}

function IconDefs({ gradId, accent, accentMid }: Omit<IconProps, 'kind'>) {
  return (
    <defs>
      <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor={accent} />
        <stop offset="100%" stopColor={accentMid} />
      </linearGradient>
    </defs>
  );
}

function RunningIcon({ kind, gradId, accent, accentMid }: IconProps) {
  const stroke = `url(#${gradId})`;
  return (
    <svg viewBox="0 0 48 48" fill="none" className="spd-icon" aria-hidden="true">
      <IconDefs gradId={gradId} accent={accent} accentMid={accentMid} />
      {kind === 'draft' ? (
        <g className="spd-bookmark-breathe">
          <path
            d={BOOKMARK}
            fill={accent}
            fillOpacity="0.1"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19 17.5H29"
            pathLength={1}
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            className="spd-ink"
            style={dl('0s')}
          />
          <path
            d="M19 22.5H27"
            pathLength={1}
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            className="spd-ink"
            style={dl('0.22s')}
          />
          <path
            d="M19 27.5H24.5"
            pathLength={1}
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
            className="spd-ink"
            style={dl('0.44s')}
          />
        </g>
      ) : (
        <>
          <g className="spd-plane-cruise">
            <path
              d={PLANE}
              fill={accent}
              fillOpacity="0.12"
              stroke={stroke}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M40 9L22.5 26.5" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          </g>
          <path
            d="M7 31L15 26"
            pathLength={1}
            stroke={accent}
            strokeWidth="1.8"
            strokeLinecap="round"
            className="spd-stream"
            style={dl('0s')}
          />
          <path
            d="M9 38L18 32"
            pathLength={1}
            stroke={accentMid}
            strokeWidth="1.7"
            strokeLinecap="round"
            className="spd-stream"
            style={dl('0.35s')}
          />
          <path
            d="M16 41L23 36.5"
            pathLength={1}
            stroke={accent}
            strokeWidth="1.5"
            strokeLinecap="round"
            className="spd-stream"
            style={dl('0.68s')}
          />
        </>
      )}
    </svg>
  );
}

function SuccessIcon({ kind, gradId, accent, accentMid }: IconProps) {
  const stroke = `url(#${gradId})`;
  return (
    <svg viewBox="0 0 48 48" fill="none" className="spd-icon" aria-hidden="true">
      <IconDefs gradId={gradId} accent={accent} accentMid={accentMid} />
      {kind === 'draft' ? (
        <g className="spd-bookmark-lock">
          <path
            d={BOOKMARK}
            fill={accent}
            fillOpacity="0.16"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19.5 23L22.5 26L29 19.5"
            pathLength={1}
            stroke="#34d399"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="spd-p spd-draw"
            style={dl('0.18s')}
          />
        </g>
      ) : (
        <>
          <g className="spd-plane-launch">
            <path
              d={PLANE}
              fill={accent}
              fillOpacity="0.16"
              stroke={stroke}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M40 9L22.5 26.5" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          </g>
          <path
            d="M13 34.5L18 39.5L27 30.5"
            pathLength={1}
            stroke="#34d399"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="spd-p spd-draw"
            style={dl('0.22s')}
          />
        </>
      )}
    </svg>
  );
}

function ErrorIcon({ kind, gradId, accent, accentMid }: IconProps) {
  const stroke = `url(#${gradId})`;
  return (
    <svg viewBox="0 0 48 48" fill="none" className="spd-icon" aria-hidden="true">
      <IconDefs gradId={gradId} accent={accent} accentMid={accentMid} />
      {kind === 'draft' ? (
        <g className="spd-bookmark-fault">
          <path
            d={BOOKMARK}
            fill={accent}
            fillOpacity="0.15"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19.5 19L28.5 28"
            pathLength={1}
            stroke="#fca5a5"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="spd-p spd-draw"
            style={dl('0.16s')}
          />
          <path
            d="M28.5 19L19.5 28"
            pathLength={1}
            stroke="#fca5a5"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="spd-p spd-draw"
            style={dl('0.28s')}
          />
        </g>
      ) : (
        <>
          <g className="spd-plane-stall">
            <path
              d={PLANE}
              fill={accent}
              fillOpacity="0.15"
              stroke={stroke}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M40 9L22.5 26.5" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
          </g>
          <path
            d="M13.5 31L21.5 39"
            pathLength={1}
            stroke="#fca5a5"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="spd-p spd-draw"
            style={dl('0.18s')}
          />
          <path
            d="M21.5 31L13.5 39"
            pathLength={1}
            stroke="#fca5a5"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="spd-p spd-draw"
            style={dl('0.3s')}
          />
        </>
      )}
    </svg>
  );
}
