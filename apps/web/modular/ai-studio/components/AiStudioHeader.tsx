'use client';

import * as React from 'react';
import { ChevronDown, Globe, RotateCcw, Save, Send, Square, Workflow } from 'lucide-react';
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

interface AiStudioHeaderProps {
  selectedPlatformsCount: number;
  timezone: string;
  isGenerating: boolean;
  onCancelGeneration: () => void;
  onPost: () => void;
  onSaveDraft: () => void;
  onReset: () => void;
}

export function AiStudioHeader({
  selectedPlatformsCount,
  timezone,
  isGenerating,
  onCancelGeneration,
  onPost,
  onSaveDraft,
  onReset,
}: AiStudioHeaderProps) {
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
              'size-1.5 rounded-full',
              isGenerating ? 'bg-amber-500 animate-ping' : 'bg-emerald-500 animate-pulse',
            )}
          />
          <span>{isGenerating ? 'Running 3-Priority Pipeline...' : '3-Priority Engine Ready'}</span>
        </Badge>
      </div>

      <div className="flex items-center gap-3">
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
                  className="rounded-md h-8 text-xs font-medium border-border/70 gap-1.5 cursor-pointer"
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
                  className="gap-2 text-xs focus:bg-blue-400/20 cursor-pointer"
                >
                  <Send className="size-3.5" />
                  <span>Post</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={onSaveDraft}
                  className="gap-2 text-xs  focus:bg-green-400/20 cursor-pointer"
                >
                  <Save className="size-3.5" />
                  <span>Save Draft</span>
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
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
}
