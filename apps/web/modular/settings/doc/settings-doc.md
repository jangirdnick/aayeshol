# Aayeshol Settings Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/settings/`** domain powers `/dashboard/settings`, providing a unified single-page workspace for profile editing, workspace preferences (default timezone & AI output language), active session management, Terms/Privacy links, and account deletion.

---

## 2. Directory Structure

```text
apps/web/modular/settings/
├── api/settings.api.ts          # PATCH /auth/profile, GET /auth/sessions, DELETE /auth/sessions/:id, DELETE /auth/account
├── components/SettingsView.tsx  # Responsive single-page cards (Profile, Preferences, Security & Sessions, Danger Zone)
├── doc/settings-doc.md          # Module technical reference (this file)
├── hooks/use-settings.ts        # TanStack Query profile/sessions/delete mutations & cache invalidation
├── utils/preferences.util.ts    # Browser timezone & localStorage workspace preferences (defaultTimezone, defaultLanguage)
└── index.ts                     # Barrel export (@/modular/settings)
```

---

## 3. Sections & Features

- **Profile Management**: Updates display name and avatar via `PATCH /api/auth/profile` and updates the cached `['auth', 'me']` user profile.
- **Workspace Preferences (`preferences.util.ts`)**: Persists per-user `defaultTimezone` and `defaultLanguage` (`english` | `hindi` | `hinglish`) under `aayeshol:settings:prefs:{userId}` in `localStorage` for AI Studio and Calendar defaults.
- **Security & Sessions**: Lists active sessions from `GET /api/auth/sessions` with per-session revocation (`DELETE /api/auth/sessions/:id`) and embeds compact single-column links to `/terms` and `/privacy-policy`.
- **Danger Zone (`DELETE /api/auth/account`)**: Permanently deletes the user account after password verification and explicit `DELETE` confirmation text.
