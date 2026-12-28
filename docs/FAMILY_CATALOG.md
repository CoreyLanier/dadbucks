# Dadbucks Family Catalog Reference

This document records our approved starting **Dadbucks (`DB`)** catalog, built from scratch under the rules of `docs/ECONOMY_ANCHOR_PROMPT.md` and synced to `src/data/starterTemplates.ts`.

## Family Profile & Launch Policy

- **Kids:**
  - **Older Kid** (tween capability band, ~age 11–12) — Slot `0`
  - **Younger Kid** (early-elementary capability band, ~age 6–7) — Slot `1`
- **Approvals:** All chores launch with `autoApprove: false` (parent approves everything). Flip mastered daily habits to `autoApprove: true` once trust is built, before graduating them down to `0 DB` unpaid family baseline.
- **Deadlines:** Most chores start with `deadlineMode: 'none'` and `latePenaltyDb: 0`. Two core weekday/meal chores carry optional `soft` deadlines with a `+1 DB` on-time bonus (`<= 33%` of base `valueDb`), ready to customize or expand.
- **Economy Pillars:**
  - `1 DB ≈ 3–5 min` of focused, age-appropriate effort (whole integers `>= 1`).
  - **Target Weekly Velocity:** `50–70 DB/week` per kid (`85 DB/week` warning ceiling; daily habits capped at `25–30 DB/week`).
  - **Reward Priority:** Tier 1 Family Activities & Co-Op Time (subsidized, `featured: true`) > Tier 2 Standard Privileges > Tier 3 Taxed Solo Screen Time (`cooldownDays` required, `featured: false`) > Tier 4 Raw Cash Out (`20 DB = $1` floor) & Named Big Goals (`$20–$49` at `12 DB/$1`, `$50+` at `10 DB/$1`).

---

## 1. Daily Habits & Core Chores (`Chore`)

### A. Shared Daily Habits (`assignmentType: 'everyone'`, `assignedKidIds: []`)

| `title` | `icon` | `valueDb` | `scheduleType` / `daysOfWeek` | `deadlineMode` | `onTimeBonusDb` | `latePenaltyDb` | `autoApprove` | Habit Graduation & Scope Notes |
| :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **Morning Launch** | 🛏️ | `1` | `daily` | `none` *(opt. `07:45`)* | `0` | `0` | `false` | Make bed, get dressed, brush teeth, pajamas away (~5 min). Flip Older Kid to `autoApprove: true` after 3–4 solid weeks, then graduate to `0 DB` ~60–90 days later; Younger Kid graduates around age 8. |
| **Bedtime Reset** | 🪥 | `1` | `daily` | `none` *(opt. `20:30`)* | `0` | `0` | `false` | Brush teeth, dirty clothes in hamper, shoes in entryway, 5-min floor tidy. Best first candidate for `autoApprove: true`. |
| **School Unpack & Reading/Homework** | 📚 | `2` | `custom_days` `[1,2,3,4,5]` | `none` *(opt. `18:30`)* | `0` | `0` | `false` | Unpack backpack/lunchbox and finish homework or 15–20 min reading (Mon–Fri). |

*Habit Subtotal per Kid:* `7 + 7 + 10 = 24 DB/week` (safely inside the `25–30 DB/week` cap).

---

### B. Older Kid Core Chores (Age 11 → 12) — `assignmentType: 'specific'`, `starterKidSlot: 0`

| `title` | `icon` | `valueDb` | `scheduleType` / `daysOfWeek` | `deadlineMode` / `dueTime` | `onTimeBonusDb` | `latePenaltyDb` | `autoApprove` | `description` & Effort Anchor |
| :--- | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| **Dishwasher & Kitchen Counters** | 🍽️ | `5` | `custom_days` `[0,1,3,5]` | `soft` / `20:30` | `1` | `0` | `false` | Load/unload dishwasher and wipe kitchen counters clean (Sun, Mon, Wed, Fri; ~15–20 min Medium Chore; `+1 DB` = 20% bonus). |
| **Pet Care (Walk / Litter / Yard)** | 🐾 | `3` | `custom_days` `[2,4,6]` | `none` | `0` | `0` | `false` | Walk pet, scoop litter/cage, or do yard cleanup (Tue, Thu, Sat; ~10–15 min). |
| **Trash & Recycling Patrol** | 🗑️ | `5` | `weekly` | `none` | `0` | `0` | `false` | Empty indoor bins, tie bags, and haul trash & recycling outside (~15 min Medium Chore). |
| **Own Laundry, Room Vacuum & Sink** | 🧺 | `8` | `weekly` | `none` | `0` | `0` | `false` | Wash, fold, and put away own clothes, vacuum bedroom, and wipe bathroom sink (~30–40 min Big Weekly Chore). |

*Older Kid Core Chore Subtotal:* `42 DB/week` base (`46 DB/week` max with all on-time bonuses).

---

### C. Younger Kid Core Chores (Age 6 → 7) — `assignmentType: 'specific'`, `starterKidSlot: 1`

| `title` | `icon` | `valueDb` | `scheduleType` / `daysOfWeek` | `deadlineMode` / `dueTime` | `onTimeBonusDb` | `latePenaltyDb` | `autoApprove` | `description` & Effort Anchor |
| :--- | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :--- |
| **Feed & Water Pets** | 🥣 | `2` | `daily` | `none` | `0` | `0` | `false` | Scoop pet food and refresh the water bowl each day (~5 min Small Chore). |
| **Dinner Table Helper** | 🍴 | `3` | `custom_days` `[1,2,3,4,5]` | `soft` / `19:30` | `1` | `0` | `false` | Set napkins/utensils before dinner OR clear plates & wipe placemats after (Mon–Fri; ~8–10 min; `+1 DB` = 33% max bonus). |
| **Put Away Folded Laundry** | 👕 | `5` | `weekly` | `none` | `0` | `0` | `false` | Match socks and put away own folded clothes neatly into drawers/closet (~15–20 min focused effort for age 6–7). |
| **Weekend Bedroom & Toy Reset** | 🧸 | `7` | `weekly` | `none` | `0` | `0` | `false` | Sort toys & books into bins, clear floor, dust low shelves, and help strip sheets (~25–30 min age-relative Big Chore). |

*Younger Kid Core Chore Subtotal:* `41 DB/week` base (`46 DB/week` max with all on-time bonuses).

---

## 2. Optional "Up for Grabs" Bounties (`assignmentType: 'bounty'`)

*All bounties launch with `assignedKidIds: []`, `deadlineMode: 'none'`, `onTimeBonusDb: 0`, `latePenaltyDb: 0`, `autoApprove: false`.*

| `title` | `icon` | `valueDb` | `scheduleType` | `description` & Effort Anchor |
| :--- | :---: | :---: | :--- | :--- |
| **Unload & Put Away Groceries** | 🛒 | `4` | `weekly` | Carry in bags and put groceries away neatly in the pantry and fridge (~10 min). |
| **Sous-Chef Dinner Helper** | 🍳 | `6` | `weekly` | Wash produce, stir, measure, or help prep dinner with a parent (~15–20 min). |
| **Vacuum or Sweep Common Areas** | 🧹 | `7` | `weekly` | Vacuum or sweep the living room, hallway, and entryway (~15–20 min). |
| **Yard & Outdoor Helper** | 🌿 | `9` | `weekly` | Water plants, pull weeds, rake leaves, or sweep the porch (~30 min). |
| **Vacuum & Tidy Family Car** | 🚗 | `10` | `weekly` | Clear trash, shake floor mats, and vacuum seats and floors (~30–40 min). |
| **Major Project: Wash Car or Organize Garage** | ✨ | `18` | `once` | 60+ min special weekend project: wash & dry car or organize a garage/closet zone (never recurring). |

---

## 3. Predetermined Rewards (`RewardItem`) & Named Big Goals (`CustomGoal`)

### Tier 1 — Hero Family Activities & Quality Time (`featured: true`)

| `title` | `icon` | `costDb` | `category` | `cooldownDays` | `featured` | `description` (Real-World Budget Anchor) |
| :--- | :---: | :---: | :--- | :---: | :---: | :--- |
| **Sibling Co-Op Gaming (30 Min)** | 🤝 | `10` | `privileges` | `4` | `true` | 30 min true co-op or split-screen gaming with your sibling (good sportsmanship required!). |
| **Pick Family Movie or Board Game Night** | 🎬 | `14` | `privileges` | `7` | `true` | You choose the family movie (with popcorn!) or board game for family night. |
| **Co-Op Gaming with Parent (30-45 Min)** | 🎮 | `15` | `privileges` | `4` | `true` | 30–45 min playing a co-op or multiplayer game together with Mom or Dad. |
| **Bake or Cook a Treat Together** | 🍪 | `18` | `treats` | `7` | `true` | Pick a dessert or fun recipe (~$10–$15 ingredients) and make it together. |
| **Backyard or Living-Room Campout** | ⛺ | `25` | `outings` | `14` | `true` | Pitch a tent or build a mega fort with s'mores, flashlights, and stories. |
| **Ice Cream, Boba, or Donut Run** | 🍦 | `30` | `treats` | `7` | `true` | Special treat run together with a parent (~$20–$25 total). |
| **Pick Friday Family Dinner** | 🍕 | `35` | `treats` | `7` | `true` | You pick Friday's takeout spot or favorite home-cooked dinner (~$25–$35). |
| **Active Local Outing** | 🎳 | `85` | `outings` | `21` | `true` | Family trip (~$60–$80) to bowling, mini-golf, skating, arcade, or trampoline park. |
| **Nature & Discovery Outing** | 🦁 | `95` | `outings` | `30` | `true` | Big family trip (~$70–$100) to the zoo, aquarium, museum, or hike/bike + picnic. |
| **1-on-1 Parent-Kid Adventure Date** | 🗺️ | `100` | `outings` | `30` | `true` | Plan a dedicated half-day 1-on-1 outing with Mom or Dad (~$60–$80 lunch + activity). |

### Tier 2 — Standard Privileges

| `title` | `icon` | `costDb` | `category` | `cooldownDays` | `featured` | `description` |
| :--- | :---: | :---: | :--- | :---: | :---: | :--- |
| **Car DJ Pass (3 Rides)** | 🎵 | `12` | `privileges` | `5` | `false` | Control the music or audiobook playlist for the next 3 family car rides. |
| **Stay Up 30 Min Late** | 🌙 | `18` | `privileges` | `5` | `true` | Stay up 30 extra minutes on a weekend or non-school night. |
| **Skip 1 Small Chore Pass** | 🎟️ | `20` | `privileges` | `7` | `false` | Skip any single small chore worth `<= 4 DB` (excludes daily hygiene habits). |
| **Friend Hangout or Sleepover** | 🏡 | `45` | `privileges` | `14` | `true` | Host a friend for an afternoon hangout or weekend sleepover (parent-approved date). |

### Tier 3 — Solo Screen Time (Taxed 1.5x–2x, Unfeatured, Cooldown Required)

| `title` | `icon` | `costDb` | `category` | `cooldownDays` | `featured` | `description` |
| :--- | :---: | :---: | :--- | :---: | :---: | :--- |
| **30 Min Extra Solo Screen Time** | 📱 | `24` | `screen_time` | `3` | `false` | 30 min solo gaming, tablet, or TV after daily habits are done (taxed vs. Co-Op). |

### Tier 4 — Raw Cash Out (Fixed `20 DB = $1`, Unfeatured, Bottom of Store)

| `title` | `icon` | `costDb` | `category` | `cooldownDays` | `featured` | `description` |
| :--- | :---: | :---: | :--- | :---: | :---: | :--- |
| **Cash Out $5** | 💵 | `100` | `cash_out` | `7` | `false` | Raw cash at standard `20 DB/$1` rate. Pin a Named Big Goal for up to 2x better value! |
| **Cash Out $10** | 💵 | `200` | `cash_out` | `14` | `false` | Raw cash at standard `20 DB/$1` rate (no bulk discount on raw cash). |

### Named Big Goals (`CustomGoal` — The Compromise)

Unlocked **only** by pinning a specific, parent-approved item in advance:
- **Medium Named Goal (`$20–$49` real value):** `12 DB = $1`
- **Large Named Goal (`$50+` real value):** `10 DB = $1`

| Suggested Kid | Tier & Rate | `title` | `icon` | `targetDb` | Est. Saving Time (~60 DB/wk) |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Younger Kid** | Medium (`12 DB/$1`) | `LEGO Set ($25)` | 🧱 | `300` | ~5 weeks |
| **Older Kid** | Medium (`12 DB/$1`) | `Room Decor or Art Kit ($35)` | 🎨 | `420` | ~7 weeks |
| **Younger Kid** | Large (`10 DB/$1`) | `Video Game or Scooter ($50)` | 🛴 | `500` | ~8–9 weeks (~2 months) |
| **Older Kid** | Large (`10 DB/$1`) | `Wireless Headphones or Event Ticket ($65)` | 🎧 | `650` | ~11 weeks (~2.5 months) |

---

## 4. Mode E — Full Catalog Inflation Audit

### Weekly Velocity & Effort-for-Age Parity

| Kid | Habits / Wk *(Cap: 25–30)* | Core Chores / Wk (Base → Max) | Routine Total (Base → Max) | Target (`50–70`) | Ceiling (`85`) | Audit Result |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Older Kid (11→12)** | `24 DB` (36% of base) | `42 DB` → `46 DB` | **`66 DB` → `70 DB`** | Pass | 15 DB below | **PASS** |
| **Younger Kid (6→7)** | `24 DB` (37% of base) | `41 DB` → `46 DB` | **`65 DB` → `70 DB`** | Pass | 15 DB below | **PASS** |

### Value-per-DB Hierarchy Check

| Tier | Representative Reward | `costDb` | Real Value (Per-Kid / Total) | Per-Kid Rate | Value per `1 DB` | vs. Raw Cash |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Tier 1 (Treat)** | Ice Cream / Boba Run | `30 DB` | ~$7 / ~$22 | `~4.3 DB/$1` | **$0.23/DB** *(family $0.73)* | **4.6x better** |
| **Tier 1 (Dinner)** | Pick Friday Dinner | `35 DB` | ~$8 / ~$30 | `~4.4 DB/$1` | **$0.23/DB** *(family $0.86)* | **4.6x better** |
| **Tier 1 (Big Outing)** | Active Local Outing | `85 DB` | ~$20 / ~$70 | `~4.2 DB/$1` | **$0.24/DB** *(family $0.82)* | **4.8x better** |
| **Tier 1 (Big Outing)** | Nature & Discovery Outing | `95 DB` | ~$24 / ~$85 | `~4.0 DB/$1` | **$0.25/DB** *(family $0.89)* | **5.0x better** |
| **Tier 1 (1-on-1 Date)** | Parent-Kid Adventure Date | `100 DB` | ~$35 / ~$70 | `~2.9 DB/$1` | **$0.35/DB** *(total $0.70)* | **7.0x better** |
| **Gaming Ladder** | Sibling (`10`) < Parent (`15`) < Solo (`24`) | `10 / 15 / 24` | 30–45 min gaming | Solo taxed `1.6x–2.4x` | Co-Op wins clearly | Protected |
| **Tier 4 (Large Goal)** | Approved $50+ Goal | `500 DB` | $50 | `10 DB/$1` | **$0.10/DB** | 2.0x better |
| **Tier 4 (Medium Goal)** | Approved $20–$49 Goal | `300 DB` | $25 | `12 DB/$1` | **$0.083/DB** | 1.7x better |
| **Tier 4 (Raw Cash)** | Cash Out $5 / $10 | `100 / 200` | $5 / $10 | `20 DB/$1` | **$0.05/DB** | Baseline floor |

### Central Bank Watch-Items
1. **Sibling Co-Op Cooldown Tag-Team:** Because cooldowns are per-kid, monitor whether the siblings alternate redeeming `Sibling Co-Op Gaming (10 DB, cooldownDays: 4)` every 2 days. If so, raise `cooldownDays` to `7` or `costDb` to `12`.
2. **Big Outing Parent-Wallet Pacing:** Each kid can save `85–100 DB` in ~1.5–2 weeks. Per-item cooldowns (`21–30 days`) help; add a house rule of *"max 1 Big Family Outing per household every 2 weeks"* if needed.
3. **Older Kid Graduation Check (Spring):** ~60–90 days after launch, flip Older Kid's `Morning Launch (1 DB)` and `Bedtime Reset (1 DB)` to `autoApprove: true`, then graduate them to `0 DB` unpaid baseline as they take on higher-responsibility tween chores—keeping weekly routine inside `50–70 DB/week`.
