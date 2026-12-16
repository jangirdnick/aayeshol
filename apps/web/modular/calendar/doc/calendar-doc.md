# Aayeshol Content Calendar Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/calendar/`** domain powers `/dashboard/calendar`, providing a timezone-aware monthly calendar grid, all-time / monthly platform status summary cards, and an infinite-scroll day drawer for inspecting, editing, rescheduling, or deleting posts.

---

## 2. Directory Structure

```text
apps/web/modular/calendar/
├── api/calendar.api.ts                    # Axios client for /api/posts/calendar*, /posts/:id, /posts/analytics/sync
├── components/
│   ├── CalendarView.tsx                   # Month navigation, timezone-aware grid, stats toggle & dialog trigger
│   ├── CalendarHeader.tsx                 # Month controls & sync/filter actions
│   ├── CalendarGrid.tsx                   # Month day cells with status bookmark dots & counts
│   ├── CalendarDayDialog.tsx              # Single close control, sort/filter pills & IntersectionObserver infinite scroll
│   └── CalendarPlatformStatsGrid.tsx      # 4-platform status matrix (Draft, Scheduled, Publishing, Published, Failed)
├── constants/calendar.constants.ts        # Status badge styling & filter options
├── doc/calendar-doc.md                    # Module technical reference (this file)
├── hooks/use-calendar.ts                  # useCalendarOverviewQuery, useCalendarDayPostsQuery, update/delete/sync mutations
├── schemas/calendar.schema.ts             # Zod v4 query validation schemas
└── types/index.ts                         # Calendar & PostThreadDetail contracts
```

---

## 3. Key Features

- **Data-Driven Month Markers**: Displays status-colored bookmark dots and counts only for dates containing real posts (`DRAFT`, `SCHEDULED`, `PUBLISHING`, `PUBLISHED`, `FAILED`).
- **4-Platform Summary Grid (`CalendarPlatformStatsGrid`)**: Shows all-time platform status counts by default with a toggle to inspect the active calendar month only.
- **Filterable Infinite-Scroll Day Dialog (`CalendarDayDialog`)**: Supports status filters, chronological/status sorting, `IntersectionObserver` pagination via `GET /api/posts/calendar/day`, direct deletion (`DELETE /api/posts/:id`), and one-click _Open in AI Studio_ (`/dashboard/ai-studio?postId=...`).
