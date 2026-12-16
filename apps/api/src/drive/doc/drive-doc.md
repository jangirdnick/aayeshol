# Aayeshol Google Drive Module (`src/drive`) - Architecture & Technical Reference

## 1. Overview & Architectural Objective

The **`drive` module** (`apps/api/src/drive/`) provides authenticated Google Drive media browsing, image/thumbnail preview streaming, and ephemeral TTL-backed temporary downloads for both the AI Content ingestion pipeline (`MediaVisionService`) and social publishers (`PostsService`).

### Security & Lifecycle Guarantees

- **Unified OAuth Lookup**: Resolves OAuth credentials strictly by authenticated `userId` via `Platform.YOUTUBE` (which requests the `drive.readonly` scope during YouTube/Google OAuth).
- **Zero Credential Leakage**: Google access tokens and raw authenticated download URLs never reach the browser; previews stream through `/api/drive/files/:fileId/preview`.
- **Transparent Token Refresh**: Automatically refreshes expired Google access tokens against `GOOGLE_OAUTH_TOKEN_URL` and persists re-encrypted tokens via `SocialService`.
- **Strict Validation & Caps (`drive.constants.ts`)**:
  - `DRIVE_FILE_ID_REGEX`: `/^[a-zA-Z0-9_-]{10,128}$/`
  - `DRIVE_MAX_ATTACHMENTS`: `10` per AI generation request
  - `DRIVE_MAX_FILE_SIZE_BYTES`: `25 MB` (`25 * 1024 * 1024`)
  - `DEFAULT_DRIVE_TEMP_TTL_MS`: `300_000` ms (5 minutes, configurable via `DRIVE_TEMP_TTL_MS`)
  - `SUPPORTED_DRIVE_MIME_TYPES`: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/gif`, `video/mp4`, `video/quicktime`, `video/webm`, `application/pdf`

---

## 2. Directory Structure

```text
apps/api/src/drive/
├── doc/
│   ├── drive-doc.md                  # Architecture & technical reference (this file)
│   └── drive-api-test-doc.md         # Endpoint payloads & verification guide
├── dto/
│   └── drive.dto.ts                  # ListDriveFilesQueryDto, DriveFileParamDto
├── drive-temp-storage.service.ts     # Ephemeral disk storage with automatic TTL sweep
├── drive.constants.ts                # File ID regex, size caps, MIME allowlists & Drive v3 URLs
├── drive.controller.ts               # GET /api/drive/files & GET /api/drive/files/:fileId/preview
├── drive.module.ts                   # NestJS module wiring PrismaModule & SocialModule
└── drive.service.ts                  # Drive API v3 client, token refresh & streaming helpers
```

---

## 3. REST Endpoints & Internal Service API

| Method | Route                              | Auth | Purpose                                                                                     |
| ------ | ---------------------------------- | ---- | ------------------------------------------------------------------------------------------- |
| `GET`  | `/api/drive/files`                 | JWT  | List paginated Drive files filtered by `category` (`image`, `video`, `document`) & `search` |
| `GET`  | `/api/drive/files/:fileId/preview` | JWT  | Stream image/thumbnail bytes for authenticated UI previews                                  |

Internal methods consumed by sibling modules:

- `getAuthorizedFileMetadata(userId, fileId)`: Validates ownership & MIME allowlist before attaching Drive IDs.
- `streamFileContent(userId, fileId, res)`: Streams authorized Drive media (used by Instagram's signed media proxy).
- `downloadToTempFile(userId, fileId)`: Materializes a Drive file into `DriveTempStorageService` and returns `RetrievedTempDriveMedia` with a mandatory `cleanup()` callback (callers wrap usage in `try { ... } finally { await asset.cleanup(); }`).
