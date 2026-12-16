# Aayeshol Dashboard Platform Report (T8) - Architecture & Technical Reference

## 1. Overview & Objective

The **Dashboard Platform Report** module (`apps/api/src/dashboard/`) provides centralized cross-platform performance analytics for authenticated Aayeshol users via `GET /api/dashboard/platform-report`.

**Live platform-first (v2):** For normal authenticated users, display data is fetched live from platform APIs (YouTube Data API v3 + Analytics API, Instagram Graph API, LinkedIn REST) with a 5-minute Redis feed cache. It does **not** depend on DB-stored post metrics for counts/totals — `SocialPost` rows are only used to (a) link a live post back to AI Studio (`dbPostId`) and (b) fall back for LinkedIn's post list, whose partner-only read scope standard apps cannot use (metrics on those posts are still fetched live).

**Demo Mode (`demo-platform-report.data.ts`):** When `userId` matches `DEMO_USER_ID` (default `cmxpt6eko000202p2j6v33slf`), `DashboardService.getPlatformReport()` short-circuits before any DB, Redis, or external API call and returns a deterministic static JSON dataset (`buildDemoPlatformReport`) covering Instagram, YouTube, LinkedIn, X (_Coming Soon_), KPIs, Top 10 Posts, and Actionable Insights filtered by the requested date window and platform.

**Range & Defaults:** Default query range is `365d` (`12M`); custom date ranges support up to `MAX_CUSTOM_RANGE_DAYS = 1825` (5 years). LinkedIn's platform card is currently surfaced in the UI as _Under development_ while X (Twitter) is _Coming Soon_.

---

## 2. Data Sources & Metric Definitions

| Metric                  | Calculation / Source                                                                                                                                                                                                                                                                                                   | Fallback                                                                                                              |
| :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| **Engagement Score**    | `likes + comments*2 + shares*3 + saves*2 + views*0.1` rounded to 1 decimal                                                                                                                                                                                                                                             | Null individual fields count as `0`                                                                                   |
| **Top 10 Posts**        | Live platform posts in the selected window sorted by `engagementScore` desc, ranked `1–10`. Each item carries full `content`, `mediaType`, `thumbnailUrl`, `savesCount` for AI Studio remix/repurpose/Tone-DNA handoff                                                                                                 | Empty array when nothing published in range                                                                           |
| **Per-platform totals** | Sums over in-window live posts: engagement, reactions (likes), comments, shares, saves; `accountReach` = sum of views/impressions (IG: per-media `reach` when present)                                                                                                                                                 | `null` (`—` in UI) per missing metric                                                                                 |
| **Audience count**      | Live totals: YouTube subscribers (`channels.statistics`), Instagram followers (`me.followers_count`), LinkedIn 1st-degree connections (`networkSizes`, needs portal-enabled `r_1st_connections_size` + `LINKEDIN_EXTRA_SCOPES` opt-in + reconnect)                                                                     | `null` + explanatory `scopeNotice`                                                                                    |
| **Audience delta**      | YouTube: platform-reported `subscribersGained − subscribersLost` for the window (Analytics API, `audienceDeltaSource: 'platform'`). Instagram/LinkedIn expose no history API → cached-baseline delta only (`'cache'`, labelled), else `null` (`'unavailable'`). Never fabricated                                       | See source field on the report                                                                                        |
| **Media breakdown**     | In-window posts grouped by content type (IG: Reels/Posts/Images/Carousels; YT: Shorts vs Videos; LinkedIn: Posts) with count/likes/comments/shares/saves/views                                                                                                                                                         | Empty array                                                                                                           |
| **Daily series**        | Day buckets from live posts (posts/engagement/views) merged with YouTube Analytics `dimensions=day` (views + subs gained/lost); ranges >120 days bucket weekly; audience total only on first/last bucket derived from live count ± window net                                                                          | Series may be sparse/null fields when platforms don't report history                                                  |
| **YouTube extras**      | Lifetime `channelViewsTotal`, `channelVideoCount`, watch time + avg view duration (Analytics API; precise error parsing distinguishes missing scope vs API-not-enabled vs quota)                                                                                                                                       | Data-API-only aggregates (likes/comments totals, avg video length from durations) still shown without Analytics scope |
| **Instagram extras**    | Lifetime `media_count`, per-media insights (`reach/views/shares/saved`, 30 most recent), Stories aggregates from `/me/stories` (count/reach/views), followers-vs-non-followers reach split                                                                                                                             | Insights failures degrade to base like/comment counts                                                                 |
| **LinkedIn extras**     | Live author-post list attempted first (v2 `ugcPosts?q=authors`, then REST `posts?q=author` — both partner-gated, usually 403 for standard apps) → fallback: Aayeshol-published posts enriched with live `ugcPosts` statistics (reactions/comments/shares/impressions). One consolidated notice explains the limitation | Text-only posts when no live stats                                                                                    |
| **Fetch failures**      | Per-platform `fetchError` (401 expired token / 403 scope / 429 quota / other HTTP) surfaced as `scopeNotice` on the platform card + detail panel; failed feeds are **never cached** as successful data                                                                                                                 | Reconnect/Sync actions in UI                                                                                          |

Tokens are obtained via `SocialService.getDecryptedTokens()` (which now auto-refreshes expired YouTube/X tokens inline). Redis keys: feeds `dashboard:platform-feed:v2:{accountId}` (300s), insights `dashboard:insights:v2:{accountId}:{start}:{end}` (300s), follower cache-baselines `dashboard:follower-history:{accountId}` (120d).

---

## 3. Directory Structure

```text
apps/api/src/dashboard/
├── doc/
│   ├── dashboard-doc.md
│   └── dashboard-api-test-doc.md
├── dto/
│   └── platform-report.dto.ts
├── dashboard.controller.ts
├── dashboard.service.ts
├── dashboard.service.spec.ts
├── demo-platform-report.data.ts
└── dashboard.module.ts
```

---

## 4. Security & Reliability Rules

- **Authenticated User Scoping**: Every query filters strictly by `userId` from `JwtAuthGuard`.
- **Token Protection**: OAuth access tokens are decrypted in memory (via the auto-refreshing `getDecryptedTokens`) and never logged or serialized; URLs in logs are masked.
- **No Fabricated Metrics**: Unavailable scopes or unsynced fields return `null` with an explanatory notice rather than mock numbers. Audience deltas are labelled by source (`platform` vs `cache` vs `unavailable`).
- **Timezone Precision**: Date windows (`7d`, `30d`, `90d`, `365d`, `custom`) are evaluated in the user's validated IANA `timezone`.
- **Bounded Fan-out**: Instagram per-media insights run with small batches (5 concurrent, 30 most recent media); YouTube pagination is capped (150 videos); every upstream fetch has an 8s timeout and failure degrades only that platform/metric.
