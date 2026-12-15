'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { DriveMediaItem } from '../types';
import { DriveThumbnail, formatDriveFileSize } from './DriveThumbnail';

interface DriveAttachmentStripProps {
  items: DriveMediaItem[];
  onRemove: (fileId: string) => void;
  disabled?: boolean;
  className?: string;
}

export function DriveAttachmentStrip({
  items,
  onRemove,
  disabled = false,
  className,
}: DriveAttachmentStripProps) {
  if (items.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {items.map((item) => (
        <Badge
          key={item.id}
          variant="secondary"
          className="gap-2 py-1 pl-1 pr-2 text-[11px] font-normal max-w-full"
        >
          <DriveThumbnail
            fileId={item.id}
            name={item.name}
            category={item.category}
            hasThumbnail={item.hasThumbnail}
            className="size-5 rounded-xs shrink-0"
          />
          <span className="truncate max-w-[150px] font-medium text-foreground">{item.name}</span>
          {item.size !== null && (
            <span className="text-[10px] text-muted-foreground shrink-0">
              {formatDriveFileSize(item.size)}
            </span>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRemove(item.id)}
            aria-label={`Remove ${item.name}`}
            className="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
          >
            <X className="size-3" />
          </button>
        </Badge>
      ))}
    </div>
  );
}
