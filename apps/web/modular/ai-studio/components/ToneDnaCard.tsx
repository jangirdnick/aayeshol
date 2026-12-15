'use client';

import * as React from 'react';
import { BookmarkPlus, HardDrive, Link as LinkIcon, Plus, Trash2, Wand2, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { DriveAttachmentStrip, DriveMediaPickerDialog, type DriveMediaItem } from '@/modular/drive';
import type { ToneDnaInput } from '../types';
import {
  deleteTonePreset,
  listTonePresets,
  saveTonePreset,
  MAX_TONE_PRESETS,
  type ToneDnaPreset,
} from '../utils/tone-presets.util';

interface ToneDnaCardProps {
  toneDna: ToneDnaInput;
  onToneDnaChange: (next: ToneDnaInput) => void;
  driveFiles: DriveMediaItem[];
  onDriveFilesChange: (files: DriveMediaItem[]) => void;
  isGenerating: boolean;
  userId?: string | null;
}

export function ToneDnaCard({
  toneDna,
  onToneDnaChange,
  driveFiles,
  onDriveFilesChange,
  isGenerating,
  userId,
}: ToneDnaCardProps) {
  const [toneTab, setToneTab] = React.useState<'sample' | 'drive' | 'urls'>('sample');
  const [urlInput, setUrlInput] = React.useState('');
  const [isDrivePickerOpen, setIsDrivePickerOpen] = React.useState(false);
  const [isNamingPreset, setIsNamingPreset] = React.useState(false);
  const [presetName, setPresetName] = React.useState('');
  const [presets, setPresets] = React.useState<ToneDnaPreset[]>(() => listTonePresets(userId));
  React.useEffect(() => {
    setPresets(listTonePresets(userId));
  }, [userId]);

  const handleStartSavePreset = () => {
    const hasSignals =
      sampleText.trim().length > 0 || driveFiles.length > 0 || referenceUrls.length > 0;
    if (!hasSignals) return;
    setPresetName('');
    setIsNamingPreset(true);
  };

  const handleSavePreset = () => {
    if (!userId) return;
    const name = presetName.trim();
    if (!name) return;
    setPresets(saveTonePreset(userId, name, toneDna, driveFiles));
    setPresetName('');
    setIsNamingPreset(false);
  };

  const handleCancelSavePreset = () => {
    setPresetName('');
    setIsNamingPreset(false);
  };

  const handleApplyPreset = (preset: ToneDnaPreset) => {
    onToneDnaChange(preset.toneDna);
    onDriveFilesChange(preset.driveFiles);
  };

  const handleDeletePreset = (presetId: string) => {
    if (!userId) return;
    setPresets(deleteTonePreset(userId, presetId));
  };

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
                    { id: 'urls', label: `URL (${referenceUrls.length}) · Soon` },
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

        <CardContent className="pt-0">
          {userId && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Presets ({presets.length}/{MAX_TONE_PRESETS})
              </span>
              {presets.map((preset) => (
                <span
                  key={preset.id}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background py-0.5 pl-2.5 pr-1 text-[11px]"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    disabled={isGenerating}
                    title={`Apply "${preset.name}" tone`}
                    className="cursor-pointer font-medium text-foreground hover:underline disabled:opacity-50"
                  >
                    {preset.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePreset(preset.id)}
                    aria-label={`Delete preset ${preset.name}`}
                    className="cursor-pointer rounded-full p-0.5 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </span>
              ))}
              {isNamingPreset ? (
                <span className="inline-flex items-center gap-1">
                  <Input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSavePreset();
                      } else if (e.key === 'Escape') {
                        handleCancelSavePreset();
                      }
                    }}
                    maxLength={40}
                    autoFocus
                    aria-label="Tone DNA preset name"
                    placeholder="Preset name"
                    className="h-6 w-32 text-[11px]"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!presetName.trim()}
                    onClick={handleSavePreset}
                    className="h-6 px-2 text-[11px] cursor-pointer"
                  >
                    Save
                  </Button>
                  <button
                    type="button"
                    onClick={handleCancelSavePreset}
                    aria-label="Cancel preset naming"
                    className="cursor-pointer rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isGenerating || activeToneSignalsCount === 0}
                  onClick={handleStartSavePreset}
                  className="h-6 px-2 text-[11px] gap-1 cursor-pointer"
                >
                  <BookmarkPlus className="size-3" />
                  Save current tone
                </Button>
              )}
            </div>
          )}
          {toneTab === 'sample' && (
            <textarea
              value={sampleText}
              disabled={isGenerating}
              onChange={(e) => onToneDnaChange({ ...toneDna, sample_text: e.target.value })}
              placeholder="Paste a writing sample or describe your exact vibe (e.g., Direct builder-to-builder tone with short punchy sentences)..."
              className="h-[160px] w-full resize-none rounded-lg border border-input bg-background/60 p-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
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
              <div className="flex items-start gap-2 rounded-lg border border-orange-500/35 bg-orange-500/[0.06] px-3 py-2 text-[11px] text-orange-700 dark:text-orange-300">
                <Badge
                  variant="outline"
                  className="shrink-0 rounded-full border-orange-500/45 bg-orange-500/10 px-1.5 text-[9px] text-orange-600 dark:text-orange-400"
                >
                  Soon
                </Badge>
                <span>
                  URL references are coming soon. For now, attach screenshots, images, or videos
                  from Google Drive, or paste a writing sample.
                </span>
              </div>
              <div className="flex items-center gap-2 opacity-60">
                <div className="relative flex-1">
                  <LinkIcon className="size-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="url"
                    value={urlInput}
                    disabled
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
                  disabled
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
