# Aayeshol AI Studio Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/ai-studio/`** domain powers `/dashboard/ai-studio` — Aayeshol's multi-platform content creation workbench for generating, refining, previewing, saving, and publishing social posts across LinkedIn, Instagram, and YouTube (with X / Twitter disabled as _Coming Soon_).

---

## 2. Directory Structure

```text
apps/web/modular/ai-studio/
├── api/ai-studio.api.ts                     # HTTP clients for POST /api/ai-content/generate & /refine
├── components/
│   ├── AiStudioView.tsx                     # Root orchestrator, state sync, URL/analytics/Drive handoffs
│   ├── AiStudioHeader.tsx                   # Mode controls, reset/reload action, action bar
│   ├── AiConversationSection.tsx            # Prompt composer, language selector, Drive media attachments
│   ├── ToneDnaCard.tsx                      # Tone DNA presets, reference/screenshot URLs, Drive refs, sample text
│   ├── AiResponseSection.tsx                # AI generation summary & feedback panel
│   ├── PostComposerSection.tsx              # Synchronized platform post cards (no platform selected by default)
│   ├── PlatformPostDialog.tsx               # Platform-native preview/edit dialog + Refine action + multi-media layout
│   ├── StudioProcessDialog.tsx              # SVG status & live progress animation for generation/publishing/drafts
│   ├── AiPipelineDialog.tsx                 # 3-priority pipeline stage visualization & per-platform telemetry
│   ├── StudioCelebrationDialog.tsx          # Compact completion animation for Draft / Publish actions
│   └── ApiErrorDialog.tsx                   # Standardized error dialog backed by shared api-error.util.ts
├── doc/ai-studio-doc.md                     # Module technical reference (this file)
├── hooks/
│   ├── ai-studio.keys.ts                    # Typed TanStack Query keys
│   └── use-generate-ai-content-mutation.ts  # Single-flight AI generation & refine hooks
├── schemas/ai-studio.schema.ts              # Zod v4 schemas for generation & per-platform validation
├── types/index.ts                           # Re-exports & studio composer types
└── utils/
    ├── ai-studio-error.util.ts              # Wraps shared parseApiError() from @/lib/errors
    ├── ai-studio-storage.util.ts            # Versioned localStorage draft persistence (STORAGE_VERSION = 2)
    └── tone-presets.util.ts                 # Built-in Tone DNA presets
```

---

## 3. Key Workflows & Invariants

1. **Synchronized Cards & Platform Dialog**: Validation errors, rich-text edits (Quill `RichTextEditor`), schedules, and attached media stay synchronized between `PostComposerSection` cards and `PlatformPostDialog` platform-native previews.
2. **Session-Scoped Draft Persistence (`ai-studio-storage.util.ts`)**: Saves `PersistedAiStudioDraft` under `aayeshol:ai-studio:draft:{userId}` (`STORAGE_VERSION = 2`) with a module-level `isSpaSessionActive` marker so client-side navigation restores the active workspace while full browser reloads or explicit reset actions clear stale drafts.
3. **Handoffs & Deep Links**:
   - `?postId=<id>`: Hydrates existing `DRAFT` / `SCHEDULED` / `FAILED` / `PUBLISHED` posts (from Calendar or Dashboard) into edit/retry/delete mode (`editingContext`).
   - `?driveFileId=...`: Attaches a selected Google Drive asset from `/dashboard/assets`.
   - `lib/analytics-handoff.ts`: Consumes one-shot Top-10 post Remix / Repurpose / Tone DNA handoffs from Dashboard.
4. **Refinement & Deletion**: Users can refine an individual platform post via `POST /api/ai-content/refine` inside `PlatformPostDialog`, retry failed posts in-place (`item.id` reused by backend), or delete an existing DB post directly.
