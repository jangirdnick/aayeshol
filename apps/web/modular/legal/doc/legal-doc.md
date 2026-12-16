# Aayeshol Legal Module (Frontend) - Architecture & Reference

## 1. Overview

The **`modular/legal/`** domain provides shared layout and navigation primitives for public legal routes (`/privacy-policy`, `/terms`, plus `/privacy` and `/terms-of-service` aliases), styled to match Aayeshol's OLED dark / light design system.

---

## 2. Directory Structure

```text
apps/web/modular/legal/
├── components/
│   ├── LegalNavbar.tsx          # Minimal top bar linking back to Aayeshol & sibling legal docs
│   ├── TableOfContents.tsx      # Sticky section anchor navigation for desktop & mobile
│   └── LegalFooter.tsx          # Unified footer with cross-links between Privacy Policy & Terms of Service
├── doc/legal-doc.md             # Module technical reference (this file)
└── index.ts                     # Barrel export (@/modular/legal)
```
