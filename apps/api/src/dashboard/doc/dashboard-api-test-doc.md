# Dashboard Platform Report API Test Reference

## Endpoint

`GET /api/dashboard/platform-report`

Requires JWT authentication (`Authorization: Bearer <accessToken>`).

### Query Parameters

| Param       | Type                                                  | Required                     | Description                            |
| :---------- | :---------------------------------------------------- | :--------------------------- | :------------------------------------- |
| `range`     | `'7d' \| '30d' \| '90d' \| 'custom'`                  | No (default `'30d'`)         | Reporting window                       |
| `startDate` | `YYYY-MM-DD`                                          | Required when `range=custom` | Inclusive start date                   |
| `endDate`   | `YYYY-MM-DD`                                          | Required when `range=custom` | Inclusive end date (max 366-day span)  |
| `platform`  | `'linkedin' \| 'instagram' \| 'youtube' \| 'twitter'` | No                           | Filter Top 10 & KPIs to one platform   |
| `timezone`  | IANA string                                           | No (default `'UTC'`)         | Workspace timezone for date boundaries |

### Sample Request

```bash
curl -X GET "http://localhost:4000/api/dashboard/platform-report?range=30d&timezone=Asia/Kolkata" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

### Related Sync Endpoint

`POST /api/posts/analytics/sync` triggers `AnalyticsSyncService.syncUserAnalytics` to refresh `likesCount`, `commentsCount`, `sharesCount`, and `viewCount` for published posts before reloading the report.
