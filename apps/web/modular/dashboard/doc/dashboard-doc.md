# Aayeshol Dashboard Module (Frontend) - Architecture & T8 Platform Report Reference

## 1. Overview

The `apps/web/modular/dashboard/` domain powers the responsive dashboard shell (`DashboardShell.tsx` + `components/sidebar/*`), unified page header (`DashboardPageHeader.tsx`), overview analytics (`DashboardOverviewView.tsx`, `PublishingHeatmapCard.tsx`), and the **T8 Platform Report** (`PlatformReportSection.tsx`, live platform-first data or zero-DB static demo report for demo users — see `apps/api/src/dashboard/doc/dashboard-doc.md`).

### Overview Visualizations (`DashboardOverviewView.tsx` & `PublishingHeatmapCard.tsx`)

- **Recharts Publishing Activity Area Chart**: Multi-status stacked area chart across `DRAFT`, `SCHEDULED`, `PUBLISHING`, `PUBLISHED`, and `FAILED`.
- **12-Month Activity Heatmap (`PublishingHeatmapCard.tsx`)**: GitHub-style day/hour matrix highlighting peak publishing days and time slots with orange intensity scale (`oklch` / semantic dark & light canvas tokens) and interactive tooltips.
- **Channel Token Health Bars**: Displays remaining OAuth token validity per connected platform (treating `tokenExpiresAt === null` as permanently `Active` for lifetime demo or non-expiring credentials) so expired/expiring tokens are spotted before scheduling breaks.
- **Recent Activity & Channel Status**: Live post feed filterable by status with links to AI Studio and Calendar.

---

## 2. T8 Platform Report Components & Data Flow

1. **API Client (`api/dashboard.api.ts`)**:
   - `dashboardApi.getPlatformReport(query)` → `GET /api/dashboard/platform-report`
   - `dashboardApi.syncAnalytics()` → `POST /api/posts/analytics/sync`
2. **TanStack Query Hooks (`hooks/use-platform-report.ts`)**:
   - `useDashboardPlatformReportQuery` — 60s `staleTime`, automatic 5-minute polling (`refetchInterval: 300_000`), and window focus revalidation.
   - `useSyncDashboardAnalyticsMutation` — triggers on-demand engagement sync and invalidates `analytics` & `posts` query keys.
3. **UI (`components/PlatformReportSection.tsx`)**:
   - **Date Range Selector**: `7D`, `30D`, `90D`, `12M` (365d), and `Custom` (`startDate` / `endDate` date pickers).
   - **4 KPI Tiles**: `Total Reach`, `Net Audience Growth` (labelled by delta source platform/cache), `Published Posts`, `Avg Engagement` (`—` when metric unavailable).
   - **Clickable Channel Cards**: `LinkedIn`, `Instagram`, `YouTube`, and `X` (`Soon` badge, disabled). Each card shows platform-native audience (Connections / Followers / Subscribers), reach and engagement for the window. When a live fetch fails or a scope is missing, an amber notice (401 expired / 403 scope / 429 quota, or LinkedIn scope guidance) appears on the card itself and in the detail panel with a reconnect shortcut.
   - **Per-platform detail panel**: platform-specific stat grids (LinkedIn impressions/reactions; IG reach/views/profile visits/saves/shares + follower split + stories; YouTube subs gained/lost, lifetime channel views, watch time, avg durations), a **content breakdown** bar list (Reels/Posts/Carousels/Stories, Shorts/Videos), and a **daily/weekly trend chart** (Recharts; Engagement/Views/Audience tabs; >120d ranges bucket weekly), plus the platform's Top 3 posts.
   - **Top 10 Ranked Posts**: compact single-line rows ranked `1–10` by `likes + comments×2 + shares×3 + saves×2 + views×0.1`, with aligned column headings (`#`, `Post`, `Likes`, `Comments`, `Shares`, `Saves`, `Views`, `Score`), post thumbnails, media-type badges, and icon actions. Rows link to `/dashboard/ai-studio?postId=...` and live external permalinks.
4. **"Use in AI Studio" handoff (`lib/analytics-handoff.ts`, sessionStorage, one-shot)**:
   - Every Top-10/Top-3 post offers **Remix** (same platform), **Repurpose** (another platform), and **Tone DNA sample** actions. The full live caption + metrics + source URL travel to AI Studio, where the URL lands in BOTH Tone DNA Reference URLs and the target post card's URL field (rendered as a clean link tile for page URLs, image preview for direct image URLs).
   - See `apps/web/modular/ai-studio` (`AiStudioView` consumes the handoff once on mount) — post cards frame media at platform-native ratios (IG reel 9:16 / photo intrinsic, LinkedIn 1.91:1 photo & 16:9 video, YouTube 16:9).
