# Aayeshol Posts & Publishing Engine (`src/posts`) - Architecture & Technical Reference

## 1. Overview & Architectural Objective

The **`posts` module** (`apps/api/src/posts/`) orchestrates live publishing, BullMQ delayed scheduling, transactional retry deduplication, content calendar aggregations, post updates/deletion, post-publish analytics synchronization, and signed Instagram media proxy streaming.

### Core Capabilities

- **Unified Publishing Entry Point (`POST /api/posts/publish`)**: Handles immediate live publishing and scheduled jobs (`IMMEDIATE_PUBLISH_THRESHOLD_MS = 15_000`) through `PostsService.publishOrSchedule()`.
- **Idempotent Retry Persistence**: `persistOrClaimPostRecord()` uses `prisma.$transaction()` to reuse an existing `SocialPost` when retrying/rescheduling (`item.id`) so repeated failures update the existing row instead of inserting duplicate failure records.
- **BullMQ Background Execution (`PostsProcessor`)**: Consumes delayed `publish-scheduled-post` jobs from the `social-publishing` queue (`SOCIAL_PUBLISHING_QUEUE`), streams Drive media, invokes the platform publisher, persists outcome/permalinks, and dispatches transactional Resend outcome emails (`notifyUserOutcome`).
- **Content Calendar Engine**: Aggregates monthly status dots (`GET /api/posts/calendar`) and paginated, filterable, sortable day popups (`GET /api/posts/calendar/day`) evaluated in the caller's validated IANA timezone.
- **Analytics Sync (`AnalyticsSyncService`)**: Refreshes `PUBLISHED` post metrics (likes, comments, shares, views, saves, normalized `mediaType`) on demand (`POST /api/posts/analytics/sync`) and on a background schedule.
- **Signed Media Proxy (`GET /api/posts/media-proxy/:token`)**: `@Public()` endpoint verifying HMAC-SHA256 `uid.fid.exp.sig` tokens so Meta's Instagram crawler can ingest Google Drive assets without exposing Google OAuth tokens.

---

## 2. Directory Structure

```text
apps/api/src/posts/
├── doc/
│   ├── posts-doc.md                        # Architecture & technical reference (this file)
│   └── posts-api-test-doc.md               # Endpoint payloads & verification guide
├── dto/
│   ├── calendar.dto.ts                     # CalendarOverviewQueryDto, CalendarDayQueryDto, DashboardSummaryQueryDto, UpdatePostDto
│   └── publish.dto.ts                      # PublishPostsDto, PostIdParamDto
├── publishers/
│   ├── publisher.interface.ts              # SocialPlatformPublisher contract (input/output)
│   ├── linkedin.publisher.ts               # LinkedIn UGC/media publisher (+ spec)
│   ├── instagram.publisher.ts              # Instagram single, Carousel (<=10), Reel & signed Drive media proxy (+ spec)
│   ├── youtube.publisher.ts                # YouTube resumable video/Shorts upload
│   └── x.publisher.ts                      # X (Twitter) publisher (currently paused / Coming Soon)
├── utils/
│   ├── rich-text-formatter.util.ts         # Converts Quill HTML into plain/formatted social copy (+ spec)
│   └── url-media.util.ts                   # Direct media URL downloader & social page-link guard (+ spec)
├── analytics-sync.service.ts               # Daily & manual post-publish metrics sync
├── posts.constants.ts                      # SOCIAL_PUBLISHING_QUEUE, SOCIAL_PUBLISH_JOB_NAME, IMMEDIATE_PUBLISH_THRESHOLD_MS
├── posts.controller.ts                     # REST endpoints under /api/posts/*
├── posts.module.ts                         # BullMQ queue registration & publisher wiring
├── posts.processor.ts                      # BullMQ WorkerHost executing delayed jobs
└── posts.service.ts                        # Core orchestration, calendar & summary queries
```

---

## 3. REST Endpoints (`/api/posts`)

| Method   | Route                           | Auth        | Purpose                                                                                |
| -------- | ------------------------------- | ----------- | -------------------------------------------------------------------------------------- |
| `POST`   | `/api/posts/publish`            | JWT         | Publish live or schedule (`PublishPostsDto`) across selected platforms/threads         |
| `GET`    | `/api/posts/dashboard-summary`  | JWT         | Publishing time-series, 12-month heatmap, hourly breakdown & token health              |
| `GET`    | `/api/posts/calendar`           | JWT         | Monthly date markers and per-platform status counts (`CalendarOverviewQueryDto`)       |
| `GET`    | `/api/posts/calendar/day`       | JWT         | Paginated/sorted posts for a single date (`CalendarDayQueryDto`)                       |
| `GET`    | `/api/posts/media-proxy/:token` | `@Public()` | Streams Drive media to Meta crawler after HMAC-SHA256 signature + expiry check         |
| `GET`    | `/api/posts`                    | JWT         | List user posts optionally filtered by `PostStatus`                                    |
| `POST`   | `/api/posts/analytics/sync`     | JWT         | Trigger on-demand engagement sync (`{ synced, failed }`)                               |
| `GET`    | `/api/posts/:id`                | JWT         | Fetch post & sibling `threadGroupId` items (`PostThreadDetailResponse`)                |
| `PATCH`  | `/api/posts/:id`                | JWT         | Update content/title/schedule/status & reschedule BullMQ delayed job (`UpdatePostDto`) |
| `DELETE` | `/api/posts/:id`                | JWT         | Remove BullMQ job (if scheduled) and delete `SocialPost` row (`cancelScheduledPost`)   |

---

## 4. Publishing, Retry & Media Guards

1. **Direct Media URLs vs Page Links (`url-media.util.ts`)**: Social post _page_ URLs (`isSocialPageUrl`) are rejected with an actionable validation error rather than passed to external media upload APIs.
2. **HTML Normalization (`rich-text-formatter.util.ts`)**: Converts Quill rich-text HTML stored in `SocialPost.content` to clean platform-ready plain text / line breaks at publish time.
3. **Instagram Container Polling & Permalink**: `InstagramPublisherService` polls Meta container status (`waitForContainerReady`), supports single-image, Reels, and multi-image Carousels, and resolves `permalink` into `SocialPost.externalUrl` when available without failing successful publishes if lookup fails.
4. **Job Deduplication & Cancellation**: Scheduled jobs enqueue under deterministic `jobId` (`social-post-{postId}`); `updatePost()` and `cancelScheduledPost()` remove existing BullMQ jobs before rescheduling or deleting from PostgreSQL.
