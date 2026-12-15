'use client';

import * as React from 'react';
import { CalendarClock, Check, Copy, Layers, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import type {
  AITargetPlatform,
  AiGenerationResponse,
  PlatformScheduleRecommendation,
} from '../types';

interface AiResponseSectionProps {
  result: AiGenerationResponse | null | undefined;
  isGenerating: boolean;
}

const PLATFORM_BRAND_MAP: Record<
  AITargetPlatform,
  { label: string; brandId: SupportedPlatformId }
> = {
  twitter: { label: 'X / Twitter', brandId: 'X_TWITTER' },
  linkedin: { label: 'LinkedIn', brandId: 'LINKEDIN' },
  instagram: { label: 'Instagram', brandId: 'INSTAGRAM' },
  youtube: { label: 'YouTube', brandId: 'YOUTUBE' },
};

export function AiResponseSection({ result, isGenerating }: AiResponseSectionProps) {
  const [copiedPlatform, setCopiedPlatform] = React.useState<string | null>(null);

  const handleCopy = async (platform: string, content: string | string[]) => {
    const text = Array.isArray(content) ? content.join('\n\n---\n\n') : content;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPlatform(platform);
      setTimeout(() => setCopiedPlatform(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const scheduleMap = React.useMemo(() => {
    const map = new Map<string, PlatformScheduleRecommendation>();
    result?.schedule?.forEach((item) => map.set(item.platform, item));
    return map;
  }, [result?.schedule]);

  return (
    <Card className="border-border/80 bg-card w-full">
      <CardHeader className="border-b border-border/60 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-muted text-foreground border border-border/70">
              <Layers className="size-4" />
            </div>
            <div className="flex flex-col gap-0.5">
              <CardTitle className="text-sm font-semibold">
                3. AI Response &amp; 24/7 Schedule Preview
              </CardTitle>
              <CardDescription className="text-xs">
                {result
                  ? result.title
                  : 'Generated platform posts and Priority 3 peak-window schedules will appear here.'}
              </CardDescription>
            </div>
          </div>

          {result?.model && (
            <Badge variant="outline" className="rounded-full text-[11px] border-border/70 w-fit">
              Model: {result.model}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-5">
        {isGenerating ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2].map((item) => (
              <div
                key={item}
                className="flex flex-col gap-3 rounded-lg border border-border/70 bg-muted/20 p-4 animate-pulse"
              >
                <div className="h-5 w-32 rounded bg-muted" />
                <div className="h-24 w-full rounded bg-muted/70" />
                <div className="h-4 w-48 rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : result && result.data.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {result.data.map((post) => {
              const meta = PLATFORM_BRAND_MAP[post.platform];
              const schedule = scheduleMap.get(post.platform);
              const isCopied = copiedPlatform === post.platform;

              return (
                <div
                  key={post.platform}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-border/80 bg-background/50 p-4"
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <PlatformBrandIcon platform={meta.brandId} className="size-8 rounded-md" />
                        <div className="flex flex-col">
                          <span className="text-xs font-semibold text-foreground">
                            {meta.label}
                          </span>
                          {post.character_count !== undefined && (
                            <span className="text-[11px] text-muted-foreground">
                              {post.character_count} chars
                            </span>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopy(post.platform, post.content)}
                        className="h-7 px-2.5 text-[11px] gap-1 cursor-pointer"
                      >
                        {isCopied ? (
                          <>
                            <Check className="size-3 text-emerald-500" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </Button>
                    </div>

                    {Array.isArray(post.content) ? (
                      <div className="flex flex-col gap-2">
                        {post.content.map((tweet, idx) => (
                          <div
                            key={idx}
                            className="rounded-md border border-border/60 bg-muted/20 p-2.5 text-xs text-foreground whitespace-pre-wrap"
                          >
                            <span className="text-[10px] font-medium text-muted-foreground block mb-1">
                              Tweet {idx + 1} / {post.content.length}
                            </span>
                            {tweet}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-md border border-border/60 bg-muted/20 p-3 text-xs text-foreground whitespace-pre-wrap max-h-64 overflow-y-auto">
                        {post.content}
                      </div>
                    )}
                  </div>

                  {schedule && (
                    <div className="flex flex-col gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2 text-emerald-400 font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5" />
                          <span>{schedule.display_time_local}</span>
                        </span>
                        {schedule.thread_gap_minutes && (
                          <Badge
                            variant="outline"
                            className="text-[10px] border-emerald-500/30 text-emerald-400"
                          >
                            {schedule.thread_gap_minutes}m thread gap
                          </Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground">{schedule.reason}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/10 p-8 text-center">
            <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground mb-2.5">
              <Sparkles className="size-5" />
            </div>
            <p className="text-xs font-medium text-foreground">
              Ready for your first AI generation
            </p>
            <p className="text-[11px] text-muted-foreground mt-1 max-w-md">
              Write your core idea in the Post Workspace (left), customize your AI conversation
              prompt (right), and click Generate to preview platform posts and 24/7 schedules here.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
