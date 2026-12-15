export const SOCIAL_PUBLISHING_QUEUE = 'social-publishing';
export const SOCIAL_PUBLISH_JOB_NAME = 'publish-scheduled-post';
export const IMMEDIATE_PUBLISH_THRESHOLD_MS = 15_000;

export interface ScheduledPostJobData {
  postId: string;
  userId: string;
}
