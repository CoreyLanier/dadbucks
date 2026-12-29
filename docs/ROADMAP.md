# Dadbucks Roadmap

> Living summary of our CEO-approved phased roadmap. See `docs/DECISIONS.md` for locked strategic choices.

## Operating Loop
We use a **2-tier Guided Loop**:
1. **Tight automated inner loop (per wave):** `npm run typecheck` → `npm run test:run` → `npm run build` (plus Playwright smoke & Rules Emulator once added in Phases 1–2), capped at 3 fix retries before escalating.
2. **Short real-family outer loop (per milestone):** Ship one usable wave → test on real phones/tablets → feed friction into the next wave.

---

## Phase 0 — Foundation Repair & Auth Completion *(Firebase Spark — $0)* ✅ Complete
- [x] `BUG-01` Remove legacy PBKDF2 password code and restore green `typecheck` (commit `27d8716`).
- [x] `AUTH-01` Co-Parent request & owner approval/revoke UI (`AuthGate`, `RoomSettingsModal`, `database.rules.json`).
- [x] `BUG-02` Chronological streak calculation (`computeKidStreakWithClaims` using `claim.submittedAt`).
- [x] `BUG-03` `autoApprove` streak & badge updates + scoped RTDB security rules for paired kid devices.
- [x] `BUG-04` Unlock `0 DB` graduated baseline family habits (`normalize.ts`, `chores.ts`, `balances.ts`, adapters, UI pills).
- [x] `BUG-05` Cap `alerts/` to 50 items (parent-only pruning) and re-verify sender `availableDb` on sibling transfer approval.
- [x] `QA-01` Wave 1 regression unit tests across engines and both adapters.
- [x] `ARCH-03` Update `README.md`, create `docs/ROADMAP.md` & `docs/DECISIONS.md`.

## Phase 1 — Daily Driver, Kiosk Mode, Junior UX & PWA Polish *(Firebase Spark — $0)* ✅ Complete
- **Wave 1A (Complete):**
  - [x] `ARCH-01` Extracted shared pure domain engine (`src/engine/mutations.ts`) used by both `FirebaseRoomAdapter` and `LocalDemoAdapter` (~1,290 lines of duplicate logic eliminated).
  - [x] `KID-03` Interactive Sub-Task Checklists on chores (with local progress persistence, starter checklists, and parent queue summary).
  - [x] `GAME-01` Streak Shields (1 earned per 7-day streak, max 2 held, auto-deploys on saveable gaps) + 1-Tap Family Vacation / Sick Pause (with live family banner & RTDB rule scoping).
- **Wave 1B (Complete):**
  - [x] `CI` Automated Firebase RTDB rules deployment in `.github/workflows/deploy.yml` via `FIREBASE_SERVICE_ACCOUNT` secret + rules JSON syntax check.
  - [x] `AUTH-02` Shared-Tablet / Family Kiosk Mode with hashed 4-digit Parent PIN, rate-limited keypad, and 2-minute idle auto-return.
  - [x] `AUTH-03` Scannable QR codes & deep-link auto-tab routing (`?room=<ID>&tab=kid|coparent`).
  - [x] `KID-01` Age-Adaptive Kid Mode (`Junior` vs. `Standard` per child) + Web Speech "Read to Me" audio.
  - [x] `KID-02` 1-Tap Morning / After-School / Bedtime Routine Runner focus modal (`RoutineRunnerModal`).
  - [x] `KID-04` Tactile "My Active Tickets" golden pass wallet for approved redemptions.
  - [x] `KID-05` Kid Undo pending chore & Cancel pending redemption/request (with matching RTDB rules).
  - [x] `PAR-01` 5-Second Parent Triage: Batch Approve All Chores + 1-tap Redo coaching chips.
  - [x] `PAR-02` Co-Parent actor attribution on claims/redemptions/ledger + private Co-Parent Handoff Note.
- **Wave 1C (Complete):**
  - [x] `BLAZE-01` Actionable deep-linked Alert Center (Today/Earlier groups, filter chips, Sound/Haptics toggles).
  - [x] `PWA-01` Crisp raster PNG PWA icons (`180`, `192`, `512`, maskable), Workbox offline font cache, Firebase chunk splitting, and iOS Add-to-Home-Screen guide.
  - [x] `PWA-02` Visible Offline Sync Queue drawer with human-readable summaries, Sync Now retry, and conflict discard.
  - [x] `UI-01` & `UI-02` Modular `phase1-features.css`, mobile bottom-sheet modals, iOS safe-area nav padding, and global `Escape`-to-close hook.
  - [x] `ARCH-02` 4-tab `RoomSettingsModal` (`General`, `Family & Kiosk`, `Devices`, `Backups`).
  - [x] `QA-02` & `QA-03` React Testing Library component tests + Playwright mobile E2E smoke suite wired into GitHub Actions CI.

## Phase 2A — Smart Economy & Balanced Gamification *(Firebase Spark — $0)* ✅ Complete
- [x] `ECON-01` Named Big-Goal Tracker & Guided `12 DB/$1` / `10 DB/$1` Central Bank Pricer (`src/engine/economy.ts`, `KidHomeView`, `ParentDashboard`).
- [x] `ECON-02` Live Economy Velocity & Inflation Health Monitor (`EconomyHealthPanel`, KPI tile on `ParentDashboard`).
- [x] `ECON-03` Guided Habit Graduation Assistant (`Auto-Approve` & `2 → 1 → 0 DB` step-down suggestions).
- [x] `ECON-04` IOU Debt Cap Guardrails (`maxIouDebtDb` setting, engine enforcement, kid headroom readout, parent quick-repay).
- [x] `GAME-02` Goal-Locked Parent Savings Match (0–50% match approval & fulfillment breakdown).
- [x] `GAME-03` Weekly Co-Op Family Quests (`FamilyQuestCard` with presets, sibling contributions & celebration payout).
- [x] `GAME-05` Expanded 24-Badge Catalog with `All / Unlocked / Locked` filters.
- [x] `PAR-03` Chore & Reward Cloning + 4 Seasonal Preset Packs (`Summer`, `Back to School`, `Fall & Holidays`, `Winter & Snow`).

## Phase 2B — Blaze Cloud Upgrade *(Firebase Blaze — ~$0–$1/mo)* ✅ Ready for Blaze Deploy
- [x] `BLAZE-02` Cloud Functions V2 Web Push (`functions/src/index.ts`, `pushLogic.ts`, `firebase-messaging-sw.js`, `pushService.ts`) with Quiet Hours (`21:00–07:00`) & 60s burst coalescing.
- [x] `BLAZE-03` Compressed client-side photo proof (`imageCompress.ts`, `storage.rules`, Lightbox preview) + 14-day auto-expiration scheduler (`cleanupExpiredPhotoProofs`).
- [x] `BLAZE-04` Atomic parent callable Functions (`atomicResolveChoreClaim`, `atomicResolveRedemption`) & 3:00 AM daily Cloud Snapshots scheduler (`dailyRoomSnapshots`).
- [x] `QA-04` Firebase RTDB Emulator Rules integration test suite (`tests/rules/database.rules.mjs`, `npm run test:rules` in CI) + deterministic rules policy audit (`rulesPolicy.test.ts`).

## Phase 3 — Family Rituals, Themes & Shareable Onboarding *(Firebase Blaze)* ✅ Complete
- [x] `PAR-04` 60-Second "Sunday Family Mint Review" (`SundayMintReviewModal`, `computeSundayMintReview`).
- [x] `GAME-04` Weekend Mystery Bounties ("Golden Envelope" — `MysteryBountyCard`, `MYSTERY_BOUNTY_DECK`, sealed-until-revealed bounty flow).
- [x] `KID-06` Unlockable Banknote Foil Themes (5) & Avatar Frames (5) earned from milestones (`Mint Wardrobe` + `phase3-features.css`).
- [x] `UI-03` 3-Step Family Setup Wizard for friend/family rooms (`AuthGate` stepper, Room Code generator, per-kid Age UI Mode & starter quest toggle).

## Phase 4 — Polish, Accessibility, Code Splitting & Blaze Hardening ✅ Complete
- **Wave 4A — Intense UI / UX, Mobile Density & Accessibility Review:**
  - [x] Mobile-first (`390×844`) above-the-fold hierarchy on `ParentDashboard` (Approval Inbox prioritized when items are waiting) & `KidHomeView` (`.events-grid` + progressive 24-badge disclosure).
  - [x] Light & Dark theme + 6-accent contrast pass across all Phase 2–3 surfaces (per-foil banknote token contrast, M3 `color-mix()` tokens, undefined CSS variable cleanup).
  - [x] Touch targets (`>= 44px`, `>= 48px` in Junior Mode), `role="progressbar"` ARIA meters, `aria-pressed` states, and `Escape` modal dismissal across views.
  - [x] Consolidated duplicate bottom-sheet, nav safe-area, and 4-tile Treasury KPI strip CSS rules.
- **Wave 4B — Modular File Decomposition, `React.lazy` Splitting & Blaze Callables:**
  - [x] Decomposed monolithic domain, service, and UI files into focused modules (`src/engine/mutations/*`, `src/services/firebase/*`, `ParentDashboard` sub-views, `RoomSettingsModal` 4-tab modules, `KidHomeModals`, `AuthGate` wizard modules).
  - [x] Added `React.lazy` + `<Suspense>` route/modal code splitting and Vite vendor chunking (eliminating `> 500 kB` chunk warnings while preserving Workbox offline PWA precaching).
  - [x] Hardened Blaze Cloud Functions V2 atomic parent callables (`atomicResolveChoreClaim`, `atomicBatchApproveClaims`, `atomicResolveRedemption`, `atomicResolveKidRequest` with server-side streak/shield/badge/alert updates & `undefined` stripping) and wired `BlazeCallableClient` into `FirebaseRoomAdapter` with automatic Spark/offline fallback.
