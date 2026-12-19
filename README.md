# 💵 Dadbucks

A mobile-first Progressive Web App (PWA) for managing family chores, deadlines, streaks, and curated reward redemptions — built with **Vite + React 19 + TypeScript + Firebase Realtime Database** and auto-deployed to **GitHub Pages**.

Inspired by [vacation-allowance](https://github.com/CoreyLanier/vacation-allowance), upgraded with per-kid individual logins, chore scheduling & deadlines, an approval queue, and a curated Rewards Store designed to spotlight privileges and experiences over cash-out.

---

## ✨ Features

- **Whole-Number Dadbucks (`DB`) Economy:** No global dollar conversion. Earning comes strictly from chores, bonuses, and gifts. Featured rewards (screen time, outings, privileges, treats) sit front-and-center, while `Cash Out` stays neutrally at the bottom at a steep DB rate.
- **Chores, Recurrence & Deadlines:**
  - Assignment modes: **Specific Kid(s)**, **Everyone gets a copy**, or **"Up for Grabs" Bounties**.
  - Schedules: **One-time**, **Daily**, **Weekly**, or **Custom Days** in the family's IANA time zone.
  - Deadlines: **None**, **Soft** (live countdown + `Overdue` badge, still completable), or **Hard** (auto-expires when missed), plus optional **On-Time Bonus (`+DB`)** and **Late Reduction (`−DB`)**.
  - Optional per-chore **Auto-Approve** and Parent direct **"Award Now"**.
- **Unified Approval Queue:** Chore submissions (Approve, Adjust DB, or Send Back with feedback), Reward Redemptions (DB reserved immediately → Approve & Fulfill or Decline & Auto-Refund), Sibling Transfers, and Parent IOU Requests.
- **Per-Kid Individual Passwords:** Single Room ID + Password form auto-routes to Parent or the exact matching Kid (PBKDF2 100k iterations, unique passwords enforced across parent & all kids).
- **Kid Motivation:** Savings Goals (pin any store reward or create a custom goal), Streaks, 11 unlockable Badges, Confetti celebrations, and Family Leaderboard (chore counts & streaks by default; balances hidden unless enabled in Room Settings).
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
3. Paste your config into [src/config/firebase.ts](src/config/firebase.ts) (optionally add `RECAPTCHA_SITE_KEY` for App Check and `DEFAULT_FCM_VAPID_KEY` for Web Push).
4. **Enable Anonymous Auth:** Firebase Console → **Authentication → Sign-in method → Anonymous → Enable**.
5. **Create Realtime Database** and publish the hardened security rules from [database.rules.json](database.rules.json).
6. *(Optional)* Configure **App Check** (reCAPTCHA Enterprise) for your `*.github.io` domain.

---

## 🌐 Deploying to GitHub Pages

1. Push this repository to GitHub with default branch `main`.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which executes `typecheck`, `test:run`, `build`, and publishes `dist/` automatically.

---

## 📁 Project Structure

```
src/
  config/firebase.ts          # Firebase Web App config + placeholder check
  data/starterTemplates.ts    # Starter chores, rewards, icons, badges, time zones
  engine/                     # Pure, unit-tested domain logic
    balances.ts               # Derived ledger, held DB, cooldown/stock checks
    chores.ts                 # Time-zone periods, bounty IDs, deadline math
    crypto.ts                 # PBKDF2 hashing & password uniqueness validation
    gamification.ts           # Streaks, badges, leaderboard
    normalize.ts              # RTDB undefined stripping & room normalization
  services/
    dataAdapter.ts            # RoomDataAdapter interface
    firebaseAdapter.ts        # Firebase v11 RTDB + Auth + Offline Queue
    localDemoAdapter.ts       # localStorage demo family adapter
    offlineStore.ts           # IndexedDB cache & mutation queue
  components/
    layout/                   # AuthGate & AppShell
    parent/                   # Dashboard, Chores, Rewards, Settings
    kid/                      # Wallet, Chores, Rewards Store
    shared/                   # Ledger, Leaderboard, Notifications
```
