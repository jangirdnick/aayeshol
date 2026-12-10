import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import * as crypto from 'node:crypto';
import { DEFAULT_DRIVE_TEMP_TTL_MS } from './drive.constants.js';

interface TempFileEntry {
  filePath: string;
  expiresAt: number;
  timer: NodeJS.Timeout;
}

/**
 * DriveTempStorageService
 *
 * Ephemeral local temp file manager for retrieved Google Drive media assets.
 * Enforces strict TTL-based automatic deletion, immediate manual cleanup via handle,
 * periodic expired sweep, and full directory purge on application shutdown.
 */
@Injectable()
export class DriveTempStorageService implements OnModuleDestroy {
  private readonly logger = new Logger(DriveTempStorageService.name);
  private readonly tempRootDir = path.join(os.tmpdir(), 'aayeshol-drive-tmp');
  private readonly activeFiles = new Map<string, TempFileEntry>();
  private readonly ttlMs: number;
  private readonly sweepInterval: NodeJS.Timeout;

  constructor(private readonly configService: ConfigService) {
    const rawTtl = Number(this.configService.get<string>('DRIVE_TEMP_TTL_MS'));
    this.ttlMs = Number.isFinite(rawTtl) && rawTtl >= 10_000 ? rawTtl : DEFAULT_DRIVE_TEMP_TTL_MS;

    // Periodic defensive sweep in case any timer was delayed
    this.sweepInterval = setInterval(() => {
      void this.sweepExpiredFiles();
    }, 60_000);
    this.sweepInterval.unref();
  }

  /**
   * Stores an in-memory media buffer in a unique ephemeral temp file with TTL auto-deletion.
   * Returns both the temp path and an idempotent `cleanup()` callback for `try/finally` blocks.
   */
  async writeTempBuffer(
    buffer: Buffer,
    extension = '.bin',
  ): Promise<{ filePath: string; expiresAt: number; cleanup: () => Promise<void> }> {
    await fs.mkdir(this.tempRootDir, { recursive: true });

    const safeExt = extension.replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12) || '.bin';
    const token = crypto.randomUUID();
    const filePath = path.join(this.tempRootDir, `${token}${safeExt}`);

    await fs.writeFile(filePath, buffer, { mode: 0o600 });

    const expiresAt = Date.now() + this.ttlMs;
    const timer = setTimeout(() => {
      void this.deleteTempFile(filePath);
    }, this.ttlMs);
    timer.unref();

    this.activeFiles.set(filePath, { filePath, expiresAt, timer });

    return {
      filePath,
      expiresAt,
      cleanup: () => this.deleteTempFile(filePath),
    };
  }

  /**
   * Immediately deletes a tracked temp file and clears its TTL timer.
   * Safe to invoke multiple times (idempotent).
   */
  async deleteTempFile(filePath: string): Promise<void> {
    const entry = this.activeFiles.get(filePath);
    if (entry) {
      clearTimeout(entry.timer);
      this.activeFiles.delete(filePath);
    }

    try {
      await fs.unlink(filePath);
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code !== 'ENOENT') {
        this.logger.warn(`Failed to unlink temp media file: ${code ?? 'unknown error'}`);
      }
    }
  }

  /**
   * Sweeps any tracked files whose TTL has elapsed.
   */
  async sweepExpiredFiles(): Promise<number> {
    const now = Date.now();
    const expired: string[] = [];

    for (const [filePath, entry] of this.activeFiles.entries()) {
      if (entry.expiresAt <= now) {
        expired.push(filePath);
      }
    }

    await Promise.allSettled(expired.map((p) => this.deleteTempFile(p)));
    return expired.length;
  }

  /**
   * Returns current number of tracked ephemeral files (useful in tests & health checks).
   */
  getActiveCount(): number {
    return this.activeFiles.size;
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.sweepInterval);
    const paths = Array.from(this.activeFiles.keys());
    await Promise.allSettled(paths.map((p) => this.deleteTempFile(p)));
  }
}
