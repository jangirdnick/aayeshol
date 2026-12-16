# Aayeshol v2

**AI-powered, multi-platform social media management, scheduling, and analytics platform** built as a TypeScript monorepo with **Turborepo** and **pnpm workspaces**.

Aayeshol streamlines content creation and distribution across **LinkedIn**, **Instagram**, and **YouTube** (with **X / Twitter** currently paused as _Coming Soon_), combining a multi-provider AI studio, Google Drive media streaming, queue-driven scheduling, and live platform analytics.

---

## Architecture Overview

```text
aayeshol/
├── apps/
│   ├── api/                 # NestJS 11 REST API, OAuth vault, AI pipeline & BullMQ workers (:3001/api)
│   └── web/                 # Next.js 16 (App Router) + React 19 SaaS dashboard (:3000)
├── packages/
│   └── types/               # @aayeshol/types — shared TypeScript contracts & ApiResponse envelopes
├── .env.example             # Monorepo environment variable template
├── pnpm-workspace.yaml      # pnpm workspace & shared catalog definitions
└── turbo.json               # Turborepo task graph & caching configuration
```

### Workspace Responsibilities

| Workspace        | Package / App     | Responsibility                                                                                                                                                | Documentation                      |
| ---------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `apps/api`       | `api`             | Authentication (2-step OTP), AES-256-GCM OAuth token vault, AI content pipeline, Google Drive streaming, BullMQ workers, Prisma 7 + PostgreSQL, Redis, Resend | [API README](./apps/api/README.md) |
| `apps/web`       | `web`             | Next.js 16 App Router UI, AI Studio, Content Calendar, Dashboard analytics, Drive Assets browser, Integrations & Settings                                     | [Web README](./apps/web/README.md) |
| `packages/types` | `@aayeshol/types` | Shared DTOs, `ApiResponse<T>`, auth, social, AI content, draft, publish, calendar, Drive, and dashboard contracts                                             | —                                  |

### Core Data Flow

1. **Contract-First Types**: Shared interfaces live in `packages/types` (`@aayeshol/types`) and are consumed by both `apps/api` and `apps/web` via `workspace:*` protocol.
2. **Authentication**: 2-step OTP verification with short-lived JWT access tokens (8 min), HTTP-only cookie refresh tokens (7 hr), Redis session caching (`auth:session:{sessionId}`) with PostgreSQL fallback, and comprehensive audit trails (IP, User-Agent, device ID).
3. **AI Content & Scheduling**: `apps/web` submits prompts, Tone DNA references, and Google Drive file IDs to `apps/api`, which runs a 3-priority AI pipeline (OpenRouter + Google Gemini with multi-key rotation) and schedules jobs via BullMQ + Redis.
4. **Media & Publishing**: Background workers stream media from Google Drive through TTL temporary storage to LinkedIn, Instagram (Meta Graph API), and YouTube, then send transactional email notifications via Resend.

---

## Tech Stack

| Layer                     | Technologies                                                                                                                   |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Monorepo & Tooling**    | Turborepo v2, `pnpm@11.25.0`, TypeScript `5.6.x`, ESLint 9, Prettier 3, Husky 9, `lint-staged`                                 |
| **Runtime**               | Node.js `>= 24`                                                                                                                |
| **Backend (`apps/api`)**  | NestJS 11, Prisma 7 (`@prisma/adapter-pg`), PostgreSQL, Redis (`ioredis`), BullMQ, Resend, Vercel AI SDK (`ai`)                |
| **Frontend (`apps/web`)** | Next.js 16, React 19, Tailwind CSS v4, shadcn/ui (`@base-ui/react`), TanStack Query v5, Zustand v5, Zod v4, Recharts, Quill v2 |

---

## Prerequisites

- **Node.js** `>= 24`
- **pnpm** `11.25.0` (recommended via Corepack: `corepack enable`)
- **PostgreSQL** (local or managed, e.g. Neon)
- **Redis** (required for OTP challenges, session caching, feed caching, and BullMQ queues)

---

## Quick Start

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment Variables

Copy the root template and populate credentials for both workspaces:

```bash
cp .env.example .env
```

See [`.env.example`](./.env.example) for all required database, Redis, JWT/encryption, Resend, AI provider, and social OAuth variables, and refer to the workspace READMEs for app-specific notes.

### 3. Build Shared Types & Prepare Database

```bash
# Build @aayeshol/types before starting apps
pnpm --filter @aayeshol/types build

# Generate Prisma 7 client and run database migrations
cd apps/api && pnpm exec prisma generate && pnpm exec prisma migrate dev
```

### 4. Start Development Servers

Run all workspaces concurrently through Turborepo from the repository root:

```bash
pnpm dev
```

- **Web**: `http://localhost:3000`
- **API**: `http://localhost:3001/api` (configurable via `API_PORT` / `PORT`)

---

## Monorepo Scripts

Run all commands from the repository root so Turborepo orchestrates task dependencies and caching:

| Command             | Description                                                                          |
| ------------------- | ------------------------------------------------------------------------------------ |
| `pnpm dev`          | Start `api`, `web`, and workspace watchers in development mode                       |
| `pnpm build`        | Build `@aayeshol/types`, `api`, and `web` in dependency order                        |
| `pnpm check-types`  | Run TypeScript type-checking (`tsc --noEmit` / `next typegen`) across all workspaces |
| `pnpm lint`         | Run ESLint / Oxlint across all workspaces                                            |
| `pnpm lint:fix`     | Run ESLint with `--fix` across workspaces                                            |
| `pnpm format`       | Format codebase with Prettier                                                        |
| `pnpm format:check` | Verify Prettier formatting without modifying files                                   |
| `pnpm audit:warn`   | Check dependency security advisories (`warn` level)                                  |

### Adding Workspace Dependencies

Install packages into the target workspace rather than the monorepo root:

```bash
pnpm --filter api add <package>
pnpm --filter web add <package>
pnpm --filter @aayeshol/types add <package>
```

---

## Security & Engineering Standards

- **Zero-Secret Commits**: `.env`, `.env.local`, and `.env.production` files are gitignored; OAuth tokens are encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`).
- **Pre-Commit Quality Gates**: Husky + `lint-staged` automatically run ESLint (`--fix`) and Prettier on staged files before commits.
- **Standardized API Envelopes**: All API responses and errors conform to `ApiResponse<T>` / `ApiErrorResponse` defined in `@aayeshol/types`.
- **Token Rotation & Replay Protection**: Refresh tokens use rotation with 5-hour family window; old tokens retained for network retry safety but marked for cleanup. Expired tokens trigger proactive family revocation.
- **OAuth State Integrity**: Single-use PKCE state parameters stored in Redis with 10-minute TTL, immediately consumed on callback.
- **Rate Limit & Failover**: AI providers rotate across `OPENAI_API_KEY_1..3` (OpenRouter) and `GOOGLE_GENERATIVE_AI_API_KEY_1..3` (Gemini) on rate limits or transient `503` errors.

---

## Project Philosophy

Aayeshol is built for **production reliability** over feature velocity:

- **Explicit over implicit**: Every async operation has timeout guards (`AbortSignal.timeout`), every external call has typed error handling, and every cache write has a semantic TTL.
- **Observability by default**: Structured logging with request IDs, correlation context (IP, UA), and latency measurements at each pipeline stage.
- **Contract-first development**: Shared types are the source of truth; backend and frontend evolve independently but never drift.
- **Graceful degradation**: Partial AI generation failures return per-platform results instead of hard errors; live dashboard falls back to synced DB data when platform APIs are unavailable.
- **Security at rest and in transit**: AES-256-GCM encryption for all OAuth tokens, HTTP-only SameSite=Lax cookies for refresh tokens, SHA-256 hashing for all OTP challenges and refresh token storage.

---

## Key Architectural Decisions

| Decision                        | Rationale                                                                                                                                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Turborepo + pnpm workspaces** | Deterministic builds, remote caching, and independent versioning of shared packages                                                                                                                            |
| **NestJS 11 + Prisma 7**        | Decorator-based DI, built-in validation pipes, and type-safe database access with adapter-pg for connection pooling                                                                                            |
| **3-Priority AI Pipeline**      | Separates context synthesis (Priority 1), platform copywriting (Priority 2), and deterministic scheduling (Priority 3) — enables parallel execution, partial failure handling, and independent model selection |
| **BullMQ for scheduling**       | Redis-backed delayed jobs with exponential backoff, idempotent retries (update existing `SocialPost` record), and job deduplication via `jobId`                                                                |
| **Google Drive TTL proxy**      | Streams large media through ephemeral signed URLs (`DRIVE_TEMP_TTL_MS`) so Instagram Graph API can fetch directly without exposing OAuth tokens                                                                |
| **TanStack Query v5 + Zod v4**  | Server state with automatic caching/invalidation + runtime validation at API boundaries                                                                                                                        |
| **OKLCH design tokens**         | Perceptually uniform color space enables consistent theming across light/dark modes without manual hex tuning                                                                                                  |

---

## License

MIT — see [LICENSE](./LICENSE) for details.
