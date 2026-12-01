# PixelForge AI

**PixelForge AI** is a full-stack AI SaaS application that converts UI design screenshots into working, multi-file websites with live sandboxed preview, Monaco code editing, targeted AI editing with element selection, visual design accuracy scoring, Firebase Authentication/Firestore/Storage integration, server-side credit enforcement, an admin console, and standalone JSZip project export.

---

## Key Features

- **Multimodal Design Analysis (`POST /api/analyze`)**: Server-side Gemini vision call returning a strict, Zod-validated `DesignSpec` (sections, design tokens, typography, spacing, components, visible text, and extractable asset bounding boxes).
- **Multi-File Code Generation (`POST /api/projects/:id/generate`)**: Generates real, semantic multi-file codebases for HTML+Tailwind, React+Tailwind (TypeScript), React+CSS, Next.js App Router, Vue.js, and Bootstrap—with automatic build validation and bounded auto-repair.
- **Live Sandboxed Preview & Code Workspace**: Isolated `<iframe sandbox="allow-scripts">` preview with responsive viewport switching, overlay comparison slider, Monaco Code Editor with file search & live save, AI Website Editor chat, Select Element to Edit inspector, Version History (Undo/Redo/Restore), Multi-Page screenshot support, and Design Accuracy Analyzer.
- **Firebase Auth, Firestore & Storage**:
  - Google Sign-In, Email/Password sign-in & signup, Forgot Password, Logout, and protected routes (`/app/*`, `/admin`).
  - Firestore collections (`users`, `projects`, `project_files`, `design_assets`, `generation_history`, `subscriptions`, `usage_records`, `plans`, `admins`) protected by strict ownership & anti-escalation `firestore.rules`.
  - Reference images upload to Firebase Storage (`storage.rules`) so only URLs/Storage paths are stored in Firestore—never large base64 blobs.
- **Authoritative Server-Side Credits & Plan Enforcement**:
  - Server-side ID token verification (`firebase-admin/auth` `verifyIdToken`) and ownership checks on every protected API route.
  - Configurable tiers (`FREE`: 10 credits / 2 projects, `STARTER`: 100 / 20, `PRO`: 500 / unlimited fair-use, `BUSINESS`: 2000 / team workspace).
  - Credits deduct **only after successful completions** with per-job idempotency keys and per-user serialization locks; failed requests never deduct credits.
- **Admin Console (`/admin`)**:
  - Enforced server-side via Firebase custom claims (`admin: true` / `role: "admin"`) or verified email allowlist (`ADMIN_EMAILS`).
  - Global KPIs (users, active subscriptions, generated sites, AI API calls, credits consumed, estimated USD costs, failed jobs), user management (suspend/unsuspend, adjust credits, change plan), live plan editor, live API usage rate-limit controls, and server Gemini pipeline settings.
- **Standalone ZIP Export (JSZip)**:
  - Exports a complete, independently runnable archive (`package.json`, `tsconfig.json`, `vite.config.ts`/`next.config.mjs`, source files, styles, decoded binary assets, entry scaffolding, and a tailored `README.md`) plus individual file downloads.

---

## Prerequisites & Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and set your secrets:
   - `GEMINI_API_KEY`: Your Gemini API key (read strictly on the Express server; never exposed to browser code).
   - `ADMIN_EMAILS`: Comma-separated verified email addresses granted `/admin` access (in addition to Firebase custom claims).
   - `GEMINI_MODEL` (optional): Defaults to `gemini-4-hydrogen`.
   - `ANALYZE_MAX_FILE_MB` / `RATE_LIMIT_MAX_REQUESTS` / `RATE_LIMIT_WINDOW_MS` (optional): Upload cap and per-user/IP API rate limits (also tunable live in `/admin`).
   - `ALLOWED_ORIGINS` (optional): Comma-separated CORS allowlist (defaults to same-origin + localhost dev).

3. **Firebase Configuration**:
   - The web client configuration is loaded from `firebase-applet-config.json` (provisioned for this project).
   - **Enable Auth Providers in Firebase Console**:
     1. Open **Firebase Console → Authentication → Sign-in method**.
     2. Confirm **Google** is enabled (enabled by default on provisioning).
     3. Enable **Email/Password** if you want users to register/sign in with email and password.
   - **Enable Firebase Storage in Firebase Console**:
     1. Open **Firebase Console → Storage** and initialize the default bucket.
     2. Deploy `storage.rules` via Firebase CLI (`firebase deploy --only storage`) or paste them into **Storage → Rules**.
   - **Firestore Security Rules**:
     - `firestore.rules` is linted with `@firebase/eslint-plugin-security-rules` and deployed to the provisioned database. Always review and tailor rules before sharing widely.

4. **Run locally**:
   ```bash
   npm run dev
   ```
   The Express + Vite server listens on `http://localhost:3000`.

5. **Type-check & production build**:
   ```bash
   npm run lint
   npm run build
   npm start
   ```

---

## Security Architecture

- **No secrets in client bundle**: `@google/genai`, `GEMINI_API_KEY`, and `firebase-admin` are strictly server-side (`server.ts` / `server/*`).
- **Verified Auth on every user/admin API route**: Express verifies Firebase ID tokens via `firebase-admin/auth` and checks project ownership (`project.ownerId === authUser.uid || authUser.isAdmin`) on every project, job, file, edit, version, page, and accuracy route.
- **Admin enforcement**: Every `/api/admin/*` route and `PATCH /api/config/analysis` requires `requireAdmin` on the server, paired with `isAdmin()` in `firestore.rules`.
- **Upload & request hardening**: MIME + magic-byte validation on image uploads, configurable MB upload caps, path traversal protection on virtual project files, image data-URL format/size validation on accuracy endpoints, per-user/IP sliding-window rate limiting across all AI routes, CORS origin controls, and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`).
- **Sandboxed preview & output sanitization**: Generated HTML/CSS/Vue output is sanitized server-side (stripping `<base>`, `<meta http-equiv="refresh|set-cookie">`, `<object>`, `<embed>`, `<applet>`, nested `<iframe>`, `</style>` breakouts, and `javascript:`/`vbscript:`/`data:text/html` URIs) and wrapped with a strict sandbox CSP meta tag. Both inline previews, offscreen accuracy captures, and "Open in New Tab" previews execute inside `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` without `allow-same-origin`.

---

## Current Limitations & Honest Status

- **Payment Billing Not Yet Connected**: Plan tiers, credit balances, and feature gates are actively enforced on the server, but self-serve Stripe/payment checkout is not yet integrated. Clicking upgrade buttons displays an honest notice rather than simulating a payment. Admins can assign plans and adjust credits in `/admin`.
- **GitHub Export & Hosting Deploy ("Coming soon")**: Direct GitHub repository pushes and one-click hosting deployments are not yet wired and display honest "Coming soon" states. Use **Download Project ZIP** to export a standalone runnable codebase today.
- **Server-Side Persistence Scope**:
  - The authoritative credit ledger, subscriptions, and configurable plans persist atomically to `.pixelforge-data/credit-ledger.json` on the server filesystem, while user profiles, projects, text files, and Storage-backed asset references mirror to Firestore via the authenticated client SDK under `firestore.rules`.
  - Transient in-flight generation jobs and raw uploaded image buffers are held in server memory during the server process lifetime (restarting the server clears in-memory job history).
  - On Firebase Starter Tier projects without custom GCP IAM service account credentials, `firebase-admin` is used exclusively for ID token verification (`verifyIdToken`) rather than server-side Firestore Admin SDK writes.
- **Firebase Console Manual Steps**: Enabling the Email/Password sign-in provider and deploying `storage.rules` to Firebase Storage require one-time activation in the Firebase Console if not already enabled.
