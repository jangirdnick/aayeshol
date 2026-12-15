'use client';

import * as React from 'react';
import { AlertOctagon, Trash2, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { StudioApiError } from '../utils/ai-studio-error.util';

interface ApiErrorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  errors: StudioApiError[];
  onDismissError: (id: string) => void;
  onClearAll: () => void;
}

export function ApiErrorDialog({
  open,
  onOpenChange,
  errors,
  onDismissError,
  onClearAll,
}: ApiErrorDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col rounded-xl border-destructive/40 bg-card p-0 overflow-hidden">
        <DialogHeader className="border-b border-destructive/30 bg-destructive/10 px-6 py-4 pr-12 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-destructive/20 text-destructive border border-destructive/30">
                <AlertOctagon className="size-5" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <DialogTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <span>API Runtime Errors</span>
                  <Badge variant="destructive" className="rounded-full text-[10px] px-2">
                    {errors.length} {errors.length === 1 ? 'Error' : 'Errors'}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Inspect HTTP status codes, provider error codes, and resolution hints.
                </DialogDescription>
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-3">
          {errors.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">No active API errors.</p>
          ) : (
            errors.map((err) => (
              <div
                key={err.id}
                className="flex flex-col gap-2.5 rounded-lg border border-destructive/35 bg-background/80 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="destructive"
                      className="rounded-md font-mono text-[10px] px-2 py-0.5"
                    >
                      HTTP {err.statusCode}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="rounded-md font-mono text-[10px] border-destructive/40 text-destructive px-2 py-0.5"
                    >
                      Code: {err.errorCode}
                    </Badge>
                    {err.subcode !== undefined && (
                      <Badge
                        variant="outline"
                        className="rounded-md font-mono text-[10px] border-border text-muted-foreground px-2 py-0.5"
                      >
                        Subcode: {err.subcode}
                      </Badge>
                    )}
                    <Badge
                      variant="secondary"
                      className="rounded-md text-[10px] uppercase tracking-wide px-2 py-0.5"
                    >
                      {err.source}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {err.timestamp}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDismissError(err.id)}
                    aria-label="Dismiss error"
                    className="text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-xs font-semibold text-foreground">{err.title}</p>
                  <p className="text-xs text-destructive leading-relaxed">{err.message}</p>
                </div>

                {err.hint && (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
                    <strong className="font-semibold">How to fix:</strong> {err.hint}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <DialogFooter className="border-t border-border/70 px-6 py-3 mt-0 justify-between bg-card shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onClearAll();
              onOpenChange(false);
            }}
            disabled={errors.length === 0}
            className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1.5 cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            <span>Clear All</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs cursor-pointer"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
