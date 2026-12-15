'use client';

import * as React from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

export interface StudioCelebrationState {
  open: boolean;
  kind: 'draft' | 'publish' | 'schedule';
  title: string;
  subtitle: string;
}

interface StudioCelebrationDialogProps {
  state: StudioCelebrationState | null;
  onClose: () => void;
}

export function StudioCelebrationDialog({ state, onClose }: StudioCelebrationDialogProps) {
  React.useEffect(() => {
    if (!state?.open) return;
    const timer = setTimeout(() => {
      onClose();
    }, 2600);
    return () => clearTimeout(timer);
  }, [state?.open, onClose]);

  if (!state) return null;

  const isPublish = state.kind === 'publish';
  const isSchedule = state.kind === 'schedule';

  const waveStart = isPublish ? '#34d399' : isSchedule ? '#60a5fa' : '#a78bfa';
  const waveMid = isPublish ? '#2dd4bf' : isSchedule ? '#38bdf8' : '#60a5fa';
  const waveEnd = isPublish ? '#a7f3d0' : isSchedule ? '#c084fc' : '#f4f4f5';

  return (
    <Dialog open={state.open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-w-xs border-0 bg-transparent p-0 shadow-none"
      >
        <div
          onClick={onClose}
          className="flex flex-col items-center justify-center gap-4 py-4 text-center cursor-pointer select-none"
        >
          {/* Round 360-deg Orbit + Scaling Circular Stage */}
          <div className="aayeshol-circle-scale relative flex size-24 items-center justify-center rounded-full border border-white/20 bg-[#070709]">
            <span
              className="aayeshol-sonar-ring absolute inset-0 rounded-full border"
              style={{ borderColor: waveStart, opacity: 0.35 }}
            />

            {/* 360-deg Rotating Moving Line Border */}
            <svg viewBox="0 0 96 96" className="aayeshol-orbit-spin absolute -inset-px size-[98px]">
              <defs>
                <linearGradient id="aayeshol-ring-wave" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={waveStart} stopOpacity="1" />
                  <stop offset="50%" stopColor={waveMid} stopOpacity="0.85" />
                  <stop offset="100%" stopColor={waveEnd} stopOpacity="0" />
                </linearGradient>
              </defs>
              <circle
                cx="48"
                cy="48"
                r="46"
                fill="none"
                stroke="url(#aayeshol-ring-wave)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="110 185"
              />
            </svg>

            {/* Inner Round Icon Container */}
            <div className="relative flex size-16 items-center justify-center rounded-full border border-white/25 bg-[#070709]">
              <svg
                viewBox="0 0 48 48"
                fill="none"
                className="aayeshol-icon-wave size-9"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="aayeshol-icon-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={waveStart}>
                      <animate
                        attributeName="stop-color"
                        values={`${waveStart};${waveMid};${waveEnd};${waveStart}`}
                        dur="2.8s"
                        repeatCount="indefinite"
                      />
                    </stop>
                    <stop offset="100%" stopColor={waveEnd}>
                      <animate
                        attributeName="stop-color"
                        values={`${waveEnd};${waveStart};${waveMid};${waveEnd}`}
                        dur="2.8s"
                        repeatCount="indefinite"
                      />
                    </stop>
                  </linearGradient>
                </defs>

                {state.kind === 'draft' ? (
                  <>
                    <path
                      d="M14 10.5C14 9.67 14.67 9 15.5 9H32.5C33.33 9 34 9.67 34 10.5V39L24 32.5L14 39V10.5Z"
                      stroke="url(#aayeshol-icon-gradient)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 130, '--svg-delay': '40ms' } as React.CSSProperties}
                    />
                    <path
                      d="M19.5 17.5H28.5"
                      stroke="url(#aayeshol-icon-gradient)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 20, '--svg-delay': '220ms' } as React.CSSProperties}
                    />
                    <path
                      d="M19.5 23L22.5 26L29 19.5"
                      stroke="#34d399"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 30, '--svg-delay': '340ms' } as React.CSSProperties}
                    />
                  </>
                ) : isSchedule ? (
                  <>
                    <circle
                      cx="24"
                      cy="24"
                      r="14.5"
                      stroke="url(#aayeshol-icon-gradient)"
                      strokeWidth="2.2"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 95, '--svg-delay': '40ms' } as React.CSSProperties}
                    />
                    <path
                      d="M24 15.5V24L30 27.5"
                      stroke="url(#aayeshol-icon-gradient)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 30, '--svg-delay': '240ms' } as React.CSSProperties}
                    />
                    <circle
                      cx="35.5"
                      cy="13.5"
                      r="3"
                      fill="#070709"
                      stroke="#34d399"
                      strokeWidth="2"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 25, '--svg-delay': '380ms' } as React.CSSProperties}
                    />
                  </>
                ) : (
                  <>
                    <path
                      d="M40 9L22.5 26.5"
                      stroke="url(#aayeshol-icon-gradient)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 40, '--svg-delay': '180ms' } as React.CSSProperties}
                    />
                    <path
                      d="M40 9L28.5 39L22.5 26.5L10 20.5L40 9Z"
                      stroke="url(#aayeshol-icon-gradient)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="aayeshol-svg-draw"
                      style={{ '--svg-len': 125, '--svg-delay': '40ms' } as React.CSSProperties}
                    />
                  </>
                )}
              </svg>
            </div>
          </div>

          <DialogTitle className="font-heading text-sm font-semibold tracking-tight text-white">
            {state.title}
          </DialogTitle>
        </div>
      </DialogContent>
    </Dialog>
  );
}
