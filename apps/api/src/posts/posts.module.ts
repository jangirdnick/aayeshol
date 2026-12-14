import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DriveModule } from '../drive/drive.module.js';
import { MailModule } from '../infrastructure/mail/mail.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SocialModule } from '../social/social.module.js';
import { SOCIAL_PUBLISHING_QUEUE } from './posts.constants.js';
import { PostsController } from './posts.controller.js';
import { PostsProcessor } from './posts.processor.js';
import { PostsService } from './posts.service.js';
import { AnalyticsSyncService } from './analytics-sync.service.js';
import { InstagramPublisherService } from './publishers/instagram.publisher.js';
import { LinkedInPublisherService } from './publishers/linkedin.publisher.js';
import { XPublisherService } from './publishers/x.publisher.js';
import { YoutubePublisherService } from './publishers/youtube.publisher.js';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    MailModule,
    SocialModule,
    DriveModule,
    BullModule.registerQueue({ name: SOCIAL_PUBLISHING_QUEUE }),
  ],
  controllers: [PostsController],
  providers: [
    PostsService,
    AnalyticsSyncService,
    PostsProcessor,
    XPublisherService,
    LinkedInPublisherService,
    InstagramPublisherService,
    YoutubePublisherService,
  ],
  exports: [PostsService],
})
export class PostsModule {}
