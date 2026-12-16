# Aayeshol Drafts Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/drafts/`** domain wraps `/api/drafts` CRUD endpoints with Zod validation and TanStack Query hooks so AI Studio (`AiStudioView`) can save, list, reload, update, and delete persistent database drafts.

---

## 2. Directory Structure

```text
apps/web/modular/drafts/
├── api/drafts.api.ts            # createDraft, getDrafts, getDraftById, updateDraft, deleteDraft
├── doc/drafts-doc.md            # Module technical reference (this file)
├── hooks/use-drafts.ts          # TanStack Query queries & cache-invalidating mutations
├── schemas/draft.schema.ts      # Zod v4 schemas for CreateDraftPayload & UpdateDraftPayload
├── types/index.ts               # Re-exports PostDraftDto & payload contracts
└── index.ts                     # Barrel export (@/modular/drafts)
```

---

## 3. Endpoints & Cache Coordination

- `POST /api/drafts` (`createDraft`): Persists multi-platform `SocialPost` rows (`status: DRAFT`) sharing a `threadGroupId` and `aiStudioContext` snapshot.
- `PATCH /api/drafts/:id` (`updateDraft`): Replaces/updates items inside an existing draft group and invalidates draft + calendar queries.
- `DELETE /api/drafts/:id` (`deleteDraft`): Deletes the draft from PostgreSQL and refreshes AI Studio/Calendar views.
