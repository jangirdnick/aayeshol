import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SocialModule } from '../social/social.module.js';
import { DriveController } from './drive.controller.js';
import { DriveService } from './drive.service.js';
import { DriveTempStorageService } from './drive-temp-storage.service.js';

/**
 * DriveModule encapsulates authenticated Google Drive media browsing,
 * preview proxying, and TTL-managed ephemeral retrieval for AI content processing.
 */
@Module({
  imports: [ConfigModule, PrismaModule, SocialModule],
  controllers: [DriveController],
  providers: [DriveService, DriveTempStorageService],
  exports: [DriveService, DriveTempStorageService],
})
export class DriveModule {}
