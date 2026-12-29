# 💵 Dadbucks

A mobile-first Progressive Web App (PWA) for managing family chores, deadlines, streaks, and curated reward redemptions — built with **Vite + React 19 + TypeScript + Firebase Realtime Database** and auto-deployed to **GitHub Pages**.

---

## ✨ Features

- **Whole-Number Dadbucks (`DB`) Economy:** No global dollar conversion. Earning comes strictly from chores, bonuses, and gifts. Featured rewards (screen time, outings, privileges, treats) sit front-and-center, while `Cash Out` stays neutrally at the bottom at a steep DB rate. Graduated family baseline habits (`0 DB`) track daily completion and streaks without minting extra DB.
- **Chores, Recurrence & Deadlines:**
  - Assignment modes: **Specific Kid(s)**, **Everyone gets a copy**, or **"Up for Grabs" Bounties**.
  - Schedules: **One-time**, **Daily**, **Weekly**, or **Custom Days** in the family's IANA time zone.
  - Deadlines: **None**, **Soft** (live countdown + `Overdue` badge, still completable), or **Hard** (auto-expires when missed), plus optional **On-Time Bonus (`+DB`)** and **Late Reduction (`−DB`)**.
  - Optional per-chore **Auto-Approve** (with streaks & badges) and Parent direct **"Award Now"**.
- **Unified Approval Queue:** Chore submissions (Approve, Adjust DB, or Send Back with feedback), Reward Redemptions (DB reserved immediately → Approve & Fulfill or Decline & Auto-Refund), Sibling Transfers (re-verified against sender balance on approval), and Parent IOU Requests.
- **Parent Firebase Auth, Co-Parent Access & Parent-Approved Kid Devices:**
  - **Parents** sign in with **Google** or **Email/Password** via Firebase Auth so room ownership is enforced in Realtime Database rules.
  - **Co-Parents** sign in with their own Google or Email/Password account, request access to an existing Room ID from **Parent Open**, and are approved or revoked by the room owner (`ownerUid`) in **Room Settings → Co-Parents**.
  - **Kids** never enter a room password — they submit a pairing request from the **Kid Device** tab (using Firebase Anonymous Auth), and any approved parent pairs the device to the right child profile in **Room Settings → Kid Devices** (and can revoke it anytime).
- **Persistent Unread Alerts & Browser Notifications:** Unread alert badges persist across page reloads per room and role/child, with live in-app toasts, confetti celebrations, and optional browser notifications (no paid push backend required).
- **Kid Motivation & Rituals:** Guided Named Big Goals (`12 DB/$1` & `10 DB/$1` + Goal-Locked Parent Savings Match), Streak Shields & Vacation Pause, 24 unlockable Badges, 5 Banknote Foil Themes & 5 Avatar Frames (`Mint Wardrobe`), Weekly Co-Op Family Quests, Weekend Mystery Bounties (`Golden Envelope`), and 60-second Sunday Family Mint Reviews.
- **Dark / Light Theme + Custom Room Accent Color + Offline PWA + Cloud Snapshots & JSON Backup/Restore.**
- **Built-in Interactive Demo Mode:** Click **Try Interactive Demo** on the sign-in screen to test Parent and Kid views immediately with zero Firebase setup.

---

## 🚀 Local Development

```bash
npm install
npm run dev
```

Run checks:

```bash
npm run typecheck
npm run test:run
npm run build
```

> **Windows PowerShell tip:** If `npm.ps1` is blocked by execution policy, use `npm.cmd` (e.g., `npm.cmd run dev`).

---

## 🔥 Firebase Setup Checklist (New Project)

1. Create a new project at [console.firebase.google.com](https://console.firebase.google.com/).
2. Add a **Web App** under **Project Settings → General → Your apps** and copy the `firebaseConfig` object.
3. Paste your config into [src/config/firebase.ts](src/config/firebase.ts):
   - *(Optional)* Set `RECAPTCHA_SITE_KEY` for Firebase App Check (reCAPTCHA Enterprise).
   - *(Blaze)* Set `DEFAULT_FCM_VAPID_KEY` for background FCM Web Push via the Cloud Functions V2 sender in `functions/src/index.ts`; in-app unread badges and live browser notifications work without it.
4. **Enable Authentication Sign-in Methods** (Firebase Console → **Authentication → Sign-in method**):
   - **Google** — for Parent & Co-Parent sign-in.
   - **Email/Password** — for Parent & Co-Parent sign-in.
   - **Anonymous** — for Parent-Approved Kid Device pairing.
5. **Add Authorized Domains** (Firebase Console → **Authentication → Settings → Authorized domains**):
   - Ensure `localhost` (for local dev) and your GitHub Pages domain (e.g. `<your-username>.github.io`) are listed so Google sign-in popups work.
6. **Create Realtime Database** and publish the least-privilege security rules from [database.rules.json](database.rules.json) (supports room creation, owner-managed co-parent approval/revocation, and parent-approved kid device scoping).
7. *(Optional)* Configure **App Check** (reCAPTCHA Enterprise) for your `*.github.io` domain.

---

## 🌐 Deploying to GitHub Pages & Auto-Deploying Firebase Rules

1. Push this repository to GitHub with default branch `main`.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. *(Recommended — Auto-Deploy `database.rules.json`)*:
   - In Firebase Console → **Project Settings → Service accounts → Generate new private key**, download the service account JSON.
   - In GitHub → **Settings → Secrets and variables → Actions → New repository secret**, create `FIREBASE_SERVICE_ACCOUNT` and paste the JSON contents.
4. Every push to `main` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which executes `typecheck`, `test:run`, RTDB rules JSON validation, `build`, publishes `dist/` to GitHub Pages, and automatically deploys [database.rules.json](database.rules.json) when `FIREBASE_SERVICE_ACCOUNT` is set.

---

## 📁 Project Structure

```
src/
  config/firebase.ts          # Firebase Web App config + Blaze callable & FCM flags
  data/starterTemplates.ts    # Starter chores, rewards, seasonal packs, badges, time zones
  engine/                     # Pure, unit-tested domain logic
    balances.ts               # Derived ledger, held DB, IOU caps, cooldown/stock checks
    chores.ts                 # Time-zone periods, bounty IDs, deadline math, 0 DB habits
    economy.ts                # Central Bank velocity health, Goal Pricer, Habit Graduation
    gamification.ts           # Chronological streaks, Streak Shields, 24 badges, Co-Op Quests
    rituals.ts                # Sunday Mint Review, Mystery Bounty deck, Cosmetic unlocks
    normalize.ts              # RTDB undefined stripping & room normalization
    mutations/                # Modular pure mutation plans shared by Firebase & Demo adapters
  services/
    dataAdapter.ts            # RoomDataAdapter interface
    firebaseAdapter.ts        # Firebase v11 RTDB + Auth + Offline Queue + Blaze callables
    firebase/                 # BlazeCallableClient, device/co-parent pairing, backup/photo helpers
    localDemoAdapter.ts       # localStorage demo family adapter
    offlineStore.ts           # IndexedDB cache, mutation queue, session & unread alert persistence
  components/
    layout/                   # AppShell, KioskOverlay, AuthGate + 3-step setup wizard
    parent/                   # Dashboard (+ inbox/modals), Chores, Rewards, Economy, 4-tab Settings
    kid/                      # Tactile Banknote Wallet (+ wardrobe/modals), Chores (+ Routine Runner), Store
    shared/                   # Ledger, Leaderboard, Family Quest, Mystery Bounty, Notifications
functions/
  src/                        # Blaze Cloud Functions V2 (FCM push, photo expiry, daily snapshots, atomic callables)
```
