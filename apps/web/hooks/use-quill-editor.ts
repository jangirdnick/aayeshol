'use client';

import * as React from 'react';
import type Quill from 'quill';
import type { QuillOptions } from 'quill';

export interface UseQuillEditorOptions {
  value: string;
  onChange: (html: string, plainText: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  modules?: QuillOptions['modules'];
}

const DEFAULT_TOOLBAR = [
  ['bold', 'italic', 'underline', 'strike'],
  [{ list: 'ordered' }, { list: 'bullet' }],
  ['link', 'clean'],
];

function isHtmlLike(input: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(input);
}

/**
 * React hook managing a Quill v2 rich-text editor instance safely with Next.js SSR & React 19 StrictMode.
 */
export function useQuillEditor({
  value,
  onChange,
  placeholder = 'Write something...',
  readOnly = false,
  modules,
}: UseQuillEditorOptions) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const quillRef = React.useRef<Quill | null>(null);
  const onChangeRef = React.useRef(onChange);
  const initialValueRef = React.useRef(value);
  const lastEmittedRef = React.useRef<string>(value);
  const [isReady, setIsReady] = React.useState(false);

  onChangeRef.current = onChange;

  React.useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let isMounted = true;
    let textChangeHandler: (() => void) | null = null;
    let instance: Quill | null = null;

    async function initQuill() {
      const { default: QuillConstructor } = await import('quill');
      if (!isMounted || !host) return;

      host.innerHTML = '';
      const editorEl = document.createElement('div');
      host.appendChild(editorEl);

      instance = new QuillConstructor(editorEl, {
        theme: 'snow',
        placeholder,
        readOnly,
        modules: modules ?? {
          toolbar: DEFAULT_TOOLBAR,
        },
      });

      const initial = initialValueRef.current;
      if (initial) {
        if (isHtmlLike(initial)) {
          instance.clipboard.dangerouslyPasteHTML(initial, 'silent');
        } else {
          instance.setText(initial, 'silent');
        }
      }

      textChangeHandler = () => {
        if (!instance) return;
        const plainText = instance.getText().replace(/\n$/, '');
        const html = plainText.trim().length === 0 ? '' : instance.getSemanticHTML();
        lastEmittedRef.current = html;
        onChangeRef.current(html, plainText);
      };

      instance.on('text-change', textChangeHandler);
      quillRef.current = instance;
      setIsReady(true);
    }

    void initQuill();

    return () => {
      isMounted = false;
      if (instance && textChangeHandler) {
        instance.off('text-change', textChangeHandler);
      }
      quillRef.current = null;
      setIsReady(false);
      host.innerHTML = '';
    };
  }, [placeholder, modules, readOnly]);

  // Sync external value updates (e.g. AI generation or reset) without disrupting active typing
  React.useEffect(() => {
    const quill = quillRef.current;
    if (!quill || !isReady) return;
    if (value === lastEmittedRef.current) return;

    lastEmittedRef.current = value;
    if (!value) {
      quill.setText('', 'silent');
    } else if (isHtmlLike(value)) {
      quill.clipboard.dangerouslyPasteHTML(value, 'silent');
    } else {
      quill.setText(value, 'silent');
    }
  }, [value, isReady]);

  return { containerRef, quillRef, isReady };
}
