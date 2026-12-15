# AI Content Multi-Agent Architecture (`src/ai-content/agents/`)

This directory contains the **3-Priority Multi-Agent Pipeline** orchestrated by [`AIContentService`](../ai-content.service.ts) and backed by request-scoped **CLS RAM** ([`AiContentContextService`](../context/ai-context.service.ts)).

---

## Execution Pipeline Overview

```text
User Request (POST /ai-content/generate)
  │
  ├─► initContext() ──► CLS RAM (AiGenerationContextData)
  ├─► analyzeAttachedMedia() (optional) ──► holdData('media_analyses')
  │
  ├─► [Priority 1] AuxContextAgent
  │     └─► setPriority1Output({ master_title, tone_dna, core_angles })
  │
  ├─► [Priority 2] Parallel Platform Agents (Promise.allSettled)
  │     ├── XAgent         ──► setPriority2Post('twitter', post) + holdData('telemetry_twitter')
  │     ├── LinkedinAgent  ──► setPriority2Post('linkedin', post) + holdData('telemetry_linkedin')
  │     ├── InstagramAgent ──► setPriority2Post('instagram', post) + holdData('telemetry_instagram')
  │     └── YoutubeAgent   ──► setPriority2Post('youtube', post) + holdData('telemetry_youtube')
  │
  └─► [Priority 3] SchedulerAgent
        └─► calculateSchedule(posts, { timezone }) ──► setPriority3Schedule(schedule)
```

---

## Priority Breakdown

### Priority 1: `priority-1/aux.agent.ts` (`AuxContextAgent`)

- **Role**: Pre-generation context strategist. Extracts a unified `master_title`, structured `tone_dna` (`archetype`, `voice_rules`, `platform_specific_notes`), and `core_angles`.
- **Ingestion**: `ContentIngestionService` analyzes Google Drive assets (TTL temp files) + sample text. URL-based ingestion (reference/screenshot/attached URLs) is **Coming Soon** — URL inputs are ignored with a warning. Vision models only describe media; P1/P2 write the copy.
- **Models**: OpenRouter FIRST (`OPENAI_FIRST_AI_MODEL`, vision) → OpenRouter SECOND (`OPENAI_SECOUND_AI_MODEL`, text) → Google Gemini (`GOOGLE_AI_MODEL`). Groq removed. Rate-limit/transient failures rotate API keys (`OPENAI_API_KEY_1/2/3` pool) before escalating; refusal outputs escalate immediately (`utils/refusal.util.ts`).
- **CLS Output**: `setPriority1Output()` (passed to Priority 2).

### Priority 2: `priority-2/` (Parallel Platform Specialists)

All 4 agents are standalone, self-contained NestJS injectables running in parallel via `Promise.allSettled`:

- `x.agent.ts` (`XAgent`) — 1–5 tweet threads (`tweets: string[]`, each ≤280 chars).
- `linkedin.agent.ts` (`LinkedinAgent`) — B2B technical posts with hooks and trade-offs.
- `instagram.agent.ts` (`InstagramAgent`) — Visual-hook captions (hook within 125 chars) + hashtags.
- `youtube.agent.ts` (`YoutubeAgent`) — 3 high-CTR title options, hook, takeaways, chapter timestamps.
- **Models**: Google Gemini (`GOOGLE_AI_MODEL`, key-rotated) → OpenRouter SECOND (text) → OpenRouter FIRST. Refusals escalate tiers without same-tier retry and are never saved as posts.
- **CLS Input**: Reads `getPriority1Output()`, `getContext()?.input`, and `getHeldData<string[]>('media_analyses')`.
- **CLS Output**:
  - **Pass**: `setPriority2Post(platform, post)` → consumed by Priority 3 and returned in `AiGenerationResponse.data`.
  - **Hold**: `holdData('telemetry_<platform>', ...)` → internal only (never returned in public API response).

### Priority 3: `priority-3/scheduler.agent.ts` (`SchedulerAgent`)

- **Role**: Deterministic 24/7 post-type & timezone-aware scheduling engine (0 LLM tokens, 0 network I/O).
- **Inputs**: `GeneratedPlatformPost[]` from CLS RAM + optional IANA `timezone` (defaults to `'Asia/Kolkata'`).
- **Logic**:
  1. Extracts `platform`, `thread_post_count`, and `post_type` (`thread`, `short_take`, `b2b_deep_dive`, `visual_caption`, `video_script`).
  2. Evaluates current time + **20-minute safety buffer** in the user's timezone.
  3. Matches **Weekday (Mon–Fri)** vs **Weekend (Sat–Sun)** peak windows (`POST_TYPE_WINDOWS`) with 24/7 rollover to tomorrow if today's windows have passed.
  4. Applies **+25-minute cross-platform stagger** per subsequent platform.
  5. Computes dynamic Twitter thread cadence (`2 tweets → 2m gap`, `3–5 tweets → 3m gap`) and `thread_total_duration_minutes`.
- **CLS Output**: `setPriority3Schedule(schedule)` → returned in `AiGenerationResponse.schedule`.

---

## Final Response Contract

[`AIContentController`](../ai-content.controller.ts) wraps `AiGenerationResponse` inside `successResponse('AI content generated successfully', result)`:

- **Returned**: `title` (`master_title`), `platforms`, `data` (`GeneratedPlatformPost[]`), `schedule` (`PlatformScheduleRecommendation[]`), `model`.
- **Held internally in CLS (not returned)**: `tone_dna`, `core_angles`, `media_analyses`, and `telemetry_*`.
