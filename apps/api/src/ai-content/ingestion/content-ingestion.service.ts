import { HttpException, Injectable, Logger } from '@nestjs/common';
import type { ToneDnaInput } from '../dto/generate-content.dto.js';
import { DriveService } from '../../drive/drive.service.js';
import { UrlScraperService } from './url-scraper.service.js';
import { MediaVisionService } from './media-vision.service.js';

/**
 * ContentIngestionService
 *
 * Unified facade orchestrating URL scraping, Multimodal Vision analysis,
 * and temporary Google Drive retrieval with strict cleanup guarantees.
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
  async ingestToneDna(toneDna?: ToneDnaInput, userId?: string): Promise<string> {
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
            const visualAnalysis = await this.mediaVision.analyzeScreenshotTone(item);
            return `[Tone Reference ${idx + 1} - Screenshot Analysis]:\n${visualAnalysis}`;
          }
          const scraped = await this.urlScraper.scrapeUrl(item);
          return `[Tone Reference ${idx + 1} - Web Article/Post]:\n${scraped}`;
        }
        return `[Tone Reference ${idx + 1} - Writing Sample]:\n${item}`;
      });

      const results = await Promise.allSettled(tasks);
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
        urlResults.forEach((r) => r.status === 'fulfilled' && segments.push(r.value));
      }

      if (Array.isArray(toneDna.screenshot_urls) && toneDna.screenshot_urls.length > 0) {
        this.logger.log(`Analyzing ${toneDna.screenshot_urls.length} screenshots for Tone DNA...`);
        const screenshotTasks = toneDna.screenshot_urls.map(async (imgUrl, idx) => {
          const analysis = await this.mediaVision.analyzeScreenshotTone(imgUrl);
          return `[Screenshot Analysis ${idx + 1}]:\n${analysis}`;
        });
        const screenshotResults = await Promise.allSettled(screenshotTasks);
        screenshotResults.forEach((r) => r.status === 'fulfilled' && segments.push(r.value));
      }

      if (Array.isArray(toneDna.drive_file_ids) && toneDna.drive_file_ids.length > 0 && userId) {
        this.logger.log(
          `Retrieving ${toneDna.drive_file_ids.length} Google Drive Tone DNA asset(s)...`,
        );
        const driveAnalyses = await this.processDriveAssets(toneDna.drive_file_ids, userId, 'tone');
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
  ): Promise<string[]> {
    const descriptions: string[] = [];

    if (mediaUrls.length > 0) {
      this.logger.log(`Analyzing ${mediaUrls.length} attached media URLs for post generation...`);
      const tasks = mediaUrls.map(async (url, idx) => {
        const visualSummary = await this.mediaVision.analyzeMediaAsset(url);
        return `[Attached Media ${idx + 1}]: ${visualSummary}`;
      });
      const results = await Promise.allSettled(tasks);
      for (const res of results) {
        if (res.status === 'fulfilled') {
          descriptions.push(res.value);
        }
      }
    }

    if (driveFileIds.length > 0 && userId) {
      this.logger.log(`Retrieving ${driveFileIds.length} Google Drive post attachment(s)...`);
      const driveSummaries = await this.processDriveAssets(driveFileIds, userId, 'media');
      driveSummaries.forEach((summary, idx) => {
        descriptions.push(`[Google Drive Media ${idx + 1}]: ${summary}`);
      });
    }

    return descriptions;
  }

  /**
   * Retrieves each authorized Drive file into TTL temp storage, runs multimodal AI analysis,
   * and guarantees immediate temp file deletion in a `finally` block (including on failures).
   */
  private async processDriveAssets(
    fileIds: string[],
    userId: string,
    mode: 'tone' | 'media',
  ): Promise<string[]> {
    const uniqueIds = Array.from(new Set(fileIds));
    const summaries: string[] = [];

    for (const fileId of uniqueIds) {
      const retrieved = await this.driveService.downloadToTempFile(userId, fileId);
      try {
        const summary = await this.mediaVision.analyzeDriveMediaBuffer(retrieved, mode);
        summaries.push(summary);
      } catch (err: unknown) {
        if (err instanceof HttpException) throw err;
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Vision processing fallback for Drive asset ${fileId}: "${msg}"`);
        summaries.push(
          `[Google Drive ${retrieved.category.toUpperCase()}: "${retrieved.name}" (${retrieved.mimeType})]`,
        );
      } finally {
        await retrieved.cleanup();
      }
    }

    return summaries;
  }

  private isUrl(text: string): boolean {
    return /^https?:\/\//i.test(text.trim());
  }

  private isImageUrl(url: string): boolean {
    return /\.(jpeg|jpg|gif|png|webp|bmp|svg)(\?.*)?$/i.test(url.trim());
  }
}
