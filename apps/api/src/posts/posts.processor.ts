import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  SOCIAL_PUBLISH_JOB_NAME,
  SOCIAL_PUBLISHING_QUEUE,
  type ScheduledPostJobData,
} from './posts.constants.js';
import { PostsService } from './posts.service.js';

@Processor(SOCIAL_PUBLISHING_QUEUE)
export class PostsProcessor extends WorkerHost {
  private readonly logger = new Logger(PostsProcessor.name);

  constructor(private readonly postsService: PostsService) {
    super();
  }

  async process(job: Job<ScheduledPostJobData>): Promise<void> {
    if (job.name !== SOCIAL_PUBLISH_JOB_NAME) {
      return;
    }

    const { postId, userId } = job.data;
    this.logger.log(
      `[BullMQ Worker] Executing scheduled publish job ${job.id ?? postId} (attempt ${job.attemptsMade + 1})`,
    );

    const output = await this.postsService.executePostPublication(postId, userId);
    this.logger.log(
      `[BullMQ Worker] Successfully published post ${postId} -> externalId=${output.externalPostId}`,
    );
  }
}
