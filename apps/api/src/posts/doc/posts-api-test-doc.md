# Aayeshol Posts & Calendar API - Testing Guide

## Prerequisites

- Authenticated Bearer JWT from `/api/auth/login` + `/api/auth/verify-otp` (or demo bypass).
- Connected social account(s) via `/api/social/*`.

---

## 1. Publish Now or Schedule (`POST /api/posts/publish`)

```bash
curl -X POST http://localhost:3001/api/posts/publish \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "items": [
      {
        "platform": "linkedin",
        "title": "Queue-Driven Publishing",
        "content": "<p>Moving scheduled publishing to BullMQ gave us idempotent retries.</p>",
        "publishAt": "2026-12-20T09:30:00.000Z"
      }
    ]
  }'
```

---

## 2. Dashboard Summary & Calendar Overview

```bash
# Dashboard summary (charts, 12-month heatmap, hourly stats, token health)
curl "http://localhost:3001/api/posts/dashboard-summary?timezone=Asia/Kolkata" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"

# Calendar month overview
curl "http://localhost:3001/api/posts/calendar?month=2026-12&timezone=Asia/Kolkata" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"

# Calendar day popup (paginated + sortable + filterable)
curl "http://localhost:3001/api/posts/calendar/day?date=2026-12-16&timezone=Asia/Kolkata&limit=10" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

---

## 3. Update, Sync Analytics & Delete

```bash
# Trigger manual engagement metrics sync
curl -X POST http://localhost:3001/api/posts/analytics/sync \
  -H "Authorization: Bearer <ACCESS_TOKEN>"

# Update content or reschedule
curl -X PATCH http://localhost:3001/api/posts/<POST_ID> \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"content": "<p>Updated caption</p>"}'

# Cancel BullMQ job & delete post
curl -X DELETE http://localhost:3001/api/posts/<POST_ID> \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

---

## 4. Unit Tests

```bash
cd apps/api && ./node_modules/.bin/vitest run src/posts/
```
