import type { Metadata } from 'next';
import { AiStudioView } from '@/modular/ai-studio';

export const metadata: Metadata = {
  title: 'AI Studio | Aayeshol',
  description:
    'Generate multi-platform social media content with Tone DNA analysis and 24/7 peak-window scheduling.',
};

export default function AiStudioPage() {
  return <AiStudioView />;
}
