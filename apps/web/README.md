# Aayeshol Web (`apps/web`)

Frontend SaaS application built with **Next.js 16** (App Router), **React 19**, **Tailwind CSS v4**, **shadcn/ui** (`@base-ui/react`), **TanStack Query v5**, and **Zod v4**.

---

## Architecture & Directory Layout

The application separates Next.js App Router entry points (`app/`) from domain-driven feature modules (`modular/`) and shared UI primitives (`components/ui/`):

```text
apps/web/
├── app/
│   ├── layout.tsx             # Root layout, fonts, theme & React Query providers
│   ├── globals.css            # Tailwind CSS v4 @theme inline & OKLCH design tokens
│   ├── account/               # Auth routes (login, register, forgot-password, OTP verification)
│   ├── dashboard/
│   │   ├── page.tsx           # Analytics overview, activity heatmap & Platform Report
│   │   ├── ai-studio/         # Multi-platform AI content generator, previews & publisher
│   │   ├── calendar/          # Monthly/day content calendar & infinite-scroll post drawer
│   │   ├── assets/            # Google Drive media browser & preview modal
│   │   ├── integrations/      # OAuth social account connection management
│   │   └── settings/          # Profile, security/sessions, preferences & legal links
│   ├── privacy-policy/        # Public privacy policy document
│   └── terms/                 # Public terms of service document
├── modular/                   # Domain modules (api, hooks, schemas, components, store)
│   ├── account/
│   ├── ai-studio/
│   ├── calendar/
│   ├── dashboard/
│   ├── drafts/
│   ├── drive/
│   ├── integrations/
│   ├── legal/
│   ├── posts/
│   └── settings/
├── components/ui/             # shadcn/ui Base UI components & Quill RichTextEditor
└── lib/                       # Shared API client, error parser, query client & cn helper
```

---

## Key Frontend Capabilities

### 1. AI Studio (`modular/ai-studio`)

**Multi-Platform Composer**: Generates tailored copy for LinkedIn, Instagram, and YouTube (with X / Twitter marked _Coming Soon_ and non-selectable).

**Synced Card & Dialog Editing**: Edits, schedules, and validation errors stay synchronized between `PostComposerSection` cards and `PlatformPostDialog` platform-native previews via a shared `platformPosts` state map and `platformSchedules` recommendations.

**Rich Text & Media**: Wraps Quill v2 (`components/ui/rich-text-editor.tsx`) with custom toolbar for social formatting; integrates Google Drive file selection (`modular/drive`) via `DriveAttachmentStrip` and `DriveMediaPickerDialog`.

**Session-Scoped Draft Persistence**: Preserves active composer state in `localStorage` across route navigation using `modular/ai-studio/utils/ai-studio-storage.util.ts`:

- `PersistedAiStudioDraft` captures `selectedPlatforms`, `platformPosts`, `platformSchedules`, `generatedTitle`, `language`, `customInstructions`, `toneDna`, `toneDnaDriveFiles`, `editingContext`, `masterTitle`, `platformSchedulesFull`, `toneDnaDriveFilesFull`
- Versioned schema (`STORAGE_VERSION = 2`) with migration from v1
- SPA session marker (`isSpaSessionActive`) clears stale drafts on full browser refresh but preserves across client-side navigation
- `editingContext` links to existing `SocialPost` (`postId`, `draftGroupId`, `status`) for "Load in AI Studio" workflow

**Tone DNA System**: Accepts inspiration from reference URLs, screenshot/image URLs, Google Drive file IDs, or direct text samples; analyzed by Priority 1 `AuxContextAgent` to extract archetype, voice rules, and platform-specific notes.

**Generation Pipeline UX**: `StudioProcessDialog` visualizes 3-priority pipeline progress (Context → Platform Copy → Schedule) with real-time stage updates; `AiPipelineDialog` shows per-platform results with success/failure badges and model telemetry.

**Refine & Remix**: `PlatformPostDialog` exposes "Refine" action calling `/api/ai-content/refine` (skips P1/P3, reuses master title/Tone DNA) and "Remix" to create new generation from published post context.

### 2. Dashboard & Platform Report (`modular/dashboard`)

**Recharts Visualizations**:

- Publishing activity area chart (last 14 days, 5-status stacked)
- 12-month GitHub-style activity heatmap with peak-hour indicators
- Hourly activity distribution (0–23h) with weekday peak window detection
- Platform breakdown cards with status counts and token health indicators

**Platform Report (T8)**: Live/cached channel metrics with 5-minute Redis TTL:

- **KPIs**: Total reach, net followers, total posts, avg engagement/post
- **Audience**: Followers/connections/subscribers with delta (platform-reported where available, cache fallback)
- **Media Breakdown**: Posts/Reels/Carousels/Stories/Shorts/Videos with engagement aggregates
- **Top 10 Ranked Posts**: Cross-platform engagement scoring (`likes + 2×comments + 3×shares + 2×saves + 0.1×views`) with AI Studio remix CTAs
- **Daily/Weekly Series**: Posts, engagement, views, audience gained/lost (YouTube Analytics provides real daily series; Instagram/LinkedIn fall back to post-based buckets)
- **Actionable Insights**: Auto-generated `winner` (replicate top hook), `opportunity` (channel efficiency), `cadence` (idle connected accounts), `permission` (scope notices with reconnect CTAs)
- **Date Range Filters**: `7d`, `30d`, `90d`, `365d`, `custom` with weekly bucketing for ranges >120 days

### 3. Content Calendar & Assets (`modular/calendar`, `modular/assets`)

**Calendar** (`/dashboard/calendar`):

- Month-aware post markers by status (`DRAFT`, `SCHEDULED`, `PUBLISHING`, `PUBLISHED`, `FAILED`) with color-coded dots
- Platform summary grids per month (counts per platform per status)
- Sortable/filterable day popup with infinite scroll (`useCalendarDayPostsQuery`)
- Direct handoff to AI Studio ("Edit in Studio") or post deletion
- Timezone-aware date boundaries (user-selected IANA timezone, defaults to `Asia/Kolkata`)

**Google Drive Assets Browser** (`/dashboard/assets`):

- Live Drive listing via `useDriveFilesQuery` with pagination, category filters (images, videos, documents), search
- Preview modal with thumbnail/video playback
- One-click **Use in AI Studio** → injects `drive_file_ids` into composer, triggers media analysis
- Secure: all metadata verified server-side via `DriveService.getAuthorizedFileMetadata()`; never trusts client-provided file info

### 4. State, Networking & Error Handling

| Layer              | Technology                                                    | Purpose                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Server State**   | `@tanstack/react-query` v5                                    | Query keys typed in `modular/*/hooks/*.keys.ts`; automatic caching, background refetch, optimistic updates                                                 |
| **Client State**   | `zustand` v5                                                  | Lightweight UI/composer state (e.g., `useAiStudioStore`, `useCalendarStore`)                                                                               |
| **API Client**     | Axios (`lib/api-client.ts`)                                   | Base URL from `NEXT_PUBLIC_BACKEND_API_URL`; automatic token refresh on 401 via `/api/auth/refresh`; request/response interceptors for error normalization |
| **Error Handling** | `ApiClientError`, `parseStudioApiError`, shared error helpers | Unified user-facing error formatting; distinguishes validation, auth, rate limit, provider errors                                                          |
| **Validation**     | `zod` v4                                                      | Runtime form and payload validation; schemas co-located with features (`modular/*/schemas/*.schema.ts`)                                                    |

---

## Styling & Design System

- **Tailwind CSS v4**: Configured with `@tailwindcss/postcss` and CSS `@theme inline` tokens in [`app/globals.css`](./app/globals.css).
- **Themes**: Pure OLED `#000000` dark mode alongside light mode using OKLCH color tokens, restrained orange/emerald/red status accents, and `tw-animate-css` transitions (avoiding `backdrop-blur-*` utilities for performance).
- **Components**: Built on `shadcn/ui` (`base-nova` preset, `@base-ui/react`, `cva`, `lucide-react`).
- **Design Tokens**: OKLCH provides perceptually uniform color space — `oklch(0.98 0 0)` for backgrounds, `oklch(0.15 0 0)` for foreground, semantic tokens for `primary`, `secondary`, `destructive`, `success`, `warning`, `info` with consistent light/dark variants.

---

## Scripts

Run from `apps/web` or via `pnpm --filter web <script>` from the monorepo root:

| Command                          | Description                                      |
| -------------------------------- | ------------------------------------------------ |
| `pnpm --filter web dev`          | Start Next.js development server on port `3000`  |
| `pnpm --filter web build`        | Create production build (`next build --webpack`) |
| `pnpm --filter web start`        | Start production Next.js server                  |
| `pnpm --filter web check-types`  | Run `next typegen && tsc --noEmit`               |
| `pnpm --filter web lint`         | Run ESLint with `--max-warnings 0`               |
| `pnpm --filter web format`       | Format source files with Prettier                |
| `pnpm --filter web format:check` | Verify Prettier formatting                       |

---

## Environment Variables

Configure `apps/web/.env.local` (or `apps/web/.env.production` for production builds):

| Variable                      | Description                                              | Example                     |
| ----------------------------- | -------------------------------------------------------- | --------------------------- |
| `NEXT_PUBLIC_BACKEND_API_URL` | Base URL of the Aayeshol API including the `/api` prefix | `http://localhost:3001/api` |
| `WEB_PORT`                    | Optional local dev port override (defaults to `3000`)    | `3000`                      |

---

## Key Implementation Details

### AI Studio State Persistence (`modular/ai-studio/utils/ai-studio-storage.util.ts`)

```typescript
// Versioned draft schema with migration
interface PersistedAiStudioDraft {
  version: 2;
  updatedAt: number;
  selectedPlatforms: AITargetPlatform[];
  platformPosts: PlatformPostsMap; // Quill HTML per platform
  platformSchedules: PlatformScheduleMap; // SchedulerAgent recommendations
  generatedTitle: string | null;
  language: AILanguage;
  customInstructions: string;
  toneDna: ToneDnaInput;
  toneDnaDriveFiles: DriveMediaItem[];
  editingContext: PersistedAiStudioEditingContext | null; // Links to SocialPost
  masterTitle: string | null; // Priority 1 master title
  platformSchedulesFull: Record<string, PlatformScheduleRecommendation>;
  toneDnaDriveFilesFull: DriveMediaItem[];
}
```

**SPA Session Logic**:

```typescript
let isSpaSessionActive = false; // Module-level, resets on full reload

export function loadOrResetAiStudioDraft(userId) {
  if (!isSpaSessionActive) {
    isSpaSessionActive = true;
    clearAiStudioDraft(userId); // Fresh load = clean slate
    return null;
  }
  // ... load from localStorage with version migration
}
```

### API Client Resilience (`lib/api-client.ts`)

```typescript
// Automatic refresh token rotation on 401
instance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      await refreshAccessToken(); // POST /api/auth/refresh
      return instance(originalRequest);
    }
    return Promise.reject(normalizeError(error));
  },
);
```

### TanStack Query Key Factories

Each feature module exports typed keys in `hooks/*.keys.ts`:

```typescript
// modular/ai-studio/hooks/ai-studio.keys.ts
export const aiStudioKeys = {
  all: ['ai-studio'] as const,
  generate: (payload: AiGenerationPayload) => [...aiStudioKeys.all, 'generate', payload] as const,
  refine: (dto: RefineContentDto) => [...aiStudioKeys.all, 'refine', dto] as const,
};
```

### Calendar Timezone Handling

All date boundaries computed in user's IANA timezone via `formatDateInTimezone()` (shared with API):

```typescript
// Deterministic YYYY-MM-DD via formatToParts (locale-independent)
const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: tz,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).formatToParts(date);
// Returns "2025-01-15" regardless of locale
```

---

## Component Architecture Patterns

### Domain Module Structure

Each `modular/<feature>/` follows:

```
modular/<feature>/
├── api/              # Axios calls → typed responses
├── hooks/            # TanStack Query hooks + keys
├── schemas/          # Zod validation schemas
├── components/       # Feature-specific React components
├── types/            # Feature-local TypeScript types
├── utils/            # Feature-specific utilities
├── store/            # Zustand stores (if needed)
└── index.ts          # Public barrel exports
```

### Example: Drive Module (`modular/drive/`)

| File                                    | Responsibility                                                        |
| --------------------------------------- | --------------------------------------------------------------------- |
| `api/drive.api.ts`                      | `listMediaFiles`, `getFileMetadata`, `streamPreview`, `streamContent` |
| `hooks/use-drive-files-query.ts`        | `useDriveFilesQuery`, `useDriveFileQuery`, `useDrivePreviewQuery`     |
| `schemas/drive.schema.ts`               | `ListDriveFilesQuerySchema`, `DriveMediaItemSchema`                   |
| `components/DriveMediaPickerDialog.tsx` | Multi-select with category tabs, search, preview                      |
| `components/AssetsLibraryView.tsx`      | Grid/list view, infinite scroll, "Use in AI Studio" action            |
| `utils/ai-studio-link.util.ts`          | Injects selected `drive_file_ids` into AI Studio composer via store   |

---

## Error Boundaries & Loading States

- **Route-level**: Next.js App Router `error.tsx` / `loading.tsx` in each dashboard segment
- **Feature-level**: `ApiErrorDialog` (AI Studio), `StudioCelebrationDialog` (success), skeleton loaders for calendar/assets
- **Query-level**: TanStack Query `placeholderData`, `isLoading`, `isError` states drive UI
- **Form-level**: Zod + React Hook Form validation with inline field errors

---

## Performance Considerations

- **Code Splitting**: Next.js App Router automatically splits by route; heavy features (AI Studio, Calendar) lazy-loaded
- **Image Optimization**: `next/image` for Drive thumbnails; `DriveThumbnail` component with blur placeholders
- **Query Deduplication**: TanStack Query `staleTime: 5 * 60 * 1000` for dashboard feeds; `gcTime: 10 * 60 * 1000`
- **Bundle Size**: `@base-ui/react` (headless) instead of full Radix; `lucide-react` tree-shaken icons; no `backdrop-blur` utilities

---

## Testing Strategy

- **Unit**: Vitest for utilities, schemas, store logic (`pnpm --filter web test`)
- **Integration**: React Testing Library for component behavior
- **E2E**: Playwright (configured separately) for critical user flows (auth, AI generation, publish)
- **Type Safety**: `next typegen && tsc --noEmit` in CI

---

## Deployment Notes

- **Build Output**: `next build --webpack` produces `.next/` with standalone output for container deployment
- **Environment**: `NEXT_PUBLIC_BACKEND_API_URL` must be set at build time for API client
- **Static Assets**: Public files served from `public/`; Drive media proxied via API (never direct)
- **Caching**: `Cache-Control` headers set by API; frontend relies on TanStack Query cache + HTTP caching
