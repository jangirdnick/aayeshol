# Aayeshol Google Drive Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/drive/`** domain powers both the standalone **Assets Library** (`/dashboard/assets`) and the **Drive Media Picker** embedded inside AI Studio (`modular/ai-studio`), streaming thumbnails and media securely via `/api/drive/*` without exposing Google OAuth tokens to the browser.

---

## 2. Directory Structure

```text
apps/web/modular/drive/
├── api/drive.api.ts                       # listFiles (/api/drive/files) & fetchPreviewBlob (/api/drive/files/:id/preview)
├── components/
│   ├── AssetsLibraryView.tsx              # Full /dashboard/assets browser: search, category tabs, preview modal, AI Studio CTA
│   ├── DriveMediaPickerDialog.tsx         # Modal media picker for AI Studio post & Tone DNA attachments
│   ├── DriveAttachmentStrip.tsx           # Attached Drive asset chips with preview & remove actions
│   └── DriveThumbnail.tsx                 # Authenticated Blob object-URL thumbnail renderer with fallback icons
├── doc/drive-doc.md                       # Module technical reference (this file)
├── hooks/
│   ├── drive.keys.ts                      # Structured TanStack Query keys
│   └── use-drive-files-query.ts           # useDriveFilesQuery, useDriveFilePreview & blob URL lifecycle cleanup
├── schemas/drive.schema.ts                # Zod v4 validation for file IDs, search & categories
├── types/index.ts                         # DriveMediaItem & list query contracts
└── utils/ai-studio-link.util.ts           # buildAiStudioDriveLink / parseAiStudioDriveParams URL helpers
```

---

## 3. Key Invariants

- **Authenticated Blob Previews**: `DriveThumbnail` fetches binary previews via `driveApi.fetchPreviewBlob()` with `Authorization: Bearer` headers and revokes `URL.createObjectURL()` handles cleanly on unmount.
- **Assets -> AI Studio Handoff (`ai-studio-link.util.ts`)**: Clicking _Use in AI Studio_ serializes `driveFileId`, `driveFileName`, `driveFileMime`, `driveFileCategory`, and optional target `driveFilePlatform` into `/dashboard/ai-studio?...`.
- **X Disabled in Picker**: Asset platform selection aligns with AI Studio, leaving X (Twitter) unavailable as _Coming Soon_.
