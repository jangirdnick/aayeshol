'use client';

import * as React from 'react';
import 'quill/dist/quill.snow.css';
import { cn } from '@/lib/utils';
import { useQuillEditor, type UseQuillEditorOptions } from '@/hooks/use-quill-editor';

export interface RichTextEditorProps extends UseQuillEditorOptions {
  className?: string;
  editorMinHeightClassName?: string;
  ariaInvalid?: boolean;
}

/**
 * Extracts plain text from Quill HTML for accurate character counting & previews.
 */
export function stripHtmlToText(value: string): string {
  if (!value) return '';
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
  readOnly,
  modules,
  className,
  editorMinHeightClassName = 'min-h-[200px]',
  ariaInvalid = false,
}: RichTextEditorProps) {
  const { containerRef } = useQuillEditor({
    value,
    onChange,
    placeholder,
    readOnly,
    modules,
  });

  return (
    <div
      data-invalid={ariaInvalid || undefined}
      className={cn(
        'aayeshol-quill-wrapper w-full overflow-hidden rounded-lg border border-input bg-background/70 text-foreground focus-within:ring-2 focus-within:ring-ring',
        ariaInvalid && 'border-destructive focus-within:ring-destructive',
        editorMinHeightClassName,
        className,
      )}
    >
      <div ref={containerRef} className="aayeshol-quill-host" />
    </div>
  );
}
