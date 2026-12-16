# Aayeshol API (`apps/api`)

Backend REST API, AI content orchestration pipeline, OAuth token vault, and BullMQ background publishing engine built with **NestJS 11**, **Prisma 7**, **PostgreSQL**, and **Redis**.

---

## Architecture & Module Map

The API bootstraps in [`src/main.ts`](./src/main.ts) with a global `/api` route prefix, `cookie-parser`, strict origin-validated CORS (`FRONTEND_URL`), a global `ValidationPipe`, and a global `HttpExceptionFilter` that normalizes all HTTP, validation, Prisma (`P1001`, `P2002`, `P2025`), Redis/BullMQ, and provider errors into `ApiErrorResponse` envelopes without leaking internal details.

```text
apps/api/
├── prisma/
│   ├── schema.prisma          # PostgreSQL schema (User, Session, SocialAccount, SocialToken, SocialPost)
│   ├── migrations/            # Prisma 7 SQL migrations
│   └── seed-demo.ts           # Idempotent demo account seeder
├── src/
│   ├── main.ts                # NestJS bootstrap, CORS, global /api prefix, filters & pipes
│   ├── app.module.ts          # Root module wiring Config, Prisma, Redis, BullMQ & feature modules
│   ├── common/                # Global HttpExceptionFilter & shared ApiResponse helpers
│   ├── prisma/                # PrismaService using @prisma/adapter-pg + pg Pool
│   ├── infrastructure/        # RedisService, BullMQ queue config & MailService (Resend)
│   ├── auth/                  # 2-step OTP registration/login/reset, JWT + HTTP-only refresh sessions
│   ├── social/                # OAuth 2.0 / PKCE strategies, AES-256-GCM token vault & token refresh sweep
│   ├── drive/                 # Google Drive file listing & TTL-backed media streaming proxy
│   ├── ai-content/            # 3-priority multi-provider AI generation pipeline (OpenRouter + Gemini)
│   ├── drafts/                # Draft CRUD & AI Studio context snapshot persistence
│   ├── posts/                 # Immediate & scheduled publishing, BullMQ worker, retries & analytics sync
│   └── dashboard/             # Live platform analytics report (YouTube, Instagram, LinkedIn) & demo data
└── test/                      # E2E suites and AI provider probe scripts
```

---

## Core Subsystems

### 1. Authentication & Session Management (`src/auth`)

- **2-Step OTP Flow**: Initiates login, registration, or password reset by caching a UUIDv4 challenge (`auth:otp:{challengeId}`) in Redis and dispatching a numeric OTP via Resend (`MailService`).
- **Session & Token Lifecycle**: Issues short-lived JWT access tokens (`JWT_ACCESS_SECRET`, 8 min) and HTTP-only refresh token cookies (7 hr), backed by Redis session caching (`auth:session:{sessionId}`) with PostgreSQL fallback.
- **Refresh Token Rotation (RTR)**: Rotates refresh tokens on every use with a 5-hour family window. Old tokens retained for network retry safety but marked for cleanup; expired tokens trigger proactive family revocation.
- **Demo Access Allowlist**: Emails configured in `DEMO_ACCESS_EMAILS` with `DEMO_ACCESS_PASSWORD` can authenticate through the database user record while bypassing email OTP verification.
- **Account Deletion**: Cascades through `User` → `Account`, `RefreshToken`, `Session`, `SocialAccount`, `SocialToken`, `SocialPost`; clears Redis session caches; sends non-blocking confirmation email.

### 2. Social OAuth & Encrypted Token Vault (`src/social`)

- **Supported Providers**: LinkedIn, Instagram (Meta Business Login), YouTube, and unified Google Drive OAuth. X (Twitter) is currently paused as _Coming Soon_.
- **Token Security**: Access and refresh tokens are encrypted at rest using AES-256-GCM (`ENCRYPTION_KEY`) via `src/social/utils/crypto.util.ts`. Raw tokens are never exposed to the frontend or logged.
- **Proactive Token Refresh**: `SocialTokenRefreshService` periodically checks expiring tokens and refreshes OAuth credentials before scheduled jobs execute.
- **On-Demand Refresh**: `SocialService.getDecryptedTokens()` performs inline refresh for YouTube/X when stored token is expired or expiring within 5 minutes.
- **OAuth State Integrity**: Single-use PKCE state parameters stored in Redis with 10-minute TTL, immediately consumed on callback to prevent replay attacks.
- **Account Conflict Prevention**: Verifies provider IDs are not already claimed by a different user before linking.

### 3. AI Content Pipeline (`src/ai-content`)

**3-Priority Multi-Agent Architecture** — executed sequentially with data flowing forward through CLS (Continuation Local Storage) RAM:

| Priority | Agent                        | Responsibility                                                                                                                                                                                                                                                                                   | Model Providers                                                                     |
| -------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| **P1**   | `AuxContextAgent`            | Ingests prompt context, reference URLs (`UrlScraperService`), and attached media (`MediaVisionService`) to synthesize a **master title** and **Tone DNA** (archetype, voice rules, platform-specific notes, core angles)                                                                         | OpenRouter (GPT-4o-mini) + Google Gemini (gemini-1.5-flash) with multi-key rotation |
| **P2**   | `Platform Agents` (parallel) | Runs platform-specific copywriters via `Promise.allSettled` across selected targets: `LinkedinAgent`, `InstagramAgent`, `YoutubeAgent`, `XAgent` — each produces platform-native output (threads, hashtags, Reels hooks, video scripts)                                                          | Same provider pool with cascade fallback; per-platform telemetry captured in CLS    |
| **P3**   | `SchedulerAgent`             | Computes timezone-aware optimal posting slots **deterministically in TypeScript** (zero token cost). Categorizes posts into `thread`, `short_take`, `b2b_deep_dive`, `visual_caption`, `video_script` and maps to peak windows with 25-min conflict avoidance against existing `SCHEDULED` posts | Pure TypeScript — no LLM calls                                                      |

**Key Pipeline Guarantees**:

- **Per-platform failure isolation**: `Promise.allSettled` ensures one platform's failure doesn't block others; response carries honest `PlatformGenerationResult[]` with `status: 'success' | 'failed'`.
- **Multi-key rotation & failover**: Rotates across `OPENAI_API_KEY_1..3` (OpenRouter) and `GOOGLE_GENERATIVE_AI_API_KEY_1..3` (Gemini) on rate limits or transient `503` errors.
- **Structured fallback**: When all AI providers fail, returns deterministic template-based output per platform instead of hard error.
- **Request-scoped context**: CLS RAM holds `master_title`, `tone_dna`, `core_angles`, `media_analyses`, and per-platform telemetry — never hits DB during generation.
- **AbortSignal propagation**: All external fetches and AI calls respect `AbortSignal` for cancellation on client disconnect.

### 4. Media Streaming & Publishing Engine (`src/drive`, `src/posts`)

#### Google Drive Proxy (`src/drive`)

- **Secure Access**: Resolves OAuth credentials strictly by authenticated `userId` via connected YouTube (`Platform.YOUTUBE`) account with `drive.readonly` scope.
- **TTL Temporary Storage**: Large media files streamed into ephemeral temp files (`DRIVE_TEMP_TTL_MS`, default 30 min) with automatic cleanup — callers **MUST** invoke `cleanup()` in `try/finally`.
- **Signed Media Proxy**: Instagram publisher generates HMAC-SHA256 signed tokens (`uid.fid.exp.signature`) for TTL-backed media URLs (`/api/posts/media-proxy/{token}`) so Meta's crawler can fetch directly without OAuth exposure.
- **MIME Allowlist & Size Limits**: Only authorized image/video/PDF MIME types; enforces `DRIVE_MAX_FILE_SIZE_BYTES` (default 50MB) for AI processing and preview.

#### BullMQ Publishing (`src/posts`)

- **Unified Entry Point**: `PostsService.publishOrSchedule()` handles both Live (immediate) and Scheduled posts in one transaction.
- **Idempotent Retries**: Retries (`item.id` matching existing `FAILED`/`DRAFT`/`SCHEDULED` `SocialPost`) atomically reuse & update the existing DB record instead of creating duplicate failure rows.
- **Thread Chaining**: Twitter threads publish sequentially with `replyToExternalId` linkage; `threadGroupId` + `threadOrder` track multi-part posts.
- **Job Deduplication**: Scheduled posts enqueued with `jobId: 'social-post-{postId}'`; rescheduling removes old job before adding new delayed job.
- **Exponential Backoff**: 3 attempts, 30s base delay, `removeOnComplete: 100`, `removeOnFail: 200`.
- **Email Notifications**: Transactional emails via Resend on publish success/failure (non-blocking).

#### Platform Publishers (`src/posts/publishers/`)

| Platform        | Key Capabilities                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **LinkedIn**    | UGC Posts API, rich text formatting, organization/page posting                                                                                                     |
| **Instagram**   | Single image, Reels (H.264 MP4/MOV, AAC audio), multi-image Carousel (≤10 items), permalink resolution, ngrok-free tunnel detection with actionable error messages |
| **YouTube**     | Video upload via resumable protocol, Shorts detection (≤60s or `#Shorts`), title/description/tags                                                                  |
| **X (Twitter)** | Thread publishing, media upload, reply chaining — currently paused as Coming Soon                                                                                  |

### 5. Live Dashboard Reporting (`src/dashboard`)

- **Multi-Platform Aggregation**: Fetches live metrics from YouTube Data API v3, Instagram Graph API, and LinkedIn (with partner scope fallback to synced DB posts).
- **5-Minute Redis Caching**: Platform feeds cached at `dashboard:platform-feed:v2:{accountId}` — never caches failed/empty fetches as real data.
- **Follower History**: 120-day rolling baseline stored in Redis (`dashboard:follower-history:{accountId}`) for delta computation.
- **Actionable Insights**: Auto-generates `winner`, `opportunity`, `cadence`, `permission` insight cards with CTAs linking back to AI Studio.
- **Demo Mode**: Serves zero-DB static report dataset (`src/dashboard/demo-platform-report.data.ts`) when `DEMO_USER_ID` is active.
- **Date Range Support**: `7d`, `30d`, `90d`, `365d`, `custom` (up to 5 years) with weekly bucketing for long ranges.

---

## Database & Prisma 7

This service uses **Prisma 7** with the `@prisma/adapter-pg` driver adapter (`prisma.config.ts` / generated client in `src/generated/prisma/`).

```bash
# Generate Prisma client after schema changes
pnpm --filter api exec prisma generate

# Create and apply a development migration
pnpm --filter api exec prisma migrate dev

# Deploy pending migrations in production
pnpm --filter api exec prisma migrate deploy

# Open Prisma Studio
pnpm --filter api exec prisma studio
```

### Core Models (from `prisma/schema.prisma`)

- **User** — core identity, email verification, avatar, name
- **Account** — bcrypt password hash, refresh token hash + expiry, revocation flags
- **RefreshToken** — rotatable token family with `createdAt`/`expiresAt` for RTR window tracking
- **Session** — device/IP/UA audit trail, Redis cache key `auth:session:{sessionId}`
- **SocialAccount** — provider, providerId, name, email, avatar, userId (unique per user+provider)
- **SocialToken** — AES-256-GCM encrypted `accessToken`, `refreshToken`, `tokenExpiry`
- **SocialPost** — platform, status (`DRAFT`/`SCHEDULED`/`PUBLISHING`/`PUBLISHED`/`FAILED`), content, mediaUrls, driveFileIds, `publishAt`, `externalPostId`, `externalUrl`, analytics fields (`likesCount`, `commentsCount`, `sharesCount`, `viewCount`, `analyticsSyncedAt`), `threadGroupId`, `threadOrder`, `aiStudioContext` (JSON)

### Demo Data Seeding

After creating/logging in the demo user, seed lifetime connected social accounts and a 2-month multi-status `SocialPost` dataset:

```bash
pnpm --filter api build
cd apps/api && node prisma/seed-demo.ts
```

---

## Scripts

Run from `apps/api` or via `pnpm --filter api <script>` from the monorepo root:

| Command                         | Description                                          |
| ------------------------------- | ---------------------------------------------------- |
| `pnpm --filter api start:dev`   | Start NestJS in watch mode                           |
| `pnpm --filter api build`       | Compile TypeScript build output to `dist/`           |
| `pnpm --filter api start:prod`  | Run compiled production server (`node dist/main`)    |
| `pnpm --filter api check-types` | Run strict `tsc --noEmit`                            |
| `pnpm --filter api lint`        | Run `oxlint --type-aware` on `src/` and `test/`      |
| `pnpm --filter api test`        | Run Vitest unit test suite                           |
| `pnpm --filter api test:cov`    | Run Vitest with coverage                             |
| `pnpm --filter api test:e2e`    | Run Vitest end-to-end suite (`vitest.config.e2e.ts`) |

---

## Environment Variables

Configure `apps/api/.env` (see root [`.env.example`](../../.env.example) for the complete template):

| Group              | Key Variables                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Server & CORS**  | `NODE_ENV`, `API_PORT` / `PORT`, `FRONTEND_URL`, `BACKEND_URL`, `API_PUBLIC_URL`, `LOG_LEVEL`                                                        |
| **PostgreSQL**     | `DATABASE_URL`                                                                                                                                       |
| **Redis / BullMQ** | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_URL`                                                                                            |
| **Auth & Crypto**  | `JWT_SECRET`, `JWT_ACCESS_SECRET`, `ENCRYPTION_KEY` (min 32 chars), `DEMO_ACCESS_EMAILS`, `DEMO_ACCESS_PASSWORD`                                     |
| **Email (Resend)** | `RESEND_API_KEY`, `MAIL_FROM`                                                                                                                        |
| **Drive Proxy**    | `DRIVE_TEMP_TTL_MS`                                                                                                                                  |
| **AI Providers**   | `OPENAI_API_KEY_1..3`, `OPENAI_FIRST_AI_MODEL`, `OPENAI_SECOUND_AI_MODEL`, `GOOGLE_GENERATIVE_AI_API_KEY_1..3`, `GOOGLE_AI_MODEL`                    |
| **Social OAuth**   | `YOUTUBE_CLIENT_ID/SECRET/CALLBACK_URL`, `LINKEDIN_CLIENT_ID/SECRET/REDIRECT_URI`, `LINKEDIN_API_VERSION`, `INSTAGRAM_CLIENT_ID/SECRET/CALLBACK_URL` |

### AI Provider Configuration Details

- **OpenRouter** (`OPENAI_API_KEY_1..3`): Primary for Priority 1 (AuxContextAgent) and Priority 2 platform agents. `OPENAI_FIRST_AI_MODEL` (default: `openai/gpt-4o-mini`) and `OPENAI_SECOUND_AI_MODEL` for cascade fallback.
- **Google Gemini** (`GOOGLE_GENERATIVE_AI_API_KEY_1..3`): Secondary provider for all priorities. `GOOGLE_AI_MODEL` (default: `gemini-1.5-flash`) used when OpenRouter keys are exhausted.
- **Rotation Logic**: On rate limit (`429`) or transient `503`, pipeline automatically rotates to next key in sequence; after all keys exhausted, falls back to structured template output.

---

## API Endpoints Overview

### Authentication (`/api/auth`)

| Method | Endpoint               | Description                                                            |
| ------ | ---------------------- | ---------------------------------------------------------------------- |
| POST   | `/register`            | Register new user, initiate email verification OTP                     |
| POST   | `/verify-email`        | Verify registration OTP, activate account                              |
| POST   | `/resend-verification` | Resend verification OTP (anti-enumeration)                             |
| POST   | `/login`               | Validate credentials, dispatch login OTP                               |
| POST   | `/verify-login-otp`    | Verify login OTP, issue JWT + refresh cookie                           |
| POST   | `/refresh`             | Rotate refresh token, issue new access token                           |
| POST   | `/logout`              | Revoke session, clear cookies                                          |
| GET    | `/me`                  | Get authenticated user profile                                         |
| GET    | `/sessions`            | List active sessions                                                   |
| DELETE | `/sessions/:id`        | Revoke specific session                                                |
| POST   | `/forgot-password`     | Initiate password reset OTP                                            |
| POST   | `/reset-password`      | Verify reset OTP, update password, revoke all sessions                 |
| PATCH  | `/profile`             | Update name/lastName                                                   |
| DELETE | `/account`             | Permanent account deletion (requires password + `DELETE` confirmation) |

### Social Integrations (`/api/social`)

| Method | Endpoint              | Description                                           |
| ------ | --------------------- | ----------------------------------------------------- |
| GET    | `/connect/:platform`  | Initiate OAuth flow (LinkedIn, Instagram, YouTube, X) |
| GET    | `/callback/:platform` | OAuth callback handler                                |
| GET    | `/accounts`           | List connected accounts (safe, no tokens)             |
| DELETE | `/accounts/:id`       | Disconnect account                                    |
| POST   | `/sync-metrics`       | Trigger live analytics sync for dashboard             |

### AI Content (`/api/ai-content`)

| Method | Endpoint    | Description                                                                      |
| ------ | ----------- | -------------------------------------------------------------------------------- |
| POST   | `/generate` | Execute full 3-priority pipeline (requires connected accounts for each platform) |
| POST   | `/refine`   | Rewrite single platform post with new instruction (skips P1/P3)                  |

### Google Drive (`/api/drive`)

| Method | Endpoint           | Description                                           |
| ------ | ------------------ | ----------------------------------------------------- |
| GET    | `/files`           | Paginated media listing with category filter & search |
| GET    | `/files/:fileId`   | Authorized metadata verification                      |
| GET    | `/preview/:fileId` | Stream thumbnail/preview (no token exposure)          |
| GET    | `/media/:fileId`   | Stream full media for external platform ingestion     |

### Posts & Publishing (`/api/posts`)

| Method | Endpoint             | Description                                                 |
| ------ | -------------------- | ----------------------------------------------------------- |
| POST   | `/publish`           | Unified Live + Scheduled publishing with idempotent retries |
| GET    | `/posts`             | List user posts (filter by status)                          |
| GET    | `/calendar/overview` | Month bounds, per-day status counts, platform stats         |
| GET    | `/calendar/day`      | Paginated posts for specific date (infinite scroll)         |
| GET    | `/posts/:id/thread`  | Get post + all thread siblings                              |
| PATCH  | `/posts/:id`         | Edit DRAFT/SCHEDULED/FAILED post, sync BullMQ job           |
| DELETE | `/posts/:id`         | Cancel scheduled or delete draft/failed post                |

### Dashboard & Analytics (`/api/dashboard`)

| Method | Endpoint           | Description                                                                                                            |
| ------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| GET    | `/summary`         | Real-time dashboard: 5-status totals, 12-month heatmap, hourly peaks, platform breakdown, recent posts                 |
| GET    | `/platform-report` | T8 Platform Report: live platform feeds, KPIs, Top 10 ranked posts, media breakdown, daily series, actionable insights |

---

## Error Handling & Response Envelopes

All endpoints return standardized envelopes from `@aayeshol/types`:

```typescript
// Success
{
  success: true;
  message: string;
  data: T;
}

// Error
{
  success: false;
  message: string;
  error: string;
}
```

The global `HttpExceptionFilter` maps:

- Validation errors → `400 Bad Request` with field-level messages
- Prisma `P2002` (unique constraint) → `409 Conflict`
- Prisma `P2025` (record not found) → `404 Not Found`
- Redis/BullMQ errors → `503 Service Unavailable` with generic message
- Provider HTTP errors → normalized user-safe messages (e.g., Instagram `401` → "Reconnect Instagram in Integrations")

---

## Observability

- **Structured Logging**: Every service method logs with `[requestId]`, `[userId]`, `[ip]`, `[ua]` context via `AuthHelperService.formatContext()`.
- **Pipeline Telemetry**: AI pipeline measures `P1`, `P2`, `P3` latency per request; per-platform model + duration captured in CLS.
- **Error Sanitization**: `sanitizeErrorMessage()` strips internal details (stack traces, keys, URLs) before returning to client.

---

## Security Checklist

- [ ] `ENCRYPTION_KEY` ≥ 32 chars (AES-256-GCM)
- [ ] `JWT_ACCESS_SECRET` and `JWT_SECRET` are distinct, high-entropy strings
- [ ] `FRONTEND_URL` exactly matches production origin (no wildcards)
- [ ] `RESEND_API_KEY` has domain verified for transactional emails
- [ ] OAuth redirect URIs registered in each provider console match `*_CALLBACK_URL` / `*_REDIRECT_URI`
- [ ] `DRIVE_TEMP_TTL_MS` set appropriately for media processing window (default 30 min)
- [ ] Redis `maxmemory-policy` configured (recommend `allkeys-lru`)
- [ ] PostgreSQL connection pooling via `@prisma/adapter-pg` tuned for expected concurrency
