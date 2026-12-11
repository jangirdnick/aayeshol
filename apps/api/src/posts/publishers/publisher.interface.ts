export interface PublishExecutionInput {
  userId: string;
  accountId: string;
  providerId: string;
  formattedText: string;
  title?: string | null;
  mediaUrls: string[];
  driveFileIds: string[];
  replyToExternalId?: string;
}

export interface PublishExecutionOutput {
  externalPostId: string;
  externalUrl?: string;
}

export interface SocialPlatformPublisher {
  publish(input: PublishExecutionInput): Promise<PublishExecutionOutput>;
}
