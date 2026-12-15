import * as React from 'react';
import { cn } from '@/lib/utils';
import type { SupportedPlatformId } from '../types';

interface PlatformBrandIconProps {
  platform: SupportedPlatformId;
  className?: string;
  showDriveIcon?: boolean;
}

export function PlatformBrandIcon({
  platform,
  className,
  showDriveIcon = false,
}: PlatformBrandIconProps) {
  switch (platform) {
    case 'LINKEDIN':
      return (
        <div
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-[#004182] to-[#0A66C2] text-white shadow-xs',
            className,
          )}
        >
          <svg className="size-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76c-.97 0-1.75-.79-1.75-1.76s.78-1.75 1.75-1.75c.97 0 1.76.78 1.76 1.75s-.79 1.76-1.76 1.76m1.39 9.74v-8.37H5.07v8.37h2.78Z" />
          </svg>
        </div>
      );

    case 'X_TWITTER':
      return (
        <div
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-neutral-900 to-neutral-700 text-white border border-neutral-700/60 shadow-xs',
            className,
          )}
        >
          <svg className="size-4.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </div>
      );

    case 'INSTAGRAM':
      return (
        <div
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] text-white shadow-xs',
            className,
          )}
        >
          <svg className="size-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069M12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
          </svg>
        </div>
      );

    case 'YOUTUBE':
      if (!showDriveIcon) {
        return (
          <div
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-[#cc0000] to-[#FF0000] text-white shadow-xs',
              className,
            )}
          >
            <svg className="size-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
            </svg>
          </div>
        );
      }

      return (
        <div
          className="relative flex items-center shrink-0"
          title="YouTube & Google Drive (Connected via Google OAuth)"
        >
          <div
            className={cn(
              'relative z-10 flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-[#cc0000] to-[#FF0000] text-white shadow-xs ring-2 ring-card',
              className,
            )}
          >
            <svg className="size-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
            </svg>
          </div>
          <div
            className={cn(
              '-ml-2.5 flex size-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-[#0F9D58] via-[#4285F4] to-[#F4B400] text-white shadow-xs ring-2 ring-card',
              className,
            )}
          >
            <svg className="size-4.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7.71 3.5 1.15 15l3.43 6 6.55-11.5L7.71 3.5Zm8.58 0h-6.86l6.56 11.5h6.86L16.29 3.5ZM9.36 16l-3.43 5.5h13.71L23.07 16H9.36Z" />
            </svg>
          </div>
        </div>
      );

    default:
      return null;
  }
}
