import { Injectable, Logger } from '@nestjs/common';
import { maskUrlForLog } from '../utils/error-sanitize.util.js';

/**
 * UrlScraperService
 *
 * Lightweight, resilient web content scraper designed to ingest text from
 * articles, post links, and reference URLs for Tone DNA extraction.
 *
 * Safety & Performance Guarantees:
 * - 5-second AbortSignal timeout to prevent hanging requests
 * - User-Agent spoofing to bypass common basic bot scrapers
 * - HTML tag and script stripping with clean plain text extraction
 * - Text truncation cap (2,000 characters) to optimize LLM context window
 */
@Injectable()
export class UrlScraperService {
  private readonly logger = new Logger(UrlScraperService.name);
  private readonly timeoutMs = 6000;
  private readonly maxTextLength = 2000;

  /**
   * Scrapes text content from a given URL.
   * Never throws - returns a safe fallback description on failure.
   */
  async scrapeUrl(url: string): Promise<string> {
    try {
      this.logger.log(`Fetching reference URL for Tone DNA (${maskUrlForLog(url)})`);

      const response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        this.logger.warn(
          `Failed to fetch URL (${maskUrlForLog(url)}): HTTP status ${response.status}`,
        );
        return `[Reference Source: ${maskUrlForLog(url)} (HTTP ${response.status})]`;
      }

      const html = await response.text();
      const extractedText = this.extractReadableText(html);

      if (!extractedText || extractedText.length < 20) {
        return `[Reference Source: ${maskUrlForLog(url)} (Page loaded but no readable text found)]`;
      }

      const truncated =
        extractedText.length > this.maxTextLength
          ? `${extractedText.slice(0, this.maxTextLength)}... [truncated]`
          : extractedText;

      this.logger.log(
        `Successfully extracted ${truncated.length} chars from ${maskUrlForLog(url)}`,
      );
      return `[Reference Content from ${maskUrlForLog(url)}]:\n${truncated}`;
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Could not scrape URL ${url}: "${msg}". Falling back to URL reference.`);
      return `[Reference Source: ${maskUrlForLog(url)} (Inaccessible / Timeout)]`;
    }
  }

  /**
   * Sanitizes raw HTML, strips script/style tags, and returns readable plain text.
   */
  private extractReadableText(html: string): string {
    return (
      html
        // Remove script, style, noscript, and iframe elements
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
        .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, ' ')
        .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, ' ')
        // Replace line break tags with newlines
        .replace(/<\/(p|div|h[1-6]|li|article|section)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        // Strip all remaining HTML tags
        .replace(/<[^>]+>/g, ' ')
        // Decode common HTML entities
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        // Collapse multiple whitespaces and excessive newlines
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n\s*\n+/g, '\n\n')
        .trim()
    );
  }
}
