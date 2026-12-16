# Aayeshol Drafts Module (`src/drafts`) - Architecture & Technical Reference

## 1. Overview & Architectural Objective

The **`drafts` module** (`apps/api/src/drafts/`) manages persistent multi-platform post drafts in PostgreSQL (`SocialPost` rows with `status: PostStatus.DRAFT`). Multiple platform posts generated or edited together share a `threadGroupId` (`threadOrder` indexes items within threads), while optional `aiStudioContext` JSON stores the AI Studio snapshot so drafts reopen cleanly in `/dashboard/ai-studio`.

---

## 2. Directory Structure

```text
apps/api/src/drafts/
├── doc/
│   ├── drafts-doc.md          # Architecture & technical reference (this file)
│   └── drafts-api-test-doc.md # Endpoint payloads & verification guide
├── dto/
│   └── draft.dto.ts           # CreateDraftDto, UpdateDraftDto, DraftIdParamDto
├── drafts.constants.ts        # AI_PLATFORM_TO_PRISMA, PRISMA_TO_AI_PLATFORM, VALID_AI_PLATFORMS
├── drafts.controller.ts       # REST endpoints under /api/drafts/*
├── drafts.module.ts           # PrismaModule import & DraftsService export
└── drafts.service.ts          # Transactional draft CRUD & account verification
```

---

## 3. REST Endpoints (`/api/drafts`)

All routes are protected globally by `JwtAuthGuard` and scoped strictly by `user.userId`.

| Method   | Route             | Purpose                                                                                      |
| -------- | ----------------- | -------------------------------------------------------------------------------------------- |
| `POST`   | `/api/drafts`     | Create a draft group (`CreateDraftDto`) after validating connected accounts (`201 Created`)  |
| `GET`    | `/api/drafts`     | List all drafts owned by the authenticated user                                              |
| `GET`    | `/api/drafts/:id` | Retrieve a single draft / thread group (`DraftIdParamDto`)                                   |
| `PATCH`  | `/api/drafts/:id` | Replace/update platform draft items and `aiStudioContext` transactionally (`UpdateDraftDto`) |
| `DELETE` | `/api/drafts/:id` | Delete a draft (or its `threadGroupId` draft rows) scoped to `userId`                        |

---

## 4. Behavioral Invariants

- **Connected Account Verification (`resolveConnectedAccounts`)**: Every target platform in a draft must have a linked `SocialAccount` owned by `userId`, or the service throws `BadRequestException` directing the user to Integrations.
- **Payload Sanitization (`sanitizePostsPayload`)**: Normalizes thread items (`id`, `content`, optional `mediaUrl`, `mediaUrls`, `driveFileIds`, `title`) and ensures empty malformed objects are stripped.
- **Atomic Group Persistence**: `createDraft()` and `updateDraft()` execute inside `prisma.$transaction()` so multi-platform / multi-tweet groups remain consistent.
