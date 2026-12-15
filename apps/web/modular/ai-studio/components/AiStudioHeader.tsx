'use client';

import * as React from 'react';
import {
  AlertOctagon,
  ChevronDown,
  Globe,
  RotateCcw,
  Save,
  Send,
  Square,
  Trash2,
  Workflow,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { StudioApiError } from '../utils/ai-studio-error.util';
import { ApiErrorDialog } from './ApiErrorDialog';

interface AiStudioHeaderProps {
  selectedPlatformsCount: number;
  timezone: string;
  isGenerating: boolean;
  isPublishing?: boolean;
  saveLabel?: string;
  apiErrors?: StudioApiError[];
  onDismissApiError?: (id: string) => void;
  onClearApiErrors?: () => void;
  onCancelGeneration: () => void;
  onPost: () => void;
  onSaveDraft: () => void;
  onReset: () => void;
  canDeletePost?: boolean;
  isDeletingPost?: boolean;
  onDeletePost?: () => void;
}

export function AiStudioHeader({
  selectedPlatformsCount,
  timezone,
  isGenerating,
  isPublishing = false,
  saveLabel = 'Save Draft',
  apiErrors = [],
  onDismissApiError,
  onClearApiErrors,
  onCancelGeneration,
  onPost,
  onSaveDraft,
  onReset,
  canDeletePost = false,
  isDeletingPost = false,
  onDeletePost,
}: AiStudioHeaderProps) {
  const [isErrorDialogOpen, setIsErrorDialogOpen] = React.useState(false);

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 md:px-6 py-3 shrink-0">
      <div className="flex items-center gap-3">
        <h1 className="font-heading text-lg font-semibold tracking-tight text-foreground">
          AI Studio
        </h1>
        <Badge
          variant="outline"
          className="gap-1.5 rounded-full border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground shrink-0"
        >
          <span
            className={cn(
              'size-1.5 rounded-full transition-colors',
              isGenerating ? 'bg-amber-500 animate-ping' : 'bg-foreground/60',
            )}
          />
          <span>{isGenerating ? 'Running 3-Priority Pipeline...' : '3-Priority Engine Ready'}</span>
        </Badge>
      </div>

      <div className="flex items-center gap-3">
        {apiErrors.length > 0 && (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => setIsErrorDialogOpen(true)}
            aria-label={`Inspect ${apiErrors.length} API error${apiErrors.length === 1 ? '' : 's'}`}
            className="h-7 rounded-full px-2.5 text-xs font-semibold gap-1.5 cursor-pointer border border-destructive/60 bg-destructive/15 text-destructive hover:bg-destructive/25"
          >
            <AlertOctagon className="size-3.5 shrink-0" />
            <span>
              {apiErrors.length} {apiErrors.length === 1 ? 'Error' : 'Errors'}
            </span>
          </Button>
        )}

        <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
          <Workflow className="size-3.5 text-primary shrink-0" />
          <span>
            <strong className="text-foreground font-medium">{selectedPlatformsCount}</strong>{' '}
            {selectedPlatformsCount === 1 ? 'platform' : 'platforms'}
          </span>
          <span className="text-border">•</span>
          <span className="inline-flex items-center gap-1">
            <Globe className="size-3" />
            <span>{timezone}</span>
          </span>
        </div>

        {isGenerating ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={onCancelGeneration}
            className="rounded-md h-8 text-xs font-medium gap-1.5 cursor-pointer"
          >
            <Square className="size-3 fill-current" />
            <span>Stop</span>
          </Button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-md h-8 text-xs font-medium border-border/70 gap-1.5 cursor-pointer transition-transform active:scale-95"
                />
              }
            >
              <span>Actions</span>
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuGroup>
                <DropdownMenuItem
                  onClick={onPost}
                  disabled={isPublishing}
                  className="gap-2 text-xs focus:bg-blue-400/20 cursor-pointer"
                >
                  <Send className="size-3.5" />
                  <span>{isPublishing ? 'Publishing...' : 'Post'}</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={onSaveDraft}
                  className="gap-2 text-xs  focus:bg-green-400/20 cursor-pointer"
                >
                  <Save className="size-3.5" />
                  <span>{saveLabel}</span>
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  onClick={onReset}
                  className="gap-2 text-xs text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Reset</span>
                </DropdownMenuItem>
                {canDeletePost && onDeletePost && (
                  <DropdownMenuItem
                    onClick={onDeletePost}
                    disabled={isDeletingPost}
                    className="gap-2 text-xs text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    <span>{isDeletingPost ? 'Deleting...' : 'Delete Post'}</span>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <ApiErrorDialog
        open={isErrorDialogOpen}
        onOpenChange={setIsErrorDialogOpen}
        errors={apiErrors}
        onDismissError={(id) => onDismissApiError?.(id)}
        onClearAll={() => onClearApiErrors?.()}
      />
    </header>
  );
}
