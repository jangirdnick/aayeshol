# Aayeshol AI Content Engine (`src/ai-content`) - Architecture & Technical Reference

## 1. Overview & Architectural Objective

**Aayeshol v2** ka **AI Content Generation Engine** ek **3-Priority Multi-Agent Pipeline** hai jo ek single raw idea (`base_content`), optional dynamic Tone DNA (reference URLs, screenshots, writing samples), aur attached media ko multi-platform, publish-ready social media content aur 24/7 smart schedules mein convert karta hai.

### Core Architectural Principles:

- **Zero-Redundancy 3-Priority Pipeline:**
  - **Priority 1 (`AuxContextAgent`)**: Sabse pehle unified `master_title`, structured `tone_dna`, aur `core_angles` synthesize karta hai.
  - **Priority 2 (Platform Agents)**: `XAgent`, `LinkedinAgent`, `InstagramAgent`, aur `YoutubeAgent` parallel (`Promise.allSettled`) mein run hote hain.
  - **Priority 3 (`SchedulerAgent`)**: Zero-token deterministic TypeScript engine jo 24/7 weekday/weekend peak windows, safety buffer, cross-platform staggering, aur thread gaps calculate karta hai.
- **Request-Scoped CLS RAM (`nestjs-cls`)**: Har HTTP request ko ek isolated `AsyncLocalStorage` context milta hai. Intermediate data (e.g., `tone_dna`, `media_analyses`, `telemetry_*`) RAM mein hold rehta hai aur public API response ko pollute nahi karta.
- **Resilient Multi-Provider Cascade**: OpenRouter + Google Gemini models automatic fallback chain ke saath configured hain (Groq removed). Har provider ke paas 3-key pool (`OPENAI_API_KEY_1/2/3`, `GOOGLE_GENERATIVE_AI_API_KEY_1/2/3`) hai — rate-limit/transient error par pehle key rotate hoti hai, saari keys exhaust hon tabhi agla model. Refusal outputs detect hokar tier-escalate hote hain, kabhi post nahi bante.

---

## 2. System Architecture & Data Flow Diagram

```mermaid
flowchart TD
    Client["Client / Frontend UI (AI Studio)"] -->|"POST /api/ai-content/generate"| Ctrl["AIContentController"]
    Ctrl --> Svc["AIContentService (Orchestrator)"]

    Svc -->|"1. initContext(payload)"| CLS[("CLS RAM\nAsyncLocalStorage")]
    Svc -->|"2. media_urls? -> analyzeAttachedMedia()"| Ing["ContentIngestionService"]
    Ing -->|"OpenRouter Vision / Gemini"| CLS

    Svc -->|"3. Priority 1"| P1["AuxContextAgent\n(OpenRouter FIRST -> SECOND -> Gemini)"]
    P1 <-->|"ingestToneDna(URLs / Screenshots)"| Ing
    P1 -->|"setPriority1Output(master_title, tone_dna, core_angles)"| CLS

    Svc -->|"4. Priority 2 (Promise.allSettled)"| P2
    subgraph P2 ["Parallel Platform Copywriters (Gemini -> OpenRouter)"]
        X["XAgent (1-5 tweets <=280 chars)"]
        LI["LinkedinAgent (B2B deep dive)"]
        IG["InstagramAgent (Visual caption)"]
        YT["YoutubeAgent (Titles + chapters)"]
    end

    P2 -->|"setPriority2Post() + holdData(telemetry_*)"| CLS

    Svc -->|"5. Priority 3 (0 LLM tokens)"| P3["SchedulerAgent\n24/7 Peak Windows + Stagger + Thread Gap"]
    CLS -->|"getPriority2Posts()"| P3
    P3 -->|"setPriority3Schedule()"| CLS

    Svc -->|"6. Return AiGenerationResponse"| Ctrl
    Ctrl -->|"successResponse(200 OK)"| Client
```

---

## 3. Directory Structure & Component Breakdown

```text
apps/api/src/ai-content/
├── agents/
│   ├── README.md                        # Multi-agent architecture & CLS contract summary
│   ├── priority-1/
│   │   ├── aux.agent.ts                 # AuxContextAgent (OpenRouter FIRST -> SECOND -> Gemini, key-rotated)
│   │   └── aux.types.ts                 # AuxAgentInput, AuxOutputSchema, AuxOutput, ModelTier
│   ├── priority-2/
│   │   ├── x.agent.ts                   # X/Twitter thread generator (1-5 tweets)
│   │   ├── linkedin.agent.ts            # LinkedIn B2B post generator
│   │   ├── instagram.agent.ts           # Instagram visual caption generator
│   │   └── youtube.agent.ts             # YouTube title & description generator
│   └── priority-3/
│       ├── scheduler.agent.ts           # Deterministic 24/7 peak-window scheduler
│       └── scheduler.types.ts           # SchedulerPostType, Priority2SchedulerInput, PlatformScheduleRecommendation
├── context/
│   ├── ai-context.service.ts            # CLS RAM manager (Pass / Hold / Return)
│   └── ai-context.types.ts              # AiGenerationContextData, Priority1/2/3Context
├── doc/
│   ├── ai-content-doc.md                # Architecture & technical reference (this file)
│   └── ai-content-api-test-doc.md       # API testing, cURL, payload & frontend integration guide
├── dto/
│   ├── generate-content.dto.ts          # AiGenerationPayloadDto (class-validator)
│   └── refine-content.dto.ts            # RefineContentDto (single-platform rewrite)
├── ingestion/
│   ├── content-ingestion.service.ts     # Unified facade for Tone DNA & media analysis (Drive + text)
│   └── media-vision.service.ts          # Vision analysis (key-pooled: OpenRouter image, Gemini video/doc first)
├── prompts/
│   ├── media-context.util.ts            # Attached Drive media + analysis prompt context formatting
│   ├── system.prompt.ts                 # Universal persona + Tone DNA/Master Title injection
│   ├── x.prompt.ts                      # Twitter prompt builder
│   ├── linkedin.prompt.ts               # LinkedIn prompt builder
│   ├── instagram.prompt.ts              # Instagram prompt builder
│   ├── youtube.prompt.ts                # YouTube prompt builder
│   └── templates/                       # Raw prompt text templates (*.prompt.txt)
├── types/
│   └── ai-content.types.ts              # PromptContext, GeneratedPlatformPost, AiGenerationResponse
├── utils/
│   ├── error-sanitize.util.ts           # Credential/API-key redaction in error logs
│   ├── model-providers.util.ts          # KeyPool rotation (OPENAI_API_KEY_1..N, GOOGLE_GENERATIVE_AI_API_KEY_1..N)
│   ├── refusal.util.ts                  # Model refusal & loop detector
│   └── structured-fallback.util.ts      # Raw-JSON text fallback when generateObject returns no tool call
├── ai-content.controller.ts             # POST /api/ai-content/generate & POST /api/ai-content/refine
├── ai-content.module.ts                 # NestJS module wiring
└── ai-content.service.ts                # End-to-end 3-priority orchestrator & single-platform refine
```

---

## 4. CLS State Management: Pass vs Hold vs Return

| Data                                                    | Storage Method                     | Lifecycle Role                         | Exposed to Client?   |
| :------------------------------------------------------ | :--------------------------------- | :------------------------------------- | :------------------- |
| `input` (`base_content`, `platforms`, `timezone`, etc.) | `initContext(payload)`             | Read by P1, P2, P3                     | `platforms` only     |
| `media_analyses` (Vision descriptions)                  | `holdData('media_analyses', ...)`  | **Hold** — injected into P2 prompts    | **No**               |
| `master_title`                                          | `setPriority1Output()`             | **Pass** to P2 & **Return** as `title` | **Yes (`title`)**    |
| `tone_dna`, `core_angles`                               | `setPriority1Output()`             | **Pass** to P2 prompts                 | **No**               |
| `GeneratedPlatformPost[]`                               | `setPriority2Post(platform, post)` | **Pass** to P3 & **Return** as `data`  | **Yes (`data`)**     |
| `telemetry_<platform>` (model, latency)                 | `holdData('telemetry_*', ...)`     | **Hold** — internal observability      | **No**               |
| `PlatformScheduleRecommendation[]`                      | `setPriority3Schedule(schedule)`   | **Return** as `schedule`               | **Yes (`schedule`)** |

---

## 5. Model Tiering & Fallback Strategy

| Stage                              | Primary Model                                                           | Fallback Tier(s)                                                                                     | Notes                                                                                                                                                                                                                                                                                                  |
| :--------------------------------- | :---------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Priority 1 (`AuxContextAgent`)** | OpenRouter `OPENAI_FIRST_AI_MODEL` (vision model)                       | 1. OpenRouter `OPENAI_SECOUND_AI_MODEL` (text model)<br>2. Google `GOOGLE_AI_MODEL` (final fallback) | Sequential cascade with credential redaction (`sanitizeErrorMessage`) and prompt injection tags (`<untrusted_user_content>`, `<untrusted_tone_references>`). Rate-limit/transient errors rotate API keys within the tier first (`utils/model-providers.util.ts` pools, cooldown = Retry-After or 60s). |
| **Priority 2 (Platform Agents)**   | Google AI: `GOOGLE_AI_MODEL` (`gemini-3.5-flash-lite`)                  | 1. OpenRouter `OPENAI_SECOUND_AI_MODEL` (text)<br>2. OpenRouter `OPENAI_FIRST_AI_MODEL`              | Runs in parallel via `Promise.allSettled`; one platform failing does not fail the entire request unless all fail. Same key-rotation behaviour as P1 (`generation-cascade.ts`).                                                                                                                         |
| **Vision (`MediaVisionService`)**  | OpenRouter `OPENAI_FIRST_AI_MODEL` → `OPENAI_SECOUND_AI_MODEL` (images) | Google AI: `GOOGLE_AI_MODEL` (first choice for video files + PDF/docs; fallback for images)          | Used for Tone DNA screenshots/references (P1) and attached `media_urls` (P2). Image URLs are downloaded byte-first (12MB cap, UA) before provider URL fetch. Vision models only _describe_ media — post copy is written by P1/P2 text models from those summaries.                                     |
| **Priority 3 (`SchedulerAgent`)**  | Pure TypeScript (No LLM)                                                | N/A                                                                                                  | 0 tokens, 0 network latency.                                                                                                                                                                                                                                                                           |

---

## 5b. Resilience Notes (rate limits, refusals, structured fallback)

- **Key pools** (`utils/model-providers.util.ts`): `OPENAI_API_KEY_1..5` (+ legacy `OPENAI_API_KEY`) and `GOOGLE_GENERATIVE_AI_API_KEY_1..5` (+ legacy) form shared process-wide pools. On HTTP 429 (or transient 5xx/timeout) the current key is cooled down (Retry-After header or 60s) and the same model retries with the next key; only when every key is cooling does the cascade escalate to the next model. Attempt logs show the active key (`[key 2/3]`).
- **Refusal firewall** (`utils/refusal.util.ts`): outputs matching refusal patterns (e.g. `ERROR 451: I CANNOT FULFILL…`) or repeated-line loops are rejected — no same-tier retry, immediate tier escalation, and on the last tier the platform fails explicitly instead of saving the refusal as a post.
- **Structured text fallback** (`utils/structured-fallback.util.ts`): if `generateObject` yields `NoObjectGeneratedError` (common on free OpenRouter models that don't emit tool calls), the same model is retried in raw-JSON text mode; extraction handles fences/think tags, balanced braces, wrong-key JSON remapping, and plain-text posts for single-field schemas, then schema-validates locally. All `generateObject`/`generateText` calls set `maxRetries: 0` so the SDK never burns the same dead key internally — key rotation is owned by the pools above (429 + transient errors like Google `high demand` overloads rotate keys; attempt logs show `[key N/M]`).
- **URL ingestion Coming Soon (removed 2026-12-15):** Tone DNA reference/screenshot URLs and attached media URLs are ignored with a warning; Google Drive files + `sample_text` are the active paths. (Previous scraper/social-page enrichment was removed — Drive full-file analysis is more accurate than page scraping.)
- **All-platform failure response:** If every platform in Priority 2 fails after key rotation and fallback tiers, `AIContentService` throws `ServiceUnavailableException` (HTTP `503`) rather than saving or returning synthetic placeholder copy.
- **Single-platform refine (`POST /api/ai-content/refine`):** `RefineContentDto` rewrites a single platform's existing post against a targeted `instruction` without re-running Priority 1 (`AuxContextAgent`) or Priority 3 (`SchedulerAgent`).
- **Disconnect cancellation:** `AIContentController` binds Express `req.on('close')` to an `AbortController` so browser navigation or user cancellation aborts in-flight LLM/vision requests immediately.

## 6. Priority 3: 24/7 Scheduling Rules Summary

1. **Current Time + Buffer**: Uses current timestamp + **20-minute safety buffer** (`earliestPossible`), normalized to user `timezone` (default: `'Asia/Kolkata'`).
2. **Post-Type Windows (`POST_TYPE_WINDOWS`)**: Evaluates separate **Weekday (Mon–Fri)** and **Weekend (Sat–Sun)** peak windows for `thread`, `short_take`, `b2b_deep_dive`, `visual_caption`, and `video_script`.
3. **24/7 Rollover**: If all of today's windows for that post type have passed, automatically schedules on tomorrow's first peak window.
4. **Cross-Platform Staggering**: Adds `+25 minutes` per subsequent platform in the batch.
5. **Twitter Thread Cadence**: `2 tweets → 2m gap`, `3–5 tweets → 3m gap`, and calculates `thread_total_duration_minutes`.
