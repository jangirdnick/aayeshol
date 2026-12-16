# Aayeshol AI Content Engine - API Testing & Frontend Integration Guide

Is document me **AI Content Generation (`ai-content`)** API ko test karne aur **Next.js Frontend UI (AI Studio)** se connect karne ka complete step-by-step reference diya gaya hai (cURL, Postman, Request DTOs, Validation Rules, aur Response Shapes ke saath).

---

## 1. Base URL & Global Response Envelope

- **Local API Base URL:** `http://localhost:3001/api` (configured via `API_PORT` / `PORT` in `.env`, global prefix `/api` in `main.ts`)
- **Validation:** NestJS global `ValidationPipe` (`whitelist: true`, `transform: true`) active hai. Invalid fields `400 Bad Request` return karenge.

### Success Response Envelope (`200 OK`)

```json
{
  "success": true,
  "message": "AI content generated successfully",
  "data": {
    "title": "...",
    "platforms": ["twitter", "linkedin"],
    "data": [/* GeneratedPlatformPost[] */],
    "schedule": [/* PlatformScheduleRecommendation[] */],
    "model": "gemini-3.5-flash-lite"
  }
}
```

### Error Response Envelope (`400` / `503` via Global `HttpExceptionFilter`)

```json
{
  "success": false,
  "statusCode": 400,
  "errorCode": "VALIDATION_ERROR",
  "message": "platforms must not be empty"
}
```

---

## 2. Endpoints Matrix

| Action                                         | Method | URL Path                   | Status Code | Description                                                                                             |
| :--------------------------------------------- | :----- | :------------------------- | :---------- | :------------------------------------------------------------------------------------------------------ |
| **Generate Multi-Platform Content & Schedule** | `POST` | `/api/ai-content/generate` | `200 OK`    | Runs Priority 1 (Tone DNA + Title) → Priority 2 (Parallel Platform Posts) → Priority 3 (24/7 Schedule). |
| **Refine Single Platform Post**                | `POST` | `/api/ai-content/refine`   | `200 OK`    | Rewrites one platform's existing post against `instruction` without re-running P1 or P3.                |

---

## 3. Request Payload Specification (`AiGenerationPayloadDto`)

| Field                 | Type           | Required | Allowed Values / Rules                                                      | Default          | Description                                                                                       |
| :-------------------- | :------------- | :------- | :-------------------------------------------------------------------------- | :--------------- | :------------------------------------------------------------------------------------------------ |
| `base_content`        | `string`       | **Yes**  | Non-empty string                                                            | —                | Core idea, topic, notes, ya draft jisse posts generate karne hain.                                |
| `platforms`           | `string[]`     | **Yes**  | Non-empty array of `'twitter' \| 'linkedin' \| 'instagram' \| 'youtube'`    | —                | Target social platforms.                                                                          |
| `language`            | `string`       | No       | `'english' \| 'hindi' \| 'hinglish'`                                        | `'english'`      | Output writing language.                                                                          |
| `custom_instructions` | `string`       | No       | Any string                                                                  | —                | Extra formatting rules, negative constraints, ya specific instructions.                           |
| `tone_dna`            | `ToneDnaInput` | No       | `{ reference_urls?, screenshot_urls?, drive_file_ids?, sample_text? }`      | —                | Google Drive files + `sample_text` are active for Tone DNA extraction (URL scraping Coming Soon). |
| `drive_file_ids`      | `string[]`     | No       | Up to 10 Google Drive file IDs                                              | —                | Attached Drive images/videos/PDFs analyzed by `MediaVisionService`.                               |
| `media_urls`          | `string[]`     | No       | Array of image/media URLs                                                   | —                | Legacy URL list (currently ignored with warning; use `drive_file_ids`).                           |
| `timezone`            | `string`       | No       | Valid IANA timezone (e.g., `'Asia/Kolkata'`, `'America/New_York'`, `'UTC'`) | `'Asia/Kolkata'` | Priority 3 `SchedulerAgent` ke 24/7 peak-window calculation ke liye user timezone.                |

---

## 4. Testing Scenarios (cURL & Postman Examples)

### Test 1: Minimal Payload (Quick Smoke Test)

Sirf required fields (`base_content` aur `platforms`) ke saath test karne ke liye:

```bash
curl -X POST http://localhost:3001/api/ai-content/generate \
  -H "Content-Type: application/json" \
  -d '{
    "base_content": "We migrated our NestJS background queues to BullMQ with Redis and reduced job retry latency by 40%.",
    "platforms": ["twitter", "linkedin"]
  }'
```

### Test 2: Full Payload (Tone DNA + Language + Media + Timezone)

Saare features (Hinglish, Tone DNA URLs/samples, media vision, aur custom timezone) ek saath test karne ke liye:

```bash
curl -X POST http://localhost:3001/api/ai-content/generate \
  -H "Content-Type: application/json" \
  -d '{
    "base_content": "Building a 3-priority multi-agent AI pipeline in NestJS using Vercel AI SDK and nestjs-cls for zero-Redis-overhead request state.",
    "platforms": ["twitter", "linkedin", "instagram", "youtube"],
    "language": "hinglish",
    "timezone": "Asia/Kolkata",
    "custom_instructions": "Keep it practical and developer-focused. Avoid generic AI hype words.",
    "tone_dna": {
      "sample_text": "Direct, builder-to-builder tone with short punchy sentences and real architecture trade-offs."
    }
  }'
```

### Test 3: Validation Error Check (`400 Bad Request`)

```bash
curl -X POST http://localhost:3001/api/ai-content/generate \
  -H "Content-Type: application/json" \
  -d '{
    "base_content": "",
    "platforms": ["tiktok"]
  }'
```

Expected `400 Bad Request` (since `base_content` is empty and `'tiktok'` is not in `['twitter', 'linkedin', 'instagram', 'youtube']`).

---

## 5. Sample `200 OK` Response Payload

```json
{
  "success": true,
  "message": "AI content generated successfully",
  "data": {
    "title": "Why We Built a 3-Priority Multi-Agent Pipeline with CLS RAM",
    "platforms": ["twitter", "linkedin"],
    "data": [
      {
        "platform": "twitter",
        "content": [
          "1/ Most AI wrappers burn Redis & DB writes just to pass state between agents.\n\nWe moved our 3-priority NestJS pipeline to in-memory AsyncLocalStorage (nestjs-cls).",
          "2/ Priority 1 (OpenRouter FIRST -> SECOND -> Gemini) extracts Tone DNA + Master Title.\nPriority 2 runs X, LinkedIn, IG & YT agents in parallel.\nPriority 3 calculates 24/7 peak schedules with 0 LLM tokens.",
          "3/ Result: Faster responses, cleaner telemetry isolation, and zero Redis bloat."
        ],
        "character_count": 462
      },
      {
        "platform": "linkedin",
        "content": "Passing intermediate LLM state through Redis on every request adds unnecessary network hops...\n\n[Full LinkedIn B2B post]",
        "character_count": 1240
      }
    ],
    "schedule": [
      {
        "platform": "twitter",
        "recommended_time": "2026-12-08T02:30:00.000Z",
        "display_time_local": "08:00 AM (Tomorrow)",
        "post_type": "thread",
        "reason": "Thread of 3 tweets scheduled with 3-minute cadence (6m total). Morning coffee & commute window for long-form thread dwell time.",
        "thread_gap_minutes": 3,
        "thread_total_duration_minutes": 6,
        "snapped_to_peak": true,
        "timezone": "Asia/Kolkata"
      },
      {
        "platform": "linkedin",
        "recommended_time": "2026-12-08T02:55:00.000Z",
        "display_time_local": "08:25 AM (Tomorrow)",
        "post_type": "b2b_deep_dive",
        "reason": "B2B executive & engineering peak before daily standups.",
        "snapped_to_peak": true,
        "timezone": "Asia/Kolkata"
      }
    ],
    "model": "gemini-3.5-flash-lite"
  }
}
```

---

## 6. Frontend UI (`apps/web`) Integration Notes

1. **Auto-Detect User Timezone in Browser:**
   Frontend se request bhejte waqt user ka browser timezone automatically pass karein:
   ```typescript
   const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; // e.g. "Asia/Kolkata"
   ```
2. **Rendering `data` (Platform Posts) Safely:**
   - `platform === 'twitter'`: `post.content` ek **`string[]`** (array of tweets) hota hai — isko thread cards ke roop mein render karein.
   - `linkedin` / `instagram` / `youtube`: `post.content` ek **`string`** hota hai.
3. **Rendering `schedule` (Priority 3):**
   - UI mein direct `display_time_local` (e.g. `"08:00 AM (Tomorrow)"`) aur `reason` badge show karein.
   - Agar `thread_gap_minutes` present ho toh thread drip indicator (`"3 min gap • 6 min total"`) display karein.
   - Backend scheduling/queue submission ke liye `recommended_time` (ISO 8601 UTC string) use karein.
4. **Loading State / Timeout Expectation:**
   - Pipeline Priority 1 + Parallel Priority 2 LLM calls karta hai (aur agar `tone_dna` URLs/images ya `media_urls` hon toh scraping/vision bhi chalti hai), isliye frontend Axios/React Query mutation timeout kam se kam `60000ms` (60s) rakhein.
