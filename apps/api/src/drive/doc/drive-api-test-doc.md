# Aayeshol Google Drive API - Testing Guide

## Prerequisites

- Authenticated Bearer JWT.
- Google account linked via `GET /api/social/youtube` (grants `drive.readonly` alongside YouTube scopes).

## 1. List Media Files (`GET /api/drive/files`)

```bash
curl "http://localhost:3001/api/drive/files?category=image&pageSize=20" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

Supported `category` values: `image`, `video`, `document`. Optional `search` and `pageToken` query parameters.

## 2. Stream Authenticated Preview (`GET /api/drive/files/:fileId/preview`)

```bash
curl -o preview.bin \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  "http://localhost:3001/api/drive/files/<DRIVE_FILE_ID>/preview"
```

## 3. Unit Tests

```bash
cd apps/api && ./node_modules/.bin/vitest run src/drive/drive.service.spec.ts
```
