# Aayeshol Posts Publishing Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/posts/`** domain manages immediate publishing, scheduled queue submission, post listing, and scheduled job cancellation from AI Studio via `/api/posts/*`.

---

## 2. Directory Structure

```text
apps/web/modular/posts/
├── api/posts.api.ts             # publishPosts (120s timeout), getPosts, cancelScheduledPost
├── doc/posts-doc.md             # Module technical reference (this file)
├── hooks/use-posts.ts           # TanStack Query mutations & post list queries
├── schemas/publish.schema.ts    # Zod v4 validation for PublishPostsPayload
├── types/index.ts               # PublishPostsPayload, PublishPostsResponse, SocialPostSummary
└── index.ts                     # Barrel export (@/modular/posts)
```

---

## 3. Behavioral Notes

- **Extended Publish Timeout (`120_000` ms)**: `postsApi.publishPosts` uses a 2-minute Axios timeout to accommodate synchronous video/Reel uploads and Instagram container polling.
- **Retry Idempotency**: When retrying or rescheduling an existing post loaded from Calendar/Drafts, callers attach the existing post `id` so the backend updates the existing `SocialPost` row rather than creating duplicate records.
- **Cache Invalidation**: Publishing or deleting invalidates `posts`, `calendar`, and `dashboard` query keys so overview charts, calendar dots, and recent activity stay synchronized.
