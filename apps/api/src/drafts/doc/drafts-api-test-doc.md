# Aayeshol Drafts API - Testing Guide

## 1. Create Draft (`POST /api/drafts`)

```bash
curl -X POST http://localhost:3001/api/drafts \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "platforms": ["linkedin"],
    "posts": {
      "linkedin": [
        {
          "id": "linkedin-1",
          "title": "Engineering Retrospective",
          "content": "<p>Key takeaways from shipping Prisma 7.</p>"
        }
      ]
    }
  }'
```

## 2. List, Get, Update & Delete Drafts

```bash
# List all drafts
curl http://localhost:3001/api/drafts \
  -H "Authorization: Bearer <ACCESS_TOKEN>"

# Get single draft group
curl http://localhost:3001/api/drafts/<DRAFT_ID> \
  -H "Authorization: Bearer <ACCESS_TOKEN>"

# Update draft
curl -X PATCH http://localhost:3001/api/drafts/<DRAFT_ID> \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"platforms": ["linkedin"], "posts": {"linkedin": [{"id": "linkedin-1", "content": "<p>Updated draft</p>"}]}}'

# Delete draft
curl -X DELETE http://localhost:3001/api/drafts/<DRAFT_ID> \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

## 3. Unit Tests

```bash
cd apps/api && ./node_modules/.bin/vitest run src/drafts/drafts.service.spec.ts
```
