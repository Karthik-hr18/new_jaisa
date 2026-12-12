# Proctored Coding Assessment App

A take-home proctored coding assessment web application built with Next.js (App Router), TypeScript, and MongoDB.

---

## Setup Steps

> See [WALKTHROUGH.md](./WALKTHROUGH.md) for a visual end-to-end guide covering the candidate flow and reviewer dashboard.

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.local.example` to `.env.local` and set your MongoDB connection string:
   ```env
   MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net
   ```
   - Development/production uses database `assessment_app`.
   - Vitest integration tests use `assessment_app_test`.
3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) for the candidate flow, or [http://localhost:3000/reviewer/sessions](http://localhost:3000/reviewer/sessions) for the reviewer dashboard.

---

## Test Commands

- **Unit & API Integration Tests (Vitest):**
  ```bash
  npx vitest run
  ```
- **End-to-End Test (Playwright):**
  ```bash
  npx playwright install chromium
  npx playwright test
  ```

---

## Framework Rationale & Design Choices

- **Next.js (App Router) + TypeScript**: Co-locates the candidate/reviewer UI with thin API route adapters (`src/app/api/**/route.ts`) that parse requests and delegate to framework-agnostic controllers (`src/controllers/`) returning `{ status, body }`.
- **Official `mongodb` Driver**: Lightweight, schema-flexible access for telemetry event payloads, with explicit index creation (`sessions.token` unique, `events.{ sessionId: 1, serverTime: 1 }`) and atomic `findOneAndUpdate` for final submission.
- **Pure Domain Logic (`src/domain/`)**: `constants.ts`, `timer.ts`, `telemetry.ts`, and `flags.ts` have zero React, Next.js, or DB imports, making them fast and deterministic to unit test.
- **Server-Only Guard (`src/server/`)**: `db.ts`, `request.ts`, and `reviewer.ts` start with `import "server-only";` to prevent accidental client-bundle imports.
- **Plain `<textarea>` + `highlight.js` + Night/Day Mode**: Keeps the candidate editor dependency-free with a **Day Mode / Night Mode** toggle on `/assessment` (persisted in `localStorage` under `assessment_editor_theme`), while using `highlight.js` on `/reviewer/sessions/[id]`.
- **Webcam & Face Verification (`@vladmandic/face-api` — `ssdMobilenetv1` + `faceLandmark68Net`)**: Mandatory live webcam check on `/consent` with lightweight browser-side models stored in `public/models/`. Extracts a 128-number face descriptor vector and captures a baseline JPEG (**Candidate Photo** slot on `/reviewer/sessions/[id]`). Compares every snapshot against the baseline (`distance <= 0.6`, displayed as similarity %). Revoking camera access mid-test locks the editor behind a blocking modal and immediately logs `camera_revoked`. Playwright E2E uses Chromium's fake camera flags (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`).
- **Prohibited Object Detection (`@tensorflow/tfjs` + `@tensorflow-models/coco-ssd`)**: Preloaded when the camera goes live and run on the live `<video>` frame to detect `cell phone`, `laptop`, `book`, and `remote` (`score >= 0.30`). Falls back cleanly to `[]` if unavailable offline or headless.
- **Enhanced Security & IDE Controls**:
  - **4-step onboarding check (`/consent`):** Camera access, microphone access, screen sharing (`getDisplayMedia` handed off cleanly via `src/lib/screenShare.ts`), and fullscreen mode.
  - **Low-overhead 30s screen snapshots:** Shared screen stream captures `320×180` JPEG frames (`quality 0.45`, `source: "screen"`).
  - **Event-triggered suspicious snapshots:** Tab switches / window blurs capture an extra cooldown-gated (10s) snapshot stamped with `trigger: "tab_switch"`, `suspicious: true`, and `suspiciousReasons`, with a red `SUSPICIOUS` frame footer and highlighted reviewer row.
  - **Mandatory fullscreen lock & `fullscreen_exit` tracking:** Exiting fullscreen locks the editor behind a blocking modal while keeping the server timer running and logs `fullscreen_exit` (`> 3` adds a flag). Automatically exits fullscreen after submission.
  - **Split-pane coding IDE (`/assessment`):** Language selector (`JavaScript`, `TypeScript`, `Python 3`, `Java`, `C++`), line-number gutter, `Test Results` / `Custom Input` tabs, live JS **Run Code**, Day/Night mode toggle, and non-blocking live **Proctoring Status** toasts on tab switches, fullscreen exits, and large pastes.
  - **Human-in-the-loop tab-switch policy:** Tab switches (`integrity_blur`) are logged and flagged at `> 3` rather than auto-terminating on the first switch.
  - **Reviewer dashboard polish:** Light frosted headers, KPI summary strip, search by name/email, status/flagged filter pills, `Flagged for:` reason breakdown & hover tooltips, dedicated **Candidate Photo** slot, and dark syntax-highlighted code viewer.
- **Ambiguity Resolutions**:
  - **`flagCount` definition**: Computed as `(blurCount > 3 ? 1 : 0) + largePasteCount + (fullscreenExitCount > 3 ? 1 : 0) + multipleFaceCount + (noFaceCount > 3 ? 1 : 0)`, with human-readable reasons returned via `getFlagReasons()`.
  - **Snapshot payload format**: Expects `data.dataUrl` starting with `data:image/jpeg` and enforces the 100KB limit via UTF-8 byte length.
  - **Auth-bearing `pagehide` flush**: Uses `fetch(..., { keepalive: true })` instead of `navigator.sendBeacon` because `sendBeacon` does not support custom `Authorization: Bearer <token>` headers.

---

## Test Matrix

| Scenario | Expected Behavior | How Covered |
|---|---|---|
| **Refresh mid-test** | Token & `expiresAt` persist in `sessionStorage`; queued telemetry persists in `localStorage` so `/assessment` resumes without creating a new session or losing unsent events. | `integrity.ts` (`localStorage` queue) + `/assessment` (`sessionStorage` check) |
| **Offline recovery** | Failed `/api/sessions/events` flushes (network error or 5xx) re-prepend the batch to the front of the queue and retry on the next 5s tick. | `integrity.ts` `flush()` retry path |
| **Payload tampering** | Unknown event types, invalid `clientTime`, negative paste `charCount`, or snapshots > 100KB are dropped by `validateEvent`; API reports `dropped` count. | `telemetry.test.ts` & `api.integration.test.ts` |
| **Double submit** | Submit button disables on first click; backend uses atomic `findOneAndUpdate({ token, status: "in_progress" })` so concurrent requests return `200` + `409`. | `/assessment` UI guard & `api.integration.test.ts` |
| **Paste edge cases** | Zero-length pastes are ignored; pastes <= 100 chars are recorded without flagging; pastes > 100 chars increment `largePasteCount` & `flagCount`. Paste is never blocked. | `integrity.ts`, `flags.test.ts`, `telemetry.test.ts` |

---

## Bug Log

1. **Node-only `Buffer.byteLength` in shared `telemetry.ts`**:
   - *Issue*: `validateEvent` initially used `Buffer.byteLength`, which is Node-specific if imported in browser bundles.
   - *Fix*: Replaced with `new TextEncoder().encode(dataUrl).length` so `src/lib/telemetry.ts` remains runtime-agnostic.
2. **Double blur firing on tab switch (`visibilitychange` + `window.blur`)**:
   - *Issue*: Switching tabs fires both `visibilitychange` (hidden) and `window.blur` nearly simultaneously, inflating blur counts.
   - *Fix*: Added consecutive state deduplication in both `createIntegrityClient` (client-side) and `dedupeBlurFocus` (pure logic).
3. **Concurrent submit race with grace-period `late` calculation**:
   - *Issue*: Determining `late` requires reading `expiresAt` before writing `status`, which could race under double-submit.
   - *Fix*: Read `expiresAt` first, then execute `findOneAndUpdate` filtered by `{ token, status: "in_progress" }` and return `409` if no document matched.

---

## Known Gaps

- **MongoDB calls in controllers:** `src/controllers/sessionsController.ts` and `src/controllers/reviewerController.ts` still invoke `getCollections()` and MongoDB queries directly rather than delegating to a separate `src/models/` data-access layer.
- **Client helpers location:** `src/lib/integrity.ts` and `src/lib/faceVerify.ts` remain under `src/lib/` rather than being moved into a dedicated `src/client/` directory.
- **Hard-expiration UI test:** While auto-submit at `00:00` and offline queue retries are implemented, there is no automated test that drives the browser clock to `00:00` while offline.
- **Score column:** No automated code grader is included; reviewer sessions are evaluated manually.

---

## AI Usage Disclosure

AI assistance (Gemini via Antigravity) was used to scaffold the Next.js project, author the initial implementation of the pure logic modules, controllers, UI pages, and test suites, and draft this README. All requirements, architectural boundaries, and test cases were reviewed and directed step-by-step across phases.
