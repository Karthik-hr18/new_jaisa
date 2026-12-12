# Proctored Coding Assessment App

A take-home proctored coding assessment web application built with Next.js (App Router), TypeScript, and MongoDB.

---

## Setup Steps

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

- **Next.js (App Router) + TypeScript**: Co-locates the candidate/reviewer UI with thin REST API route handlers (`src/app/api/**/route.ts`) that delegate to modular controllers (`src/controllers/`).
- **Official `mongodb` Driver**: Lightweight, schema-flexible access for telemetry event payloads, with explicit index creation (`sessions.token` unique, `events.{ sessionId: 1, serverTime: 1 }`) and atomic `findOneAndUpdate` for final submission.
- **Pure Domain Logic (`src/lib/`)**: `timer.ts`, `telemetry.ts`, and `flags.ts` have zero React or DB imports, making them fast and deterministic to unit test.
- **Plain `<textarea>` + `highlight.js`**: Keeps the candidate editor dependency-free while providing syntax highlighting on `/reviewer/sessions/[id]`.
- **Ambiguity Resolutions**:
  - **`flagCount` definition**: Computed as `(blurCount > 3 ? 1 : 0) + largePasteCount` so exceeding the blur threshold counts as one flag and each paste over 100 characters counts as one flag.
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

## AI Usage Disclosure

AI assistance (Gemini via Antigravity) was used to scaffold the Next.js project, author the initial implementation of the pure logic modules, controllers, UI pages, and test suites, and draft this README. All requirements, architectural boundaries, and test cases were reviewed and directed step-by-step across phases.
