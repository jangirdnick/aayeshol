import { HttpException, Injectable, Logger } from '@nestjs/common';
import type { ToneDnaInput } from '../dto/generate-content.dto.js';
import { DriveService, type RetrievedTempDriveMedia } from '../../drive/drive.service.js';
import { UrlScraperService } from './url-scraper.service.js';
import { MediaVisionService } from './media-vision.service.js';
import { sanitizeErrorMessage } from '../utils/error-sanitize.util.js';

/** Max Drive assets analyzed concurrently (each can hold a 25MB buffer in RAM). */
const DRIVE_ANALYSIS_CONCURRENCY = 3;

/**
 * ContentIngestionService
 *
 * Unified facade orchestrating URL scraping, Multimodal Vision analysis,
 * and temporary Google Drive retrieval with strict cleanup guarantees.
 *
 * Resilience rules (production):
 * - One bad reference/file never fails the others: settled results are logged
 *   with a reason, then skipped (or replaced by a metadata placeholder).
 * - Auth/size HTTP errors from Drive DO propagate (user must re-connect or
 *   pick a smaller file) — everything else degrades gracefully.
 * - Drive assets are analyzed with bounded concurrency, temp files are
 *   always cleaned up in `finally`.
 */
@Injectable()
export class ContentIngestionService {
  private readonly logger = new Logger(ContentIngestionService.name);

  constructor(
    private readonly urlScraper: UrlScraperService,
    private readonly mediaVision: MediaVisionService,
    private readonly driveService: DriveService,
  ) {}

  /**
   * Resolves and enriches dynamic Tone DNA references:
   * - Scrapes web content from post URLs
   * - Runs Vision analysis on screenshots
   * - Retrieves & analyzes authorized Google Drive assets via TTL temp storage
   * - Consolidates direct writing samples
   */
  async ingestToneDna(
    toneDna?: ToneDnaInput,
    userId?: string,
    signal?: AbortSignal,
  ): Promise<string> {
    if (!toneDna) {
      return 'None specified (formulate natural platform best practices)';
    }

    const segments: string[] = [];

    // Case 1: Array shorthand (legacy/flexible input)
    if (Array.isArray(toneDna)) {
      if (toneDna.length === 0) {
        return 'None specified (formulate natural platform best practices)';
      }

      const tasks = toneDna.map(async (item, idx) => {
        if (this.isUrl(item)) {
          if (this.isImageUrl(item)) {
            const visualAnalysis = await this.mediaVision.analyzeScreenshotTone(item, signal);
            return `[Tone Reference ${idx + 1} - Screenshot Analysis]:\n${visualAnalysis}`;
          }
          const scraped = await this.urlScraper.scrapeUrl(item);
          return `[Tone Reference ${idx + 1} - Web Article/Post]:\n${scraped}`;
        }
        return `[Tone Reference ${idx + 1} - Writing Sample]:\n${item}`;
      });

      const results = await Promise.allSettled(tasks);
      this.logSettled(results, 'tone reference');
      for (const res of results) {
        if (res.status === 'fulfilled') {
          segments.push(res.value);
        }
      }

      return segments.join('\n\n') || 'None specified (formulate natural platform best practices)';
    }

    // Case 2: Structured object { reference_urls, screenshot_urls, drive_file_ids, sample_text }
    if (typeof toneDna === 'object' && toneDna !== null) {
      if (Array.isArray(toneDna.reference_urls) && toneDna.reference_urls.length > 0) {
        this.logger.log(
          `Ingesting ${toneDna.reference_urls.length} reference URLs for Tone DNA...`,
        );
        const urlTasks = toneDna.reference_urls.map(async (url, idx) => {
          const content = await this.urlScraper.scrapeUrl(url);
          return `[Reference URL ${idx + 1}]:\n${content}`;
        });
        const urlResults = await Promise.allSettled(urlTasks);
        this.logSettled(urlResults, 'reference URL');
        urlResults.forEach((r) => r.status === 'fulfilled' && segments.push(r.value));
      }

      if (Array.isArray(toneDna.screenshot_urls) && toneDna.screenshot_urls.length > 0) {
        this.logger.log(`Analyzing ${toneDna.screenshot_urls.length} screenshots for Tone DNA...`);
        const screenshotTasks = toneDna.screenshot_urls.map(async (imgUrl, idx) => {
          const analysis = await this.mediaVision.analyzeScreenshotTone(imgUrl, signal);
          return `[Screenshot Analysis ${idx + 1}]:\n${analysis}`;
        });
        const screenshotResults = await Promise.allSettled(screenshotTasks);
        this.logSettled(screenshotResults, 'screenshot');
        screenshotResults.forEach((r) => r.status === 'fulfilled' && segments.push(r.value));
      }

      if (Array.isArray(toneDna.drive_file_ids) && toneDna.drive_file_ids.length > 0 && userId) {
        this.logger.log(
          `Retrieving ${toneDna.drive_file_ids.length} Google Drive Tone DNA asset(s)...`,
        );
        const driveAnalyses = await this.processDriveAssets(
          toneDna.drive_file_ids,
          userId,
          'tone',
          signal,
        );
        driveAnalyses.forEach((summary, idx) => {
          segments.push(`[Google Drive Tone Reference ${idx + 1}]:\n${summary}`);
        });
      }

      if (typeof toneDna.sample_text === 'string' && toneDna.sample_text.trim().length > 0) {
        segments.push(`[Direct Writing Sample]:\n${toneDna.sample_text.trim()}`);
      }
    }

    return segments.length > 0
      ? segments.join('\n\n')
      : 'None specified (formulate natural platform best practices)';
  }

  /**
   * Analyzes user-attached media URLs and authorized Google Drive file IDs for Priority 2 copywriters.
   */
  async analyzeAttachedMedia(
    mediaUrls: string[],
    driveFileIds: string[] = [],
    userId?: string,
    signal?: AbortSignal,
  ): Promise<string[]> {
    const descriptions: string[] = [];

    if (mediaUrls.length > 0) {
      this.logger.log(`Analyzing ${mediaUrls.length} attached media URLs for post generation...`);
      const tasks = mediaUrls.map(async (url, idx) => {
        const visualSummary = await this.mediaVision.analyzeMediaAsset(url, signal);
        return `[Attached Media ${idx + 1}]: ${visualSummary}`;
      });
      const results = await Promise.allSettled(tasks);
      this.logSettled(results, 'attached media URL');
      for (const res of results) {
        if (res.status === 'fulfilled') {
          descriptions.push(res.value);
        }
      }
    }

    if (driveFileIds.length > 0 && userId) {
      this.logger.log(`Retrieving ${driveFileIds.length} Google Drive post attachment(s)...`);
      const driveSummaries = await this.processDriveAssets(driveFileIds, userId, 'media', signal);
      driveSummaries.forEach((summary, idx) => {
        descriptions.push(`[Google Drive Media ${idx + 1}]: ${summary}`);
      });
    }

    return descriptions;
  }

  /**
   * Retrieves each authorized Drive file into TTL temp storage, runs multimodal
   * AI analysis (bounded concurrency), and guarantees temp file deletion in a
   * `finally` block (including on failures). One file failing degrades to a
   * metadata placeholder; auth/size HTTP errors propagate to the caller.
   */
  private async processDriveAssets(
    fileIds: string[],
    userId: string,
    mode: 'tone' | 'media',
    signal?: AbortSignal,
  ): Promise<string[]> {
    const uniqueIds = Array.from(new Set(fileIds));
    const summaries: string[] = Array.from({ length: uniqueIds.length }, () => '');

    await this.runBounded(uniqueIds, DRIVE_ANALYSIS_CONCURRENCY, async (fileId, idx) => {
      let retrieved: RetrievedTempDriveMedia;
      try {
        retrieved = await this.driveService.downloadToTempFile(userId, fileId);
      } catch (err: unknown) {
        if (err instanceof HttpException) throw err;
        this.logger.warn(
          `Drive download failed for file ${fileId}: "${sanitizeErrorMessage(err)}"`,
        );
        summaries[idx] = `[Google Drive file ${fileId} (unavailable)]`;
        return;
      }

      try {
        summaries[idx] = await this.mediaVision.analyzeDriveMediaBuffer(retrieved, mode, signal);
      } catch (err: unknown) {
        if (err instanceof HttpException) throw err;
        this.logger.warn(
          `Vision processing fallback for Drive asset ${fileId}: "${sanitizeErrorMessage(err)}"`,
        );
        summaries[idx] =
          `[Google Drive ${retrieved.category.toUpperCase()}: "${retrieved.name}" (${retrieved.mimeType})]`;
      } finally {
        await retrieved.cleanup();
      }
    });

    return summaries.filter((s): s is string => typeof s === 'string' && s.length > 0);
  }

  /** Runs `worker` over items with a fixed concurrency ceiling, preserving order. */
  private async runBounded<T>(
    items: T[],
    concurrency: number,
    worker: (item: T, index: number) => Promise<void>,
  ): Promise<void> {
    let nextIndex = 0;
    const runNext = async (): Promise<void> => {
      while (nextIndex < items.length) {
        const current = nextIndex++;
        await worker(items[current], current);
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runNext()));
  }

  /** Logs every rejected task (no silent drops) with a sanitized reason. */
  private logSettled(results: PromiseSettledResult<unknown>[], label: string): void {
    results.forEach((res, idx) => {
      if (res.status === 'rejected') {
        this.logger.warn(
          `Ingestion task failed (${label} #${idx + 1}): "${sanitizeErrorMessage(res.reason)}"`,
        );
      }
    });
  }

  private isUrl(text: string): boolean {
    return /^https?:\/\//i.test(text.trim());
  }

  private isImageUrl(url: string): boolean {
    return /\.(jpeg|jpg|gif|png|webp|bmp|svg)(\?.*)?$/i.test(url.trim());
  }
}
