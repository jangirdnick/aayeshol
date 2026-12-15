import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DriveModule } from '../drive/drive.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AIContentController } from './ai-content.controller.js';
import { AIContentService } from './ai-content.service.js';
import { AiContentContextService } from './context/ai-context.service.js';
import { UrlScraperService } from './ingestion/url-scraper.service.js';
import { MediaVisionService } from './ingestion/media-vision.service.js';
import { ContentIngestionService } from './ingestion/content-ingestion.service.js';
import { AuxContextAgent } from './agents/priority-1/aux.agent.js';
import { XAgent } from './agents/priority-2/x.agent.js';
import { LinkedinAgent } from './agents/priority-2/linkedin.agent.js';
import { InstagramAgent } from './agents/priority-2/instagram.agent.js';
import { YoutubeAgent } from './agents/priority-2/youtube.agent.js';
import { SchedulerAgent } from './agents/priority-3/scheduler.agent.js';

/**
 * AIContentModule manages multi-agent social media generation across 3 execution priorities.
 */
@Module({
  imports: [ConfigModule, PrismaModule, DriveModule],
  controllers: [AIContentController],
  providers: [
    AIContentService,
    AiContentContextService,
    UrlScraperService,
    MediaVisionService,
    ContentIngestionService,
    AuxContextAgent,
    XAgent,
    LinkedinAgent,
    InstagramAgent,
    YoutubeAgent,
    SchedulerAgent,
  ],
  exports: [AIContentService, AiContentContextService, ContentIngestionService],
})
export class AIContentModule {}
