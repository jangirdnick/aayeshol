# Aayeshol Social Integrations Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/integrations/`** domain powers `/dashboard/integrations`, enabling authenticated users to view, connect, and disconnect third-party publishing channels (**LinkedIn**, **Instagram**, **YouTube & Google Drive**) while displaying **X (Twitter)** as disabled (_Coming Soon_).

---

## 2. Directory Structure

```text
apps/web/modular/integrations/
├── api/social.api.ts                      # GET /api/social/accounts, DELETE /api/social/accounts/:id, OAuth URL builders
├── components/
│   ├── IntegrationsView.tsx               # Account grid, OAuth callback banner handling & empty/loading states
│   ├── IntegrationsHeader.tsx             # Header summary & refresh action
│   ├── PlatformCard.tsx                   # Connected account status, token expiry hint & Coming Soon disabled state
│   ├── PlatformBrandIcon.tsx              # Unified SVG brand icons for LinkedIn, Instagram, YouTube & X
│   └── DisconnectDialog.tsx               # Confirmation dialog before revoking OAuth link
├── constants/index.ts                     # SUPPORTED_SOCIAL_PLATFORMS metadata (X marked comingSoon: true)
├── doc/integrations-doc.md                # Module technical reference (this file)
├── hooks/
│   ├── social.keys.ts                     # TanStack Query keys
│   ├── use-social-accounts-query.ts       # Connected accounts query
│   ├── use-connect-social.ts              # Redirects browser to authenticated backend OAuth initiate endpoint
│   ├── use-disconnect-social-mutation.ts  # Disconnect mutation + cache invalidation
│   └── useIntegrations.ts                 # View orchestration hook
└── schemas/social.schema.ts               # Zod validation for account responses
```

---

## 3. Key Invariants

- **X (Twitter) Disabled Everywhere**: `SUPPORTED_SOCIAL_PLATFORMS` marks `X_TWITTER` with `comingSoon: true`; `PlatformCard` renders a non-interactive _Coming Soon_ state and blocks connection initiation.
- **Unified YouTube + Drive Authorization**: Connecting `YouTube & Google Drive` authorizes both video publishing and `drive.readonly` media access used by `/dashboard/assets` and AI Studio.
