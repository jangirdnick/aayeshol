'use client';

import * as React from 'react';
import { FileText, Image as ImageIcon, Video } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDriveFilePreview } from '../hooks/use-drive-files-query';
import type { DriveMediaCategory } from '../types';

interface DriveThumbnailProps {
  fileId: string;
  name: string;
  category: DriveMediaCategory;
  hasThumbnail: boolean;
  className?: string;
  enabled?: boolean;
  /** Reports the intrinsic pixel size once the preview loads (for platform-ratio framing). */
  onIntrinsicSize?: (width: number, height: number) => void;
}

export function formatDriveFileSize(bytes: number | null): string {
  if (bytes === null || bytes < 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function DriveThumbnail({
  fileId,
  name,
  category,
  hasThumbnail,
  className,
  enabled = true,
  onIntrinsicSize,
}: DriveThumbnailProps) {
  const { previewUrl, isLoading, isError } = useDriveFilePreview(fileId, enabled && hasThumbnail);

  const FallbackIcon =
    category === 'video' ? Video : category === 'document' ? FileText : ImageIcon;

  return (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden bg-muted/40 text-muted-foreground',
        className,
      )}
    >
      {previewUrl && !isError ? (
        <img
          src={previewUrl}
          alt={name}
          loading="lazy"
          className="h-full w-full object-cover"
          onLoad={(e) =>
            onIntrinsicSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)
          }
        />
      ) : (
        <FallbackIcon
          className={cn('size-6 opacity-75', isLoading && hasThumbnail && 'animate-pulse')}
        />
      )}
    </div>
  );
}
