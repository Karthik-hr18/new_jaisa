# Visual Walkthrough — Proctored Coding Assessment

A step-by-step guide walking through the **candidate assessment flow**, **proctoring telemetry pipeline**, and **reviewer audit dashboard**.

---

## End-to-End Flow

```mermaid
flowchart LR
  A["/ (Onboarding)"] --> B["/consent (Camera + Terms)"]
  B --> C["/assessment (15:00 Timer + Editor)"]
  C --> D["/submitted (Status + Late Flag)"]
  C -- "Batched every 5s / pagehide" --> E["POST /api/sessions/events"]
  E --> F[("MongoDB")]
  C -- "Manual or 00:00 Auto-Submit" --> G["POST /api/sessions/submit"]
  G --> F
  F --> H["/reviewer/sessions (Roster)"]
  H --> I["/reviewer/sessions/[id] (Audit Detail)"]
```

---

## 1. Candidate Onboarding (`/`)

- Candidate enters **Full Name** and **Email**.
- Inline validation fires on blur/submit (`noValidate`):
  - Empty fields display `"Full name is required."` / `"Email address is required."`
  - Malformed email displays `"Please enter a valid email address (e.g. jane@example.com)."`
- On valid submission, `{ name, email }` is saved to `sessionStorage` and the user moves to `/consent`.
- **No API call or timer starts yet** (prevents premature clock initialization — `UC-01`).

---

## 2. Consent & Camera Baseline (`/consent`)

- Candidate reads the monitoring terms (30s snapshots, focus/blur tracking, paste lengths, auto-submit at `00:00`).
- Candidate clicks **Enable Camera**:
  - Browser prompts for webcam permission via `getUserMedia`.
  - Live preview thumbnail appears.
  - `@vladmandic/face-api` loads lightweight models from `public/models/` and extracts a **128-number face descriptor vector** (saved in `sessionStorage` as `assessment_face_ref` — no raw baseline photo uploaded).
  - Warns if `0` or `>1` faces are visible, with a **Re-capture Face** button.
- **Start Assessment** remains disabled until **both** the consent checkbox is checked **and** `cameraState === "ready"`.

---

## 3. Coding Workspace & Live Proctoring (`/assessment`)

- **Consent Gate:** Navigating directly to `/assessment` without `assessment_candidate` redirects to `/`; without `assessment_consent === "true"`, redirects to `/consent`.
- **Session Initialization:** Calls `POST /api/sessions/start` once (deduped against React Strict Mode double-mount). Server generates an opaque UUID token and authoritative `expiresAt = now + 15 min`.
- **Editor & Controls:**
  - Plain `<textarea>` disabled until `sessionReady` is true.
  - **Fullscreen** toggle and **Day / Night Mode** toggle (persisted in `localStorage`).
  - Countdown displays `remainingMs(expiresAt)` every `500ms` (never drifts when tabs are throttled).
- **Live Telemetry (`src/lib/integrity.ts`):**
  - `visibilitychange`, `window.blur`, `window.focus` → deduped `integrity_blur` / `integrity_focus`.
  - `textarea` `onPaste` → non-blocking `clipboard_paste` with `charCount` (zero-length ignored).
  - **Every 30s:** captures `320×180` JPEG snapshot (`<100KB`) with `isDarkFrame`, `motionScore`, `faceCount`, `faceMatch`, and `faceDistance`.
  - **Camera Revocation Lock:** listens on track `onended`/`onmute` and `navigator.permissions.query({ name: "camera" })`. If revoked mid-test, the editor locks behind a blocking **"Camera Access Lost"** modal with a **Re-enable Camera** button (while the server timer keeps running) and immediately logs & flushes `camera_revoked`.
  - **Queue & Reliability:** events persist in `localStorage` and flush every **5s**, on `pagehide` (`keepalive: true`), and before submit. Network/5xx errors re-prepend the batch and retry.
- **Auto-Submit at `00:00`:** disables editor, flushes remaining events, stops camera/listeners, and calls `POST /api/sessions/submit` with the latest code (`codeRef.current`).

---

## 4. Submission Confirmation (`/submitted`)

Displays final status (`submitted` or `expired`) and whether the submission was late (`> expiresAt + 30s grace window`).

Sample API response:
```json
{
  "status": "submitted",
  "late": false
}
```

---

## 5. Reviewer Roster (`/reviewer/sessions`)

Includes a 4-card KPI summary strip (`Total Attempts`, `Submitted`, `In-Progress`, `Flagged Sessions`), **search by candidate name/email**, and **status filter pills** (`All`, `In-Progress`, `Submitted`, `Expired`, `Flagged`).

| Column | Purpose |
|---|---|
| **Candidate** | Full name |
| **Email** | Candidate email |
| **Status** | Pill badge: `In-Progress`, `Submitted`, or `Expired` (overdue `in_progress` auto-shows as `Expired`) |
| **Flags** | Pill badge with hover tooltip listing exact reasons (`blur > 3`, `large paste`, `fullscreen > 3`, `multiple faces`, `no face > 3`) |
| **Started** | Localized start timestamp |
| **Report** | **View** link to `/reviewer/sessions/[id]` |

---

## 6. Reviewer Audit Detail (`/reviewer/sessions/[id]`)

- **Header & Candidate Photo Slot:** Candidate identity, status badge, `Late submission` label if applicable, and dedicated **Candidate Photo** card showing the baseline onboarding photo.
- **Telemetry Warning Banner:** Shown whenever corrupt DB event documents were skipped (`telemetryWarnings > 0`).
- **Flag Breakdown & Summary Cards:**
  - Inline **`Flagged for:`** banner listing exact trigger reasons when `flagCount > 0`.
  - Row 1: `Total Flags`, `Blur Events`, `Fullscreen Exits`, `Large Pastes (>100)`, `Snapshots`.
  - Row 2 (shown when any anomaly exists): `Camera Lost`, `No Face Frames`, `Multiple Faces`, `Face Mismatches`, `Prohibited Objects`.
- **Submitted Code:** Dark-theme `<pre><code>` formatted with `highlight.js` (`github-dark.css`).
- **Chronological Telemetry Timeline:**
  - Color-coded badges for `integrity_blur`, `integrity_focus`, `fullscreen_exit`, `clipboard_paste` (`X chars`), `snapshot` (`next/image` preview + `source · trigger` + `Suspicious activity` / `Dark frame` / `Motion: X%` / `No face` / `Multiple faces` / `Face match/mismatch (% similarity)` / `Detected: cell phone, ...`), and `camera_revoked`.
  - Suspicious snapshots highlight with a red border and tinted row background.
  - Empty state displays `"No telemetry data"`.

---

## Verification Summary

```powershell
npx vitest run       # 4/4 test files, 19/19 tests passed
npx tsc --noEmit     # 0 errors
npm run lint         # No ESLint warnings or errors
npx playwright test  # 2/2 E2E tests passed (with Chromium fake camera flags)
```
