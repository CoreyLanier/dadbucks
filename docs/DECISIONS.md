# Dadbucks CEO Decision Log

Locked strategic decisions and tactical defaults governing architecture, UX, and economy design.

## Strategic Decisions

| # | Area | Locked Decision | Date |
| :-: | :--- | :--- | :--- |
| 1 | **Target Audience** | Our family first (ages ~6–7 & ~11–12 + co-parents), clean room isolation for friends/family later | 2026-12-28 |
| 2 | **Firebase Tier Roadmap** | Spark ($0) in Phases 0–1 → Blaze (Cloud Functions + Storage + FCM) in Phase 2 | 2026-12-28 |
| 3 | **Priority Balance** | Frictionless daily reliability first → Smart economy & kid delight second | 2026-12-28 |
| 4 | **Platform Target** | Best-in-class mobile-first PWA (GitHub Pages + iOS/Android install & offline polish) | 2026-12-28 |
| 5 | **Auth & Shared Devices** | Verified Firebase Auth for Parents/Co-Parents + 1-tap Kid Pairing + Shared-Tablet Kiosk Mode (Parent PIN) | 2026-12-28 |
| 6 | **Visuals & Kid UX** | Elevate M3 "Modern Family Mint" (modular CSS) + Age-Adaptive `Junior` vs. `Standard` Kid Mode | 2026-12-28 |
| 7 | **Chore Proof** | Sub-task checklists in Phase 1 (Spark) + optional auto-expiring photo proof in Phase 2 (Blaze) | 2026-12-28 |
| 8 | **Economy & Gamification** | Combine Supportive & Smart (Shields, Vacation Pause, Graduation, Velocity Alerts) + Balanced Gamification (Goal-Locked Savings Match, Co-Op Quests, Mystery Bounties) | 2026-12-28 |
| 9 | **Notifications** | Actionable in-app alerts in Phase 1 → Background Web Push (FCM + Quiet Hours + burst coalescing) in Phase 2 | 2026-12-28 |
| 10 | **Security & Offline** | Visible offline queue + hardened RTDB rules in Phase 1 → Atomic Cloud Functions for sensitive ops in Phase 2 | 2026-12-28 |
| 11 | **Testing & Release Gate** | Practical Pyramid: Vitest unit + RTL critical modals + Playwright mobile E2E in CI (+ Rules Emulator in P2) | 2026-12-28 |
| 12 | **Wildcard Priorities** | Co-parent attribution/handoffs · 1-Tap Morning/Bedtime Routine Runner · Named Big-Goal Tracker · Active Tickets / Read-to-Me TTS / Sunday Mint Review | 2026-12-28 |

## Tactical Defaults

| Feature | Default |
| :--- | :--- |
| **Kiosk Mode Parent PIN (`AUTH-02`)** | 4-digit PIN, 2-minute idle auto-return to Kid Switcher |
| **Streak Shield Earn Rate (`GAME-01`)** | 1 Streak Shield per 7 consecutive days (max 2 held) |
| **Photo Proof Retention (`BLAZE-03`)** | 14-day auto-deletion in Cloud Storage (metadata/notes kept) |
| **Weekly Cycle (`GAME-03`, `ECON-02`)** | ISO Monday → Sunday week (`getRoomWeekKey`) |
