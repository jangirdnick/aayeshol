'use client';

import * as React from 'react';
import { HardDrive, Link as LinkIcon, Plus, Wand2, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { DriveAttachmentStrip, DriveMediaPickerDialog, type DriveMediaItem } from '@/modular/drive';
import type { ToneDnaInput } from '../types';

interface ToneDnaCardProps {
  toneDna: ToneDnaInput;
  onToneDnaChange: (next: ToneDnaInput) => void;
  driveFiles: DriveMediaItem[];
  onDriveFilesChange: (files: DriveMediaItem[]) => void;
  isGenerating: boolean;
}

export function ToneDnaCard({
  toneDna,
  onToneDnaChange,
  driveFiles,
  onDriveFilesChange,
  isGenerating,
}: ToneDnaCardProps) {
  const [toneTab, setToneTab] = React.useState<'sample' | 'drive' | 'urls'>('sample');
  const [urlInput, setUrlInput] = React.useState('');
  const [isDrivePickerOpen, setIsDrivePickerOpen] = React.useState(false);

  const referenceUrls = toneDna.reference_urls ?? [];
  const sampleText = toneDna.sample_text ?? '';

  const activeToneSignalsCount =
    referenceUrls.length + driveFiles.length + (sampleText.trim() ? 1 : 0);

  const handleAddToneUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed || referenceUrls.length >= 5) return;
    onToneDnaChange({ ...toneDna, reference_urls: [...referenceUrls, trimmed] });
    setUrlInput('');
  };

  const handleRemoveToneUrl = (index: number) => {
    onToneDnaChange({
      ...toneDna,
      reference_urls: referenceUrls.filter((_, i) => i !== index),
    });
  };

  const handleDriveConfirm = (items: DriveMediaItem[]) => {
    onDriveFilesChange(items);
    onToneDnaChange({
      ...toneDna,
      drive_file_ids: items.map((item) => item.id),
    });
  };

  const handleRemoveDriveFile = (fileId: string) => {
    const remaining = driveFiles.filter((item) => item.id !== fileId);
    handleDriveConfirm(remaining);
  };

  return (
    <>
      <Card className="border-border/80 bg-card">
        <CardHeader className="border-b border-border/60 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                <Wand2 className="size-4" />
              </div>
              <div className="flex flex-col gap-0.5">
                <CardTitle className="text-sm font-semibold">
                  Tone DNA Reference (Optional)
                </CardTitle>
                <CardDescription className="text-xs">
                  Provide a writing sample, Google Drive media, or reference URLs.
                </CardDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeToneSignalsCount > 0 && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[11px] border-border bg-background text-foreground"
                >
                  {activeToneSignalsCount} {activeToneSignalsCount === 1 ? 'Signal' : 'Signals'}
                </Badge>
              )}
              <div className="flex items-center gap-1 rounded-lg border border-border/70 bg-muted/20 p-0.5">
                {(
                  [
                    { id: 'sample', label: 'Sample' },
                    { id: 'drive', label: `Drive (${driveFiles.length})` },
                    { id: 'urls', label: `URL (${referenceUrls.length})` },
                  ] as const
                ).map((tab) => (
                  <Button
                    key={tab.id}
                    type="button"
                    size="sm"
                    variant={toneTab === tab.id ? 'default' : 'ghost'}
                    onClick={() => setToneTab(tab.id)}
                    className="h-6 px-2.5 text-[11px] rounded-md cursor-pointer transition-transform active:scale-95"
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {toneTab === 'sample' && (
            <textarea
              value={sampleText}
              disabled={isGenerating}
              onChange={(e) => onToneDnaChange({ ...toneDna, sample_text: e.target.value })}
              placeholder="Paste a writing sample or describe your exact vibe (e.g., Direct builder-to-builder tone with short punchy sentences)..."
              className="h-[88px] w-full resize-none rounded-lg border border-input bg-background/60 p-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            />
          )}

          {toneTab === 'drive' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  Attach Drive screenshots, images, or PDFs for temporary Tone DNA vision analysis.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isGenerating}
                  onClick={() => setIsDrivePickerOpen(true)}
                  className="h-8 px-3 text-xs gap-1.5 shrink-0 cursor-pointer"
                >
                  <HardDrive className="size-3.5" />
                  <span>Browse Drive</span>
                </Button>
              </div>
              <DriveAttachmentStrip
                items={driveFiles}
                onRemove={handleRemoveDriveFile}
                disabled={isGenerating}
              />
            </div>
          )}

          {toneTab === 'urls' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <LinkIcon className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="url"
                    value={urlInput}
                    disabled={isGenerating}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddToneUrl();
                      }
                    }}
                    placeholder="Paste reference post or article URL..."
                    className="pl-8 h-9 text-xs bg-background/60"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isGenerating || !urlInput.trim()}
                  onClick={handleAddToneUrl}
                  className="h-9 px-3 text-xs gap-1.5 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Add</span>
                </Button>
              </div>

              {referenceUrls.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {referenceUrls.map((item, idx) => (
                    <Badge
                      key={`${item}-${idx}`}
                      variant="secondary"
                      className="gap-1.5 py-1 px-2.5 text-[11px] font-normal"
                    >
                      <span className="truncate max-w-[220px]">{item}</span>
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleRemoveToneUrl(idx)}
                        aria-label="Remove tone reference"
                        className="text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <DriveMediaPickerDialog
        open={isDrivePickerOpen}
        onOpenChange={setIsDrivePickerOpen}
        selectedItems={driveFiles}
        onConfirm={handleDriveConfirm}
        title="Select Tone DNA Reference Media"
        description="Choose screenshots, images, or PDFs from Google Drive to extract writing tone and style."
      />
    </>
  );
}
