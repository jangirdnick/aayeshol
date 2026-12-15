import * as React from 'react';
import type { Metadata } from 'next';
import { AiStudioView } from '@/modular/ai-studio';

export const metadata: Metadata = {
  title: 'AI Studio | Aayeshol',
  description:
    'Generate multi-platform social media content with Tone DNA analysis and 24/7 peak-window scheduling.',
};

export default function AiStudioPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex h-full items-center justify-center p-8 text-xs text-muted-foreground">
          Loading AI Studio...
        </div>
      }
    >
      <AiStudioView />
    </React.Suspense>
  );
}
