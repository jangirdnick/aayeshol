'use client';

import * as React from 'react';
import { AlertCircle, Bot, Loader2, Send, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AI_LANGUAGES, type AILanguage } from '../types';

interface AiConversationSectionProps {
  language: AILanguage;
  onLanguageChange: (language: AILanguage) => void;
  customInstructions: string;
  onCustomInstructionsChange: (value: string) => void;
  onGenerate: () => void;
  isGenerating: boolean;
  canGenerate: boolean;
  instructionsError?: string | null;
}

const LANGUAGE_LABELS: Record<AILanguage, string> = {
  english: 'English',
  hindi: 'Hindi',
  hinglish: 'Hinglish',
};

const QUICK_PROMPT_CHIPS = [
  'Keep it technical & developer-focused',
  'Avoid generic AI hype words',
  'Strong curiosity hook in first line',
  'Include real architecture trade-offs',
] as const;

export function AiConversationSection({
  language,
  onLanguageChange,
  customInstructions,
  onCustomInstructionsChange,
  onGenerate,
  isGenerating,
  canGenerate,
  instructionsError,
}: AiConversationSectionProps) {
  const handleAppendQuickPrompt = (chip: string) => {
    const current = customInstructions.trim();
    if (current.includes(chip)) return;
    onCustomInstructionsChange(current ? `${current}\n- ${chip}` : `- ${chip}`);
  };

  return (
    <Card className="flex flex-col h-full border-border/80 bg-card">
      <CardHeader className="border-b border-border/60 pb-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Bot className="size-4" />
            </div>
            <div className="flex flex-col gap-0.5">
              <CardTitle className="text-sm font-semibold">2. AI Conversation</CardTitle>
              <CardDescription className="text-xs">
                Guide the AI strategist with language, directives, and custom prompts.
              </CardDescription>
            </div>
          </div>
          <Badge
            variant="outline"
            className="rounded-full text-[11px] border-border/70 text-muted-foreground"
          >
            {LANGUAGE_LABELS[language]}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4 pt-5 flex-1">
        {/* Assistant Guidance Bubble */}
        <div className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-muted/30 p-3.5">
          <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary mt-0.5">
            <Sparkles className="size-3.5" />
          </div>
          <div className="flex flex-col gap-1 text-xs text-muted-foreground leading-relaxed">
            <span className="font-medium text-foreground">Aayeshol AI Strategist</span>
            <p>
              Tell me how to shape your voice. Priority 1 will extract your{' '}
              <strong className="text-foreground font-medium">Master Title &amp; Tone DNA</strong>,
              Priority 2 will draft each platform post in parallel, and Priority 3 will calculate
              your 24/7 peak schedule.
            </p>
          </div>
        </div>

        {/* Output Language Selector */}
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/40 px-3 py-2">
          <span className="text-xs font-medium text-foreground">Output Language</span>
          <div className="flex items-center gap-1">
            {AI_LANGUAGES.map((lang) => (
              <Button
                key={lang}
                type="button"
                variant={language === lang ? 'default' : 'ghost'}
                size="sm"
                disabled={isGenerating}
                onClick={() => onLanguageChange(lang)}
                className={cn(
                  'h-7 px-2.5 text-[11px] font-medium rounded-md cursor-pointer',
                  language !== lang && 'text-muted-foreground hover:text-foreground',
                )}
              >
                {LANGUAGE_LABELS[lang]}
              </Button>
            ))}
          </div>
        </div>

        {/* Quick Instruction Chips */}
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">Quick Directives</span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPT_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isGenerating}
                onClick={() => handleAppendQuickPrompt(chip)}
                className="rounded-full border border-border/70 bg-muted/20 px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground hover:border-border transition-colors cursor-pointer disabled:opacity-50"
              >
                + {chip}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Instructions Prompt Box */}
        <div className="flex flex-col gap-2 flex-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="ai-studio-custom-instructions"
              className="text-xs font-medium text-foreground"
            >
              Prompt / Custom Instructions
            </label>
            <span className="text-[11px] text-muted-foreground">
              {customInstructions.length} / 2,000
            </span>
          </div>
          <textarea
            id="ai-studio-custom-instructions"
            value={customInstructions}
            disabled={isGenerating}
            aria-invalid={Boolean(instructionsError)}
            onChange={(e) => onCustomInstructionsChange(e.target.value)}
            placeholder="Write your prompt instructions for the AI (e.g., Focus on why we avoided Redis bloat, keep Twitter thread to 3 punchy tweets)..."
            className={cn(
              'min-h-[180px] w-full flex-1 resize-y rounded-lg border bg-background/60 p-3.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50',
              instructionsError
                ? 'border-destructive focus-visible:ring-destructive'
                : 'border-input focus-visible:ring-ring',
            )}
          />
          {instructionsError && (
            <p role="alert" className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertCircle className="size-3.5 shrink-0" />
              <span>{instructionsError}</span>
            </p>
          )}
        </div>
      </CardContent>

      <CardFooter className="border-t border-border/60 pt-4 pb-4">
        <Button
          type="button"
          onClick={onGenerate}
          disabled={!canGenerate || isGenerating}
          className={cn('w-full h-10 text-xs font-semibold gap-2 cursor-pointer')}
        >
          {isGenerating ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Generating Multi-Platform Posts...</span>
            </>
          ) : (
            <>
              <Send className="size-3.5" />
              <span>Generate Posts &amp; 24/7 Schedule</span>
            </>
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}
