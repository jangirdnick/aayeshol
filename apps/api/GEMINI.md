# Aayeshol v2 Backend (apps/api) - Architecture & Engineering Manual

This document extends the root `GEMINI.md` and contains the dedicated backend architecture, module responsibilities, conventions, and engineering rules for the NestJS 11 application in `apps/api`.

---

## 1. Project Overview & Architectural Responsibilities

The backend is a production-grade, containerized NestJS 11 application running on Node.js (ESM `"type": "module"`). Its primary responsibilities include:

- **Authentication & Authorization**: 2-step OTP flow (Registration, Login, Password Reset), short-lived JWT access tokens (8m), HTTP-only cookie refresh tokens (7h), UUIDv4 challenge IDs, and Redis-backed session caching with PostgreSQL fallback.
- **Social OAuth & Media Integrations**: Multi-platform account linking (LinkedIn, X / Twitter, Meta / Instagram, YouTube + Google Drive via unified Google OAuth) using Passport.js OAuth 2.0 / PKCE, encrypted credential storage (AES-256-GCM), and user profile/avatar synchronization.
- **AI Content Assistant & AI Studio**: Powered by Vercel AI SDK (`ai` v7), `@ai-sdk/google` (Gemini), and `@ai-sdk/openai` (OpenRouter) — Groq removed, no longer used anywhere in the pipeline executing platform-tailored prompt templates, character constraints, thread generation, and multi-platform syndication modes.
- **Media Ingestion & Streaming**: Google Drive media provider streaming high-resolution images/videos directly to background workers without overloading memory.
- **Post Scheduling & Queue Delivery Engine**: Background job processing via Redis and BullMQ, handling retry logic, exponential backoff, rate limits, and failure recovery.
- **Transactional Notifications**: Email notifications via Resend alerting authors of publication outcomes and verification codes.
- **Database & Persistence**: PostgreSQL managed with Prisma 7 ORM via native `@prisma/adapter-pg` driver adapters.

---

## 2. Directory Structure (`apps/api/src/`)

```text
apps/api/
├── prisma/                          # Prisma 7 schema, migrations, prisma7.config.ts
├── src/
│   ├── ai-content/                  # AI Content Generation & AI Studio Engine
│   │   ├── agents/                  # Multi-Agent Architecture (Split by Execution Priority)
│   │   │   ├── priority-1/          # Pre-Gen Context: AuxContextAgent
│   │   │   │   ├── aux.agent.ts     # OpenRouter vision/JSON models (nemotron / gemma-4 fallback)
│   │   │   │   └── aux.types.ts     # AuxAgentInput, AuxOutputSchema, AuxOutput, ModelTier
│   │   │   ├── priority-2/          # Content Generation: Parallel Platform Agents
│   │   │   │   ├── x.agent.ts       # Twitter/X threads (1-5 tweets, <=280 chars each)
│   │   │   │   ├── linkedin.agent.ts# B2B hooks & structured formatting
│   │   │   │   ├── instagram.agent.ts# Visual captions, hashtags, carousels
│   │   │   │   └── youtube.agent.ts # Video descriptions, titles, chapter timestamps
│   │   │   └── priority-3/          # Post-Gen Timing & Thread Gap Engine
│   │   │       ├── scheduler.agent.ts# 24/7 timezone & post-type aware scheduling (0 token cost)
│   │   │       └── scheduler.types.ts# SchedulerPostType, Priority2SchedulerInput, PlatformScheduleRecommendation
│   │   ├── context/                 # CLS-backed Request-Scoped State Management
│   │   │   ├── ai-context.service.ts# initContext, setPriority1Output, setPriority2Post, etc.
│   │   │   └── ai-context.types.ts  # AiGenerationContextData, Priority1/2/3Context types
│   │   ├── dto/                     # AiGenerationPayloadDto (base_content, platforms, tone_dna, language, media_urls, timezone)
│   │   ├── ingestion/               # Multimodal Content Ingestion Layer
│   │   │   ├── content-ingestion.service.ts  # Unified facade: ingestToneDna() + analyzeAttachedMedia()
│   │   │   ├── url-scraper.service.ts        # Fetches & strips HTML from post/article URLs (6s timeout, og-meta first)
│   │   │   └── media-vision.service.ts       # Vision analysis: key-pooled OpenRouter (image) / Gemini (video+doc first)
│   │   ├── prompts/                 # Platform prompt builder functions (*.prompt.ts)
│   │   │   ├── system.prompt.ts     # Universal system persona + tone_dna/master_title injection
│   │   │   ├── x.prompt.ts          # Twitter-specific user prompt builder
│   │   │   ├── linkedin.prompt.ts   # LinkedIn-specific user prompt builder
│   │   │   ├── instagram.prompt.ts  # Instagram-specific user prompt builder
│   │   │   ├── youtube.prompt.ts    # YouTube-specific user prompt builder
│   │   │   └── templates/           # Raw prompt text templates (*.prompt.txt)
│   ├── utils/                     # Key pools + provider factories, refusal detection, structured text fallback, error sanitization
│   │   ├── types/                   # PromptContext, GeneratedPlatformPost, AiGenerationResponse
│   │   ├── ai-content.controller.ts # /ai-content HTTP endpoints (POST /generate)
│   │   ├── ai-content.module.ts     # NestJS AI Content feature module registering all agents
│   │   └── ai-content.service.ts    # Multi-stage orchestrator (Priority 1 → 2 → 3)
│   ├── auth/                        # 2-Step OTP Authentication & Session Module
│   │   ├── decorators/              # CurrentUser, Public route decorators
│   │   ├── dto/                     # Login, Register, VerifyOtp, ForgotPassword DTOs
│   │   ├── guards/                  # JwtAuthGuard, LocalAuthGuard, RefreshTokenGuard
│   │   ├── services/                # AuthService, AuthHelperService, TokenService
│   │   ├── strategies/              # JwtStrategy, RefreshTokenStrategy
│   │   ├── auth.controller.ts       # Auth REST endpoints
│   │   └── auth.module.ts           # Auth module with Redis and Prisma imports
│   ├── common/                      # Shared filters, interceptors, response contracts
│   │   ├── decorators/              # Custom param/route decorators
│   │   ├── filters/                 # Global HttpExceptionFilter
│   │   ├── interceptors/            # TransformResponseInterceptor
│   │   └── response/                # Standard ApiResponse<T> envelopes (successResponse, errorResponse)
│   ├── drafts/                      # SocialPost DRAFT CRUD & Thread Group Management
│   │   ├── dto/                     # CreateDraft, UpdateDraft, DraftQuery DTOs
│   │   ├── drafts.controller.ts     # REST endpoints (/api/drafts/*)
│   │   ├── drafts.service.ts        # Prisma SocialPost (status: DRAFT) persistence
│   │   └── drafts.module.ts
│   ├── dashboard/                   # Platform Report analytics (live platform APIs, per-platform breakdowns)
│   ├── drive/                       # Google Drive Media Browser & Ephemeral TTL Cache
│   │   ├── dto/                     # DriveFilesQueryDto, DriveFileIdParamDto
│   │   ├── drive.controller.ts      # GET /api/drive/files, /api/drive/files/:id/preview
│   │   ├── drive.service.ts         # Drive API v3 listing, ownership checks, TTL temp storage
│   │   └── drive.module.ts
│   ├── generated/                   # Generated Prisma 7 client outputs
│   │   └── prisma/                  # Type-safe client bindings
│   ├── infrastructure/              # Infrastructure-level providers (No controllers)
│   │   ├── cls/                     # nestjs-cls AsyncLocalStorage global setup
│   │   │   └── cls.module.ts        # @Global() ClsModule.forRoot() with x-request-id seeding
│   │   ├── mail/                    # Resend email provider and templates
│   │   └── redis/                   # IORedis centralized connection and cache service
│   ├── posts/                       # Live & BullMQ Scheduled Publishing + Calendar Engine
│   │   ├── dto/                     # PublishPostsDto, CalendarQueryDto, CalendarDayQueryDto
│   │   ├── publishers/              # Platform adapters (LinkedIn, X/Twitter, Instagram, YouTube)
│   │   ├── utils/                   # Signed media proxy token, URL media download/page-link guards (url-media.util.ts)
│   │   ├── posts.controller.ts      # /api/posts/publish, /api/posts/media-proxy/:token, /api/posts/calendar/*
│   │   ├── posts.processor.ts       # BullMQ worker executing delayed scheduled posts
│   │   ├── posts.service.ts         # Immediate & scheduled publishing, calendar aggregations & day pagination
│   │   └── posts.module.ts          # BullMQ queue registration & publisher wiring
│   ├── prisma/                      # PrismaService with PostgreSQL adapter pool
│   ├── social/                      # Social & Media OAuth Integrations, Token Encryption
│   │   ├── constants/               # OAuth scopes & Redis state keys (YouTube + Google Drive, LinkedIn, X, Instagram)
│   │   ├── doc/                     # Architecture & API testing guides (social-doc.md, social-api-test-doc.md)
│   │   ├── dto/                     # OAuthCallbackQueryDto, SocialAccountIdParamDto
│   │   ├── guards/                  # Passport Initiate & Callback Guards (youtube, linkedin, x, instagram)
│   │   ├── strategies/              # Passport OAuth2/PKCE Strategies (youtube, linkedin, x, instagram)
│   │   ├── templates/               # Resend HTML email templates (socialAccountConnectedTemplate)
│   │   ├── types/                   # OAuthStateData, SocialAuthProfile, ConnectedAccountResponse
│   │   ├── utils/                   # CryptoUtil (AES-256-GCM token encryption)
│   │   ├── social.controller.ts     # REST endpoints (/api/social/*)
│   │   ├── social.service.ts        # Core business logic, Redis state, AES-256 encryption & Resend email
│   │   └── social.module.ts         # NestJS SocialModule wiring all strategies & guards
│   ├── app.controller.ts            # Health check controller
│   ├── app.module.ts                # Root application module orchestrating all domains
│   ├── app.service.ts               # Base application service
│   └── main.ts                      # Bootstrap entry point (port 4000, CORS, Cookies, Global Pipes)
├── test/                            # Vitest e2e and integration tests
├── nest-cli.json                    # NestJS CLI config with asset copying ("**/*.txt")
├── package.json                     # API scripts, dependencies, ESM configuration
└── tsconfig.json                    # Strict TypeScript configuration
```

---

## 3. Core Architectural Modules & Workflows

### A. Authentication & Session Security Flow

1. **Step 1: Initiate (Login / Register / Forgot Password)**
   - Client sends Email and/or Password.
   - Strict regex validation executed in DTO (`class-validator`).
   - Backend generates a 6-digit numeric OTP and a UUIDv4 Challenge ID.
   - Stores OTP temporarily in Redis (`auth:otp:${challengeId}`, TTL: 5-10m).
   - Triggers `MailService` to dispatch an OTP email via Resend.
   - Returns `{ challengeId }` to the client.

2. **Step 2: Verify & Issue Tokens**
   - Client sends `{ challengeId, otp }`.
   - Backend validates the OTP against Redis.
   - Evicts the OTP key immediately upon verification (prevent replay attacks).
   - Creates/updates User and Session record in PostgreSQL (Prisma).
   - Caches the session in Redis (`auth:session:${sessionId}`).
   - Issues short-lived Access Token (JWT - 8 min lifetime).
   - Issues long-lived Refresh Token in an `HTTP-Only`, `Secure`, `SameSite=Lax` cookie (7 hours lifetime).

3. **Session Guards & Eviction**
   - `JwtAuthGuard` checks the Redis session cache first. If a cache miss occurs, it falls back to the database `Session` table.
   - On Logout, both the database session and Redis session cache key are purged immediately.

---

### B. Social OAuth & Integration Strategy

- **Connected Platforms**: LinkedIn, X (Twitter), Meta (Instagram), and **YouTube + Google Drive** (connected together via `/api/social/youtube` with `youtube.force-ssl` + `drive.readonly` scopes).
- **Security & Token Encryption**:
  - OAuth access and refresh tokens are encrypted at rest using AES-256-GCM before saving into the database `SocialAccount` table.
  - Decryption happens exclusively in worker processes during publication or token refresh.
  - Social tokens are NEVER returned in API responses or logged.
- **Profile & Avatar Sync**:
  - User avatar and account display name are fetched during the OAuth callback and synced to PostgreSQL.
  - Next.js image domains are configured to load LinkedIn/Twitter/Meta avatars securely.
- **Token freshness**: `SocialService.getDecryptedTokens()` auto-refreshes expired/expiring (<5 min) YouTube/X access tokens inline (persisting the new pair) so dashboard/publishers never call platforms with dead tokens. The 6h `SocialTokenRefreshService` sweep remains for proactive renewal + expiry alerts; auto-refresh providers = YouTube only (X paused). LinkedIn/Instagram rely on the 72h/24h expiry alert emails.
- **YouTube consent params**: the strategy overrides `authorizationParams()` to always send `access_type=offline`, `prompt=consent`, and `include_granted_scopes=true` — without these, reconnects may keep the originally granted scope subset (missing `yt-analytics.readonly`) and skip issuing a refresh token.
- **LinkedIn connections scope is opt-in**: `r_1st_connections_size` is NOT in the default scopes (LinkedIn rejects the whole auth flow if the scope is not authorized in the portal). After enabling it in the Developer Portal, set `LINKEDIN_EXTRA_SCOPES=r_1st_connections_size` and reconnect.
- **Callback URLs**: all strategies normalize callback env values (strips quotes, trailing comments, trailing slash) via `normalizeOAuthCallbackUrl()` in `social.constants.ts`, and log the resolved callback URL at startup. Production must load `.env.production` (`NODE_ENV=production` → envFilePath in `app.module.ts`) and the exact production callback URIs must be registered in Google Cloud Console / LinkedIn Developer Portal.
- **URL media at publish time**: Instagram/YouTube accept direct media URLs natively; LinkedIn downloads direct image URLs via `posts/utils/url-media.util.ts`; social _page_ URLs (watch/reel/post links) are rejected with an actionable error everywhere. X is Coming Soon — no URL work applied there.

---

### C. AI Content Generation Engine (`src/ai-content`)

The AI Content module powers the **AI Studio** using an orchestrated **3-Priority Multi-Agent Pipeline** built with the **Vercel AI SDK** (`ai` v7+), multi-provider LLMs, nestjs-cls request-scoped state, and a deterministic scheduling engine.

#### 1. Three-Stage Multi-Agent Execution Pipeline

```text
┌────────────────────────────────────────────────────────────────┐
│                        USER REQUEST                            │
│  (base_content, platforms, tone_dna, language, media_urls)     │
└────────────────────────────┬───────────────────────────────────┘
                             │
                    initContext() → CLS RAM
                             │
            ┌────────────────┴─────────────────────┐
            │   Media Ingestion (if media_urls)     │
            │   MediaVisionService → holdData()     │
            └────────────────┬─────────────────────┘
                             │
                             ▼
┌────────────────────────────────────────────────────────────────┐
│                      [ PRIORITY 1 ]                            │
│                    AuxContextAgent                             │
│  Input: base_content + tone_dna (URLs / screenshots / samples) │
│  Output: master_title + tone_dna object + core_angles          │
│  Model: OpenRouter FIRST → OpenRouter SECOND → Gemini (key-rotated)│
│  Result → setPriority1Output() → CLS RAM                       │
└────────────────────────────┬───────────────────────────────────┘
                             │
         (Promise.allSettled — all platforms run in parallel)
         │                   │                   │               │
         ▼                   ▼                   ▼               ▼
┌───────────────┐  ┌─────────────────┐  ┌──────────────┐  ┌──────────────┐
│   XAgent      │  │  LinkedinAgent  │  │InstagramAgent│  │ YoutubeAgent │
│ (Standalone)  │  │  (Standalone)   │  │ (Standalone) │  │ (Standalone) │
│               │  │                 │  │              │  │              │
│ Gemini →      │  │ Gemini →        │  │ Gemini →     │  │ Gemini →     │
│ OpenRouter    │  │ OpenRouter      │  │ OpenRouter   │  │ OpenRouter   │
│               │  │                 │  │              │  │              │
│ → setPriority2Post() + holdData(telemetry_*)  → CLS RAM              │
└───────────────┘  └─────────────────┘  └──────────────┘  └──────────────┘
                             │
                    getPriority2Posts() ← CLS RAM
                             │
                             ▼
┌────────────────────────────────────────────────────────────────┐
│                      [ PRIORITY 3 ]                            │
│                     SchedulerAgent                             │
│  Input: GeneratedPlatformPost[] (from CLS RAM) + timezone      │
│  Logic: 24/7 weekday/weekend peak windows by post_type,        │
│         +20m safety buffer, +25m cross-platform stagger,       │
│         dynamic thread gap (2m for 2 tweets, 3m for 3-5)       │
│  Output: PlatformScheduleRecommendation[]                      │
│  Result → setPriority3Schedule() → CLS RAM                     │
│  Cost: 0 LLM tokens, 0 network I/O, pure deterministic TS      │
└────────────────────────────┬───────────────────────────────────┘
                             │
                             ▼
┌────────────────────────────────────────────────────────────────┐
│                      FINAL RESPONSE                            │
│   { title, platforms, data: posts[], schedule: [] }            │
└────────────────────────────────────────────────────────────────┘
```

#### 2. Model Tiering & Fallback Strategy

| Stage                  | Agent                                                       | Primary Model                                                                  | Fallback                                                                                   | Rationale                                                                                                                                                                                                                |
| :--------------------- | :---------------------------------------------------------- | :----------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Priority 1**         | `AuxContextAgent`                                           | OpenRouter: `OPENAI_FIRST_AI_MODEL`                                            | 2nd: OpenRouter `OPENAI_SECOUND_AI_MODEL` → 3rd (last): Google `GOOGLE_AI_MODEL`           | JSON title/tone distillation with API-key rotation on rate limits (`utils/model-providers.util.ts`).                                                                                                                     |
| **Priority 2**         | `XAgent`, `LinkedinAgent`, `InstagramAgent`, `YoutubeAgent` | Google AI: `GOOGLE_AI_MODEL` (default: `gemini-3.5-flash-lite`)                | 2nd: OpenRouter `OPENAI_SECOUND_AI_MODEL` (text) → 3rd: OpenRouter `OPENAI_FIRST_AI_MODEL` | Dedicated platform copywriters with 3-tier cascade (`Gemini → OpenRouter`), parallel via `Promise.allSettled`. Rate limits rotate API keys (`*_1/2/3` pools in `utils/model-providers.util.ts`) before escalating tiers. |
| **Vision (Ingestion)** | `MediaVisionService`                                        | OpenRouter: `OPENAI_FIRST_AI_MODEL` (vision model) → `OPENAI_SECOUND_AI_MODEL` | Google Gemini: `GOOGLE_AI_MODEL` (primary for video files + PDF/docs; fallback for images) | Key-pooled vision analysis for Tone DNA screenshots/references (P1) and attached media (P2). Image URLs are downloaded byte-first (hotlink-safe).                                                                        |
| **Priority 3**         | `SchedulerAgent`                                            | Pure TypeScript (no LLM)                                                       | None                                                                                       | Zero cost, zero latency. 24/7 timezone & post-type aware peak-window scheduling.                                                                                                                                         |

#### 3. CLS State Management (nestjs-cls AsyncLocalStorage)

`AppClsModule` is registered globally in `app.module.ts`. Each HTTP request gets an isolated CLS store seeded by `x-request-id` header.

**Data Flow — Pass vs Hold vs Return:**

| Data                                            | Mechanism                                     | Available To                                                                |
| :---------------------------------------------- | :-------------------------------------------- | :-------------------------------------------------------------------------- |
| `master_title`, `tone_dna`, `core_angles`       | `setPriority1Output()` → **Pass**             | P2 agents via `getPriority1Output()`                                        |
| `media_analyses` (descriptive strings)          | `holdData('media_analyses', ...)` → **Hold**  | P2 agents via `getHeldData('media_analyses')` — hidden from public response |
| `telemetry_twitter`, `telemetry_linkedin`, etc. | `holdData('telemetry_*', ...)` → **Hold**     | Internal only — never serialized to response                                |
| Generated platform posts                        | `setPriority2Post(platform, post)` → **Pass** | P3 SchedulerAgent via `getPriority2Posts()`                                 |
| Schedule recommendations                        | `setPriority3Schedule(schedule)` → **Return** | Included in `AiGenerationResponse.schedule`                                 |

#### 4. Ingestion Layer (`src/ai-content/ingestion/`)

The ingestion layer is a modular facade used in two stages:

- **`ingestToneDna(toneDna?)`** — Called in P1: Accepts `ToneDnaInput` (array of URL strings, image URLs, or writing samples; OR structured `{ reference_urls, screenshot_urls, sample_text }`). Scrapes URLs, runs vision on screenshots, consolidates samples.
- **`analyzeAttachedMedia(mediaUrls)`** — Called before P1: Analyzes user-uploaded media to generate descriptive text. Output is stored as `heldData('media_analyses', string[])` and surfaced into P2 agent prompt context via `media_urls` field.
- **URL routing by kind (parity with Drive):** Tone DNA `reference_urls`/array URLs and attached `media_urls` are classified before ingestion — direct image files go to vision (downloaded bytes first, provider-URL fallback), direct video files go to Gemini video analysis, and page URLs (articles, YouTube/IG/LinkedIn post links) go to the scraper's og-meta + text extraction. At publish time, Instagram/YouTube accept direct file URLs natively, LinkedIn downloads direct image URLs via the shared `posts/utils/url-media.util.ts` helper, and social _page_ URLs are rejected with an actionable message instead of cryptic platform errors. X is Coming Soon — no URL work applied there.

**Ingestion Services:**

| Service                                   | Responsibility                                                                                                                                              |
| :---------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UrlScraperService` / `SocialPageService` | **Coming Soon — removed.** URL ingestion (page scraping, social transcripts, og-image vision) was removed 2026-12-15; Google Drive is the active media path |
| `MediaVisionService`                      | Vision-language model calls: `analyzeScreenshotTone()` for P1 tone extraction, `analyzeMediaAsset()` for P2 media understanding                             |
| `ContentIngestionService`                 | Unified facade orchestrating both services                                                                                                                  |

**URL routing by kind (parity with Drive):** Tone DNA `reference_urls`/array URLs and attached `media_urls` are classified before ingestion — direct **image** files go to vision (downloaded bytes first), direct **video** files (`.mp4/.mov/.webm`) go to Gemini video analysis, **URL ingestion is Coming Soon (removed 2026-12-15):** reference/screenshot/attached URLs are ignored with a warning log; Drive files and sample_text are the active Tone DNA/media paths. Vision models only _describe_ media; P1/P2 text models write the post. Structured-output safety: if a model returns no object (common on free OpenRouter models), the same model is retried in raw-JSON text mode (`utils/structured-fallback.util.ts`) before any key/model switch; refusal outputs are detected (`utils/refusal.util.ts`) and escalate tiers instead of being saved as posts.

#### 5. SchedulerAgent — 24/7 Post-Type & Timezone-Aware Scheduling

`SchedulerAgent` (`agents/priority-3/`) extracts `platform`, `thread_post_count`, and `post_type` from Priority 2 posts and calculates optimal 24/7 publishing slots in the user's IANA `timezone` (default: `'Asia/Kolkata'`):

- **Post Types & Windows (`POST_TYPE_WINDOWS`)**:
  - `thread` (Twitter 2–5 tweets): Weekday 08:00–10:30 & 19:00–21:30 | Weekend 10:00–13:00 & 20:00–22:30
  - `short_take` (Twitter 1 tweet): Weekday 12:00–14:00 | Weekend 14:00–17:00
  - `b2b_deep_dive` (LinkedIn): Weekday 07:30–09:30 & 13:00–14:30 | Weekend 09:30–11:30
  - `visual_caption` (Instagram): Weekday 12:30–14:30 & 18:30–21:30 | Weekend 11:00–15:00 & 19:00–22:00
  - `video_script` (YouTube): Weekday 15:30–18:30 | Weekend 11:00–16:00
- **Safety Buffer & 24/7 Rollover**: Always adds `+20m` safety buffer (`earliestPossible`). If inside a window → keeps `earliestPossible` (`snapped_to_peak: false`); if before → snaps to today's window open; if all today's windows passed → rolls over to tomorrow's first window.
- **Cross-Platform Staggering**: Adds `+25m` per subsequent platform to avoid simultaneous multi-platform blasts.
- **Dynamic Thread Cadence**: `2 tweets → 2m gap`, `3–5 tweets → 3m gap`, plus `thread_total_duration_minutes`.

#### 6. Dynamic Tone DNA Architecture

`tone_dna` in `AiGenerationPayloadDto` accepts three input shapes:

- **Array** (`string[]`): Mix of post URLs, screenshot image URLs, and inline writing samples — auto-detected by `ContentIngestionService`
- **Structured object** (`{ reference_urls, screenshot_urls, sample_text }`): Explicit categorization
- **`undefined`**: No tone reference — `AuxContextAgent` uses platform best-practice defaults

The `AuxContextAgent` distills all inputs into a typed `AuxOutput.tone_dna` object:

```typescript
{
  archetype: string;              // e.g. "Pragmatic Tech Lead"
  voice_rules: string[];          // e.g. ["No corporate jargon", "Use short line breaks"]
  platform_specific_notes: Record<string, string>;  // { twitter: "...", linkedin: "..." }
}
```

#### 7. Platform Copywriting Standards

| Platform        | Content Shape             | Character Budget                 | Key Requirements                                                                 |
| :-------------- | :------------------------ | :------------------------------- | :------------------------------------------------------------------------------- |
| **X (Twitter)** | `string[]` (tweets array) | ≤280 chars per tweet, 1–5 tweets | Thread with 2-min gap; hashtags at thread end                                    |
| **LinkedIn**    | `string`                  | 900–1800 chars recommended       | Hook before fold, double line breaks, B2B trade-offs, peer CTA, 3–5 hashtags     |
| **Instagram**   | `string`                  | Hook in first 125 chars          | Visual-focused, 2–3 short paragraphs, save/share CTA, 5–10 hashtags              |
| **YouTube**     | `string`                  | 500–1000 chars description       | 3 title options, 2-line hook, key takeaways, timestamps outline, search hashtags |

---

### D. Post Scheduling & Background Processing (BullMQ & Redis)

```text
Client (Post Payload + Scheduled Date/Times)
  ↓
NestJS API (ai-content / post controller)
  ↓
Validate Request (DTO + Auth Guards)
  ↓
Persist Post & Scheduled Jobs in PostgreSQL
  ↓
Enqueue Delayed Jobs in BullMQ (backed by Redis)
  ↓
Target Execution Time
  ↓
BullMQ Worker Process
  ↓
Hydrate Post, Decrypt Social Access Tokens
  ↓
Stream Media from Google Drive (if media attached)
  ↓
Publish via Platform Adapter (LinkedIn, X, Instagram, YouTube)
  ↓
Update Status in PostgreSQL (PUBLISHED / FAILED)
  ↓
Send Outcome Email via Resend (MailService)
```

Workers must handle:

- Idempotency and duplicate prevention.
- Exponential backoff and retry strategies for 429/5xx platform responses.
- Graceful shutdown without killing in-flight uploads.

---

## 4. Required Environment Variables

```env
# AI Model Providers
# Groq removed — GROQ_API_KEY/GROQ_MODEL are no longer read anywhere.
# Multi-key pools (rate-limit rotation): OPENAI_API_KEY_1/2/3, GOOGLE_GENERATIVE_AI_API_KEY_1/2/3 (legacy single keys still honored).

OPENAI_API_KEY_1/2/3='sk-or-v1-...'  # OpenRouter key pool (numbered keys first; legacy OPENAI_API_KEY still honored)
OPENAI_FIRST_AI_MODEL='<vision model>'   # P1 tier-1 + Vision primary (image analysis)
OPENAI_SECOUND_AI_MODEL='nvidia/nemotron-3.5-super-vl:free'  # P1 tier-2 + P2 tier-2 (text model)

GOOGLE_GENERATIVE_AI_API_KEY_1/2/3='AI...' # Google key pool (numbered first; legacy GOOGLE_GENERATIVE_AI_API_KEY still honored)
GOOGLE_AI_MODEL='gemini-3.5-flash-lite'  # P2 primary + P1 final fallback + Vision video/doc primary

# Auth & Session
JWT_SECRET='...'
JWT_REFRESH_SECRET='...'

# Database
DATABASE_URL='postgresql://...'

# Redis
REDIS_URL='redis://...'

# Email
RESEND_API_KEY='re_...'
```

> **Note on OPENAI_SECOUND_AI_MODEL**: The environment variable name has a typo ("SECOUND" instead of "SECOND") — this is intentional to match the existing `.env` file. Do NOT rename it without migrating `.env`.

---

## 5. Engineering Principles & Code Standards

### A. Strict Type Safety & ESM Imports

- Avoid `any`. Use `unknown` and narrow with type guards or schemas.
- In ESM (`"type": "module"`), all local relative imports MUST include the `.js` file extension (e.g., `import { ... } from './dto/generate-content.dto.js'`).
- Types for new modules go in a co-located `*.types.ts` file (e.g., `aux.types.ts`, `scheduler.types.ts`).

### B. Controller & Service Separation

- **Controllers**: Keep thin. Exclusively responsible for routing, HTTP status codes, parameter extraction, and returning `successResponse(...)`.
- **Services**: House business logic, external API orchestration, and DB transactions.
- **Infrastructure**: Services like Redis and Mail never have controllers unless exposing public webhooks.

### C. Logging & Secret Protection

- Never use `console.log` in production code. Use `new Logger(ServiceName.name)`.
- Never log passwords, OTPs, JWT secrets, OAuth tokens, or API keys.
- `AuxContextAgent` uses `sanitizeErrorMessage()` to redact API key patterns from all error logs before they reach the logger.

### D. JSDoc Standards

All public methods and classes must have JSDoc comments:

- `/** Description */` for methods and classes
- `@param name Description` for non-obvious parameters
- `@returns Description` for methods returning complex types

---

## 6. Agent Skills (`.agents/skills`)

The `apps/api/.agents/skills` directory contains specialized skill packages. AI agents MUST inspect these before making changes:

| Skill Name                                 | Path                                                           | Primary Triggers                                                  |
| :----------------------------------------- | :------------------------------------------------------------- | :---------------------------------------------------------------- |
| **`prisma-upgrade-v7`**                    | `apps/api/.agents/skills/prisma-upgrade-v7`                    | Prisma v7 breaking changes, driver adapters, `prisma7.config.ts`  |
| **`prisma-client-api`**                    | `apps/api/.agents/skills/prisma-client-api`                    | Type-safe queries, `$transaction`, relations, filtering           |
| **`prisma-orm-setup`**                     | `apps/api/.agents/skills/prisma-orm-setup`                     | `schema.prisma` models, relations, cascades, JSDoc docstrings     |
| **`prisma-driver-adapter-implementation`** | `apps/api/.agents/skills/prisma-driver-adapter-implementation` | Native driver adapter (`@prisma/adapter-pg`) connection pools     |
| **`prisma-postgres`**                      | `apps/api/.agents/skills/prisma-postgres`                      | PostgreSQL-specific features (JSONB, arrays, composite indexes)   |
| **`prisma-cli`**                           | `apps/api/.agents/skills/prisma-cli`                           | `prisma generate`, `prisma migrate dev`, `prisma db push`         |
| **`ai-sdk`**                               | `apps/api/.agents/skills/ai-sdk`                               | Vercel AI SDK usage (`generateObject`, `generateText`, streaming) |
| **`code-review`**                          | `apps/api/.agents/skills/code-review`                          | Before any significant refactor or feature implementation         |

---

## 7. Definition of Done for Backend Changes

A backend feature is complete only when:

1. It follows modular boundaries in `apps/api/src/`.
2. TypeScript compiles with 0 errors (`pnpm --filter api check-types`).
3. Assets (like `.txt` prompt files) are accounted for in `nest-cli.json`.
4. Inputs are validated with `class-validator` / `class-transformer` or Zod schemas.
5. All secrets and sensitive tokens are encrypted or redacted from logs.
6. Responses conform to standard `ApiResponse<T>` envelopes.
7. All public methods have JSDoc `/** ... */` comments.
8. No `any` types — use `unknown` + type guards where needed.
