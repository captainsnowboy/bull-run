# BULL RUN — Complete Game Guide & Mechanics Reference

A complete guide to **BULL RUN** (`bulloncanton.cc/play`), the endless runner built into the **BULL ON CANTON** website—starting from the `/play` entry point and covering every UI screen, control scheme, physics rule, obstacle, coin, power-up, bear-chase state, location, progression tier, and visual system.

---

## Table of Contents

1. [Entry Point & Routing (`/play`)](#1-entry-point--routing-play)
2. [Game Lifecycle & Screen Flow](#2-game-lifecycle--screen-flow)
3. [Viewport, Playfield Architecture & Controls](#3-viewport-playfield-architecture--controls)
4. [Movement, Speed & Hitbox Physics](#4-movement-speed--hitbox-physics)
5. [Obstacles & Spawn Pattern System](#5-obstacles--spawn-pattern-system)
6. [Coins, Combos, Power-Ups & Charge Mode](#6-coins-combos-power-ups--charge-mode)
7. [The Bear Chase & Damage Priority](#7-the-bear-chase--damage-priority)
8. [Scoring, Skill Bonuses & Career Ranks](#8-scoring-skill-bonuses--career-ranks)
9. [Locations (Stages)](#9-locations-stages)
10. [Progression, Unlocks, Daily Run, Weekly Challenge & Herd Pass](#10-progression-unlocks-daily-run-weekly-challenge--herd-pass)
11. [UI Screens & Overlays](#11-ui-screens--overlays)
12. [Share Card Generator](#12-share-card-generator)
13. [Sprites, Spring-Physics Animation & Audio](#13-sprites-spring-physics-animation--audio)
14. [Local Storage & Debug Tools](#14-local-storage--debug-tools)

---

## 1. Entry Point & Routing (`/play`)

`/play` is served as a dedicated multi-page Vite entry (`play/index.html` → `src/play/main.tsx`), reachable directly by URL or from the bottom-left **DESK** menu on the homepage (`PLAY` → `/play`).

### Coming Soon Gate (`GAME_COMING_SOON` in `src/config.js`)
The `/play` route supports a build-time & runtime toggle controlled by `GAME_COMING_SOON`:

| Setting | What `/play` Renders | Build Output |
| :--- | :--- | :--- |
| **`false` (Active)** | Dynamically imports and mounts `Play.tsx` with the full Canvas 2D runner engine. Logs a console reminder that `GAME_COMING_SOON` is `false`. | Full game bundle + all 9 game assets under `dist/assets/game/`. |
| **`true` (Locked)** | Renders `ComingSoon.tsx` — a static blurred Wall Street bull/bear still, a red `COMING SOON` rubber stamp, X/Telegram ticket buttons, a `BACK` button, and `<meta name="robots" content="noindex" />`. | Vite build plugin strips the `Play` game bundle and `dist/assets/game/` sprites completely. |

### Zero-Wallet Architecture
Consistent with the site-wide promise (**"This site never asks you to connect a wallet."**), the game performs **no wallet connections, no transactions, and no backend API calls**. Every score, unlock, location selection, Weekly Challenge completion, and Herd Pass tier lives locally in `localStorage`.

---

## 2. Game Lifecycle & Screen Flow

The engine operates as a 6-state machine (`GamePhase`):

```text
START ──(Tap to Play / Space)──▶ STARTING (760ms zoom-in transition)
                                      │
                                      ▼
                                   PLAYING ◀──(P / Esc / Pause btn)──▶ PAUSED
                                      │                                  │
                            (bearGap <= 0)                            (Quit)
                                      │                                  │
                                      ▼                                  ▼
                                    DYING (620ms catch sequence)       START
                                      │
                                      ▼
                                  GAME_OVER ──(Run Again / Space)──▶ PLAYING
                                      │
                             (Change Location)
                                      ▼
                                    START
```

### Key Transitions
- **`START` → `STARTING` (760ms):** Cubic-eased zoom and slide that morphs the start screen's bull illustration onto the exact runner canvas position while fading out start UI chrome and revealing the live parallax skyline and ground. If the user has `prefers-reduced-motion` enabled, the game skips straight into `PLAYING`.
- **Opening Cues (`PLAYING` start):**
  - Centered **`GO`** pop text (`0.24s`).
  - Top location title banner (`1.6s`), e.g. `WALL STREET, NIGHT`.
  - First-time players see a pulsing **`TAP`** hint above the bull for up to `3.0s`, permanently dismissed after their first jump (`bulloncanton_play_first_jump`).
- **Auto-Pause:** Switching browser tabs or losing window focus (`visibilitychange` / `window.blur`) automatically transitions `PLAYING` → `PAUSED`.
- **`DYING` (620ms Catch Sequence):** Triggered when `bearGap <= 0`:
  - Rider switches to the `hit` pose and falls (`-25°` rotation, `+14px` vertical drop over `250ms`).
  - The static `bearStill` sprite (scaled `1.1×`) slides smoothly across the left edge to collide with the runner.
  - Camera applies a `6px` screen shake (`0.20s`), then opens `GAME_OVER`.

---

## 3. Viewport, Playfield Architecture & Controls

### Playfield Layout
The game mounts inside a centered vertical arcade frame sized to **`min(100vw, 520px)` × `min(usableHeight, 920px)`** (tracked via `window.visualViewport` so mobile address bars never clip controls).

```text
┌───────────────────────────────────────────────┐  0%
│  [0000]  [🪙 0  x2]  [BEST 1,200]       [||]  │  ← Top 12%: Active HUD
│  [Shield/Magnet icons]   [🐾 BEAR warning]    │
├───────────────────────────────────────────────┤ 12%
│                                               │
│     [Parallax Skyline & Weather Effects]      │
│                                               │  ← Middle 56%: Live Canvas
│         [Overhead Obstacles: bottom @ 50% H]  │     Runner anchored at 36% X
│              🐂 (Bull + Rider)                │
│═══════════════════════════════════════════════│ 68%  ← Ground Line
│                                               │
│   ┌───────┐      ┌─────────┐      ┌────────┐  │  ← Bottom 32%: Control Deck
│   │ DODGE │      │  6/12   │      │  JUMP  │  │     (Multi-touch isolated)
│   │ 84px  │      │ CHARGE  │      │  96px  │  │
│   └───────┘      └─────────┘      └────────┘  │
└───────────────────────────────────────────────┘ 100%
```

### Simulation & Performance Loop
- **Fixed Timestep:** `60 FPS` (`FIXED_DT = 1/60s`), capped at `5` catch-up steps per frame to prevent spiral-of-death lag spikes.
- **Adaptive Retina Scaling:** Starts at `min(devicePixelRatio, 2)`. If frame times stay above `20ms` for `2 seconds`, DPR automatically steps down to `1.5` to keep 60 FPS locked on lower-end mobile devices.
- **Zero-Allocation Pools:** Obstacles, coins, and particles are pre-allocated object pools recycled across runs to prevent garbage-collection stutters.

### Complete Controls Reference

| Action | Mobile / Touch | Desktop / Keyboard |
| :--- | :--- | :--- |
| **Jump** (hold for higher jump) | Press/hold **JUMP** (`96×96px` bottom-right button) OR tap/hold anywhere in the upper 68% playfield | `Space`, `W`, `ArrowUp` |
| **Dodge / Duck** (ground) or **Fast-Fall** (mid-air) | Hold **DODGE** (`84×84px` bottom-left button) OR swipe down (`>34px` vertical delta) on playfield (`500ms` duck) | `S`, `ArrowDown`, `ShiftLeft`, `ShiftRight` |
| **Activate Charge** (when `12/12` full) | Tap center **CHARGE** button (`68×68px` radial ring) | `Enter`, `E` |
| **Pause / Resume** | Tap top-right `44×44px` Pause button | `P`, `Escape` |
| **Quick Start / Quick Restart** | Tap `TAP TO PLAY` or `RUN AGAIN` | `Space` (Start / Resume / Game Over) or `Enter` (Game Over) |

> **Multi-Touch Isolation:** Each control button tracks its own `pointerId`, so holding **DODGE** with the left thumb and tapping **JUMP** with the right thumb never cancel each other out.

---

## 4. Movement, Speed & Hitbox Physics

All world coordinates scale proportionally against a reference height of `800px` (`scale = viewportHeight / 800`), keeping jump arcs and reaction times identical across phones and desktops.

### Speed Ramp & Modifiers
- **Base World Speed:** Linearly ramps over **`100 seconds`** from **`340`** to **`760`** ref-px/sec, multiplied by `scale` and the current location's `speedMult`.
- **Charge Speed Boost:** **`×1.20`** world speed, `1.08×` camera zoom-in, and 3 trailing bull afterimages at 30% opacity.
- **Hit Stun Slowdown (`0.45s`):** **`×0.68`** world speed after taking an unshielded obstacle hit, paired with a `60ms` hit-stop freeze, `0.20s` half-speed statue stride, `0.28s` flicker flash, and `6px` screen shake.
- **Dynamic Camera:** Smoothly zooms out slightly from `1.00×` to `0.94×` as speed increases so you have more reaction sightline; ambient horizontal speed lines appear once reference speed crosses `600`.

### Jump Mechanics
- **Takeoff Velocity:** `-760 × scale` px/sec.
- **Base Gravity:** `2,650 × scale` px/sec².
- **Variable Jump Height:** Holding Jump for up to **`180ms`** lowers gravity to **`0.42×`** for a tall arc. Releasing early clamps upward velocity to `-340 × scale` for a tight low hop.
- **Coyote Time:** **`90ms`** grace window to still jump right after leaving ground.
- **Jump Buffer:** **`100ms`** input buffer so tapping Jump just before landing fires immediately on touchdown.
- **Air Fast-Fall:** Pressing **DODGE** or swiping down mid-air immediately forces downward velocity to at least `+720 × scale` and boosts gravity to **`2.4×`** so you can drop straight underneath an overhead obstacle.

### Duck / Dodge Mechanics
- **Max Continuous Duck Hold:** **`700ms`** (downward swipe lasts `500ms`).
- **Duck Cooldown:** **`250ms`** mandatory cooldown after ducking ends so players cannot hold duck permanently through every obstacle.
- **Hitbox Alignment:**
  - Runner target height (`runnerH`) is `20%` of viewport height, clamped between `105px` and `200px`.
  - **Standing Hitbox:** `40%` of sprite width × **`55%`** of `runnerH`, centered at `36%` viewport X.
  - **Ducking Hitbox:** Smoothly blends over `90ms` down to **`45%`** of `runnerH`.
  - **Overhead Obstacles:** Bottom edges sit cleanly at **`50%`** of `runnerH` — hitting standing or jumping players while clearing ducking players every time.

---

## 5. Obstacles & Spawn Pattern System

### All 8 Obstacle Types
Every obstacle uses a forgiving inset hitbox (`min(6px, 12% width)` horizontally, `min(5px, 12% height)` vertically) and shatters into 10 bouncing debris pieces when struck or smashed during Charge.

#### Ground Obstacles (Jump Over)
| Kind | Visual & Behaviour | Scaled Base Size (`w × h`) | Earliest Appearance |
| :--- | :--- | :--- | :--- |
| **`brick1`** | Low 2-course brick wall | `42–44 × 40–44` | `0s` |
| **`brick2`** | Medium 3-course brick wall | `44–48 × 52–58` | `0s` |
| **`brick3`** | Tall 4-course brick wall | `50–52 × 74–76` | `0s` |
| **`bearTrap`** | Wide steel jaw trap with 5 white teeth | `70–78 × 28` | `0s` |
| **`candle`** | Tall red candlestick chart bar with cream wicks & downward arrow | `34–36 × 88–94` (+ `14–16` top wick) | `0s` (Difficulty 3+) |

#### Overhead Obstacles (Duck Under)
| Kind | Visual & Behaviour | Scaled Base Size (`w × h`) | Earliest Appearance |
| :--- | :--- | :--- | :--- |
| **`banner`** | Suspended dark/red financial banner hanging from top | `102–152 × 64–70+` | `>= 12s` |
| **`paperPlanes`** | Formation of 3 folded cream paper planes flying left **20–22% faster** than world speed | `114–118 × 44` | `>= 12s` |
| **`wreckingBall`** | Steel demolition ball swinging on a dashed bronze chain (`1.4s` pendulum period, `±0.26 rad` arc) | `46–72` diameter | `>= 50s` |

### The 24 Curated Spawn Patterns (`src/play/patterns.ts`)
Rather than pure random obstacle placement (which causes impossible overlaps), the engine picks from **24 hand-tuned patterns** tagged with a difficulty (`D1–D5`), type (`ground`, `overhead`, `mixed`, `rest`, `coinShow`), and unlock time (`minTime`):

| ID | Diff | Type | Unlock | Layout Summary |
| :---: | :---: | :--- | :---: | :--- |
| **0** | D1 | `ground` | `0s` | Single `brick1` + 3-coin jump arc |
| **1** | D1 | `ground` | `0s` | Single `brick2` + 4-coin jump arc |
| **2** | D1 | `rest` | `0s` | Flat 4-coin ground strip (breather) |
| **3** | D2 | `ground` | `0s` | Tall `brick3` + 5-coin jump arc |
| **4** | D2 | `ground` | `0s` | Wide `bearTrap` + 5-coin high jump arc |
| **5** | D1 | `coinShow` | `0s` | 9-coin crescent bull-horn formation |
| **6** | D2 | `ground` | `0s` | `brick1` → safe landing gap → `brick2` (two 3-coin arcs) |
| **7** | D2 | `overhead` | `12s` | Standard hanging `banner` + 4 low duck coins |
| **8** | D3 | `ground` | `0s` | Tall red `candle` + 5-coin arc |
| **9** | D2 | `coinShow` | `0s` | Elevated 5-coin arc + **25% chance** of a rare **Gold Bar** above peak |
| **10** | D3 | `overhead` | `12s` | Extended `banner` duck run + 5 low coins |
| **11** | D3 | `overhead` | `12s` | Fast-moving `paperPlanes` (`+22%` speed) + 3 low coins |
| **12** | D1 | `rest` | `0s` | Gentle 3-coin mid-low breather strip |
| **13** | D3 | `mixed` | `35s` | `brick1` → `banner` with a 4-coin zigzag trail guiding jump-then-duck |
| **14** | D4 | `mixed` | `35s` | `banner` duck → `bearTrap` jump + guided coins |
| **15** | D4 | `ground` | `18s` | `brick2` → `candle` double jump (two 3-coin arcs) |
| **16** | D4 | `ground` | `24s` | Twin red `candle` double jump |
| **17** | D4 | `overhead` | `50s` | Swinging `wreckingBall` + 3 low coins |
| **18** | D4 | `mixed` | `35s` | `brick3` jump → `paperPlanes` (`+20%` speed) duck |
| **19** | D2 | `coinShow` | `16s` | 9-coin crescent horn show + **guaranteed Gold Bar** in center |
| **20** | D5 | `mixed` | `50s` | `wreckingBall` duck → `brick2` jump |
| **21** | D5 | `mixed` | `40s` | Triple gauntlet: `brick1` → `bearTrap` → `banner` |
| **22** | D5 | `mixed` | `55s` | `candle` jump → `wreckingBall` duck |
| **23** | D5 | `mixed` | `45s` | `bearTrap` jump → long `banner` duck with coins |

### Director & Anti-Frustration Rules
- **Difficulty Curve:** Target difficulty climbs smoothly via `min(5, 1 + runTime / 22)` (reaches max D5 around `88s`). Only patterns with `difficulty <= ceil(targetD)` can spawn.
- **Breather Guarantee:** After **5 consecutive obstacle patterns**, the director forces a `rest` or `coinShow` pattern.
- **Coin Show Cap:** `coinShow` patterns are capped at `<= 25%` of total spawns (unless forced by the 5-obstacle breather rule).
- **Variety & Fairness Guards:**
  - Never spawns the exact same pattern ID 3 times in a row.
  - Never spawns the same pattern type 3 times in a row.
  - Never spawns two Hard (`D4` or `D5`) patterns back-to-back.
- **Inter-Pattern Spacing:** Tightens linearly with speed from **`1.15s`** at run start down to **`0.65s`** at max speed, plus `0.08–0.32s` random variance.

---

## 6. Coins, Combos, Power-Ups & Charge Mode

### Collectibles (4 Types)
| Collectible | Visual | Spawn Source | Effects on Pickup |
| :--- | :--- | :--- | :--- |
| **Coin (`coin`)** | Spinning gold disc with crescent bull horn | Placed in arcs, duck strips, zigzags, and 9-coin horn shows | `+1` coin count, `10 × combo` pts, **`+2` bearGap**, **`+1` Charge** |
| **Gold Bar (`goldBar`)** | Gleaming gold ingot | 25% chance in Pattern 9 (`>=0s`); guaranteed in Pattern 19 (`>=16s`) | **`+10` coins**, **`100 × combo` pts**, **`+6` bearGap**, **`+10` Charge** |
| **Magnet (`magnet`)** | Green circular magnet emblem | Spawns every **`30–40s`** in inter-pattern gaps (50/50 odds with Shield) | **`8.0s`** duration; pulls all Coins & Gold Bars within `220 × scale` px; renders dashed green aura around bull + green HUD icon |
| **Shield (`shield`)** | Gold shield emblem | Spawns every **`30–40s`** in inter-pattern gaps (50/50 odds with Magnet) | Absorbs **1 obstacle hit** with zero bearGap loss or stun; renders solid gold aura around bull + gold HUD icon |

### Combo Multiplier
- Picking up any coin/gold bar starts or refreshes a **`1.2-second`** combo timer.
- Every **5 coins** collected within the active combo window steps the multiplier up:
  - `0–4` coins → **`x1`**
  - `5–9` coins → **`x2`**
  - `10–14` coins → **`x3`**
  - `15–19` coins → **`x4`**
  - `20+` coins → **`x5`** (maximum)
- Multiplier resets to `x1` if `1.2s` passes without a coin or if the player takes an unshielded obstacle hit.

### Charge Mode (`12` Coins)
- Collecting **12 coins** fills the center circular **CHARGE** meter (`12/12`), turning it into a pulsing gold button. (Gold Bars contribute `+10` toward Charge at once.)
- Activating **CHARGE** (button tap, `Enter`, or `E`) grants **`3.5 seconds`** of unstoppable momentum:
  - Speed increases **`×1.20`** and camera zooms in **`1.08×`** with 3 trailing afterimages.
  - Rider switches to the forward-leaning `charge` pose.
  - **Every obstacle touched is instantly smashed** into flying debris with zero damage and no combo reset.
  - If the **4,000-point free unlock** (`Charge coin burst`) is owned, activating Charge erupts 12 celebratory gold coins radially outward.

---

## 7. The Bear Chase & Damage Priority

Instead of instant one-hit death, BULL RUN uses a dynamic **`bearGap`** meter ranging from **`0` to `100`**.

### Bear Gap Rules
- **Starting Gap:** `100` (bear is off-screen behind you).
- **Unshielded Hit Penalty:** **`-30` bearGap** + `0.45s` hit stun + combo reset. Taking 4 unshielded hits without recovery catches you (`100 → 70 → 40 → 10 → 0`).
- **Active Recovery:**
  - `+2` per Coin collected.
  - `+6` per Gold Bar collected.
- **Passive Recovery:** After **`3.0 seconds`** without taking a hit, `bearGap` automatically regenerates at **`+5 / sec × location.bearRegrowthMult`**.

### Danger Thresholds
| `bearGap` Value | Visual & Gameplay Feedback |
| :--- | :--- |
| **`45 – 100`** | Safe zone; bear remains off-screen. |
| **`16 – 44`** | Bear enters from the left edge; red left-edge threat vignette appears; pulsing red **`BEAR`** paw alert displays under HUD score; periodic micro-rumble. |
| **`1 – 15`** | Critical danger; bear closes right behind the bull's heels and swipes red claw slashes. |
| **`<= 0`** | Caught — triggers the `620ms` `DYING` sequence and transitions to `GAME_OVER`. |

### Hit Resolution Priority Order
When the runner collides with an obstacle, protection checks execute in strict priority order:
1. **Active Charge:** Smashes obstacle to debris (zero penalty).
2. **Pickup Shield:** Consumes the gold shield pickup (zero bearGap loss, zero stun).
3. **Second Wind (Herd Pass `BULL` / `ALPHA` tier):** Absorbs 1 hit per run when `HERD_PERKS_ENABLED` is `true` (shown as a cracked shield icon in the HUD).
4. **Normal Hit:** `-30` bearGap, `60ms` hit-stop, `0.45s` slowdown, `6px` shake, combo reset.

---

## 8. Scoring, Skill Bonuses & Career Ranks

### Score Formula
$$\text{Total Score} = \text{Distance} + (\text{Coins} \times \text{Combo}) + \text{Close Calls} + \text{Perfect Arcs}$$

| Component | Exact Calculation | Feedback |
| :--- | :--- | :--- |
| **Distance** | `floor(distanceNormPx / 10)` — 1 point per 10 reference pixels run | Continuously ticks up top-left `0000` counter |
| **Coins × Combo** | `10 × coinValue × comboLevel` (`10–50` per coin, `100–500` per gold bar) | HUD coin counter + combo badge bump animation |
| **Close Calls** | **`+25` pts** when clearing an obstacle with `0` to `24 × scale` px vertical margin as its trailing edge passes the runner | Floating **`CLOSE`** popup |
| **Perfect Arcs** | **`+100` pts** for collecting every single coin in any coin arc/group of `3+` coins | Floating **`PERFECT`** popup + `0.25s` dramatic `0.7×` slow-motion hit |

### Career Ranks
Displayed on the Start Screen, Game Over screen, and Share Card based on score:

| Minimum Score | Rank Title |
| :---: | :--- |
| `0` | **Intern** |
| `600` | **Analyst** |
| `1,800` | **Associate** |
| `4,000` | **VP** |
| `8,000` | **Managing Director** |
| `15,000` | **The Bull** |

---

## 9. Locations (Stages)

Three atmospheric stages can be chosen from the Start Screen **Location Picker** (each card displays a live mini-canvas preview). Locations unlock permanently once your all-time Best Score meets the threshold:

| Location | Unlock Score | Speed | Bear Regrowth | Overhead Freq. | Coin Show Weight | Visual Atmosphere |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **WALL STREET, NIGHT** (`wallStreet`) | `0` (Default) | `1.00×` | `1.00×` | `1.00×` | `1.00×` | Dark night skyline, bronze streetlamps with warm light cones, scrolling green ticker boards (`TICKER_ITEMS`), and steaming manholes. |
| **BEAR MARKET STORM** (`bearStorm`) | `2,500` | **`1.06×`** (Faster) | **`0.75×`** (Harder recovery) | **`1.50×`** (More ducks) | `1.00×` | Stormy skyline with 40 diagonal red rain lines, 6 blowing newspaper pages, and a subtle lightning sky flash every `7.2s`. |
| **CANTON DAWN** (`cantonDawn`) | `6,000` | **`0.97×`** (Slightly calmer) | **`1.25×`** (Faster recovery) | `1.00×` | **`1.30×`** (More coin shows) | Warm 5-band sunrise gradient sky, bronze-edged towers, and 24 floating gold ambient motes. |

---

## 10. Progression, Unlocks, Daily Run, Weekly Challenge & Herd Pass

### 5 Free Score Unlocks
Earned permanently in `localStorage` as your all-time Best Score crosses each milestone:

| Best Score | Cosmetic Unlock | In-Game Visual Effect |
| :---: | :--- | :--- |
| **`600`** | **Bronze dust** | Hoof impact dust clouds change to bronze (`#C97B1A`) |
| **`1,800`** | **Green candle trail** | Floating green candlestick chart bars trail behind the runner |
| **`4,000`** | **Charge coin burst** | Activating Charge erupts 12 celebratory gold coins radially |
| **`8,000`** | **Cream outline** | Subtle cream highlight outline around the runner |
| **`15,000`** | **Bronze streak** | Horizontal bronze speed streaks trail behind the runner |

### Daily Run Mode
- Toggled via the **`DAILY RUN` ON/OFF** switch on the Start Screen.
- Seeds the engine's deterministic **`Mulberry32`** PRNG with a hash of `BULLRUN-DAILY-{UTC_YYYY-MM-DD}-{locationId}`.
- Every player running the same location on the same UTC date gets the **exact same sequence of obstacles, coins, gold bars, and power-ups**, enabling fair head-to-head daily score competition.

### Weekly Challenge
- Configured in `src/config.js` (`WEEKLY_CHALLENGE`, e.g. week `2026-W47`, target **`3,000`**, prompt *"Beat 3,000 this week."*).
- Reaching or exceeding the target during a run awards a permanent red **`CHALLENGE BEATEN`** stamp for that week across the Start Screen, Game Over screen, and Share Card.

### Herd Pass (Seasonal Code Perks — No Wallet Required)
- Configured via `SEASON` (`Season 1`, `id: "S1"`, ends `2026-12-31`) and `HERD_CODES` in `src/config.js`.
- Players receive seasonal codes via Telegram and enter them in the **`I have a code`** modal sheet.
- Codes are hashed client-side using **SHA-256** and checked against `HERD_CODES`, protected by a client rate limiter (**5 failed attempts → 30-second lockout**).
- Tiers are cumulative:

| Tier | Visual & Gameplay Perks |
| :--- | :--- |
| **HERD** | Gold runner outline, gold hoof dust trail (`#F2B24A`), gold Share Card border, **`HERD LEAGUE`** badge |
| **BULL** | All HERD perks + gold-tinted bronze bull sprite + **Second Wind** (1 free hit-absorbing shield per run when `HERD_PERKS_ENABLED = true`) |
| **ALPHA** | All BULL perks + green candle trail + **`SEASON 1 ALPHA`** stamp on Share Card |

---

## 11. UI Screens & Overlays

### Start Screen (`START`)
Scrollable vertical editorial card inside the arcade frame containing:
1. Top **`BACK`** pill linking back to the homepage (`/`).
2. Gently bobbing bull hero artwork, **`BULL RUN`** title, and *"Outrun the bear."* subtitle.
3. Pulsing primary **`TAP TO PLAY`** button.
4. **`DAILY RUN`** ON/OFF toggle switch.
5. Compact Controls legend (Touch & Keyboard).
6. **`BEST`** score and current **`RANK`** badges + Follow on X link.
7. **Location Picker** (3 stage cards with live animated mini-canvas previews and unlock thresholds).
8. **Weekly Challenge** status card (target & `CHALLENGE BEATEN` stamp).
9. **Unlocks** checklist showing progress (`x / 5`).
10. **Herd Pass** tier card with **`I have a code`** modal trigger (code entry input, validation feedback, and lockout timer).
11. Telegram community note and the footer guarantee: *"This site never asks you to connect a wallet."*

### Active HUD (`PLAYING`)
Positioned cleanly in the top `12%` band above the runner arena:
- **Left:** `0000`-padded Anton score counter; directly underneath, active buff indicators (Shield, Second Wind, Magnet) and the pulsing red **`BEAR`** paw warning when `bearGap < 45`.
- **Center:** Coin counter + active combo pill (`x2`–`x5`, animated with a scale bump on every coin pickup) and **`BEST`** score readout.
- **Right:** `44×44px` **Pause** button.

### Pause Overlay (`PAUSED`)
Translucent dark overlay with centered **`PAUSED`** header and two buttons: **`RESUME`** and **`QUIT`** (returns to Start Screen).

### Game Over Screen (`GAME_OVER`)
Editorial receipt-style summary sheet titled **`CAUGHT.`**:
- League tag (`HERD LEAGUE` / standard) and `DAILY RUN` indicator if active.
- Celebration stamps for **`NEW BEST`** and/or **`CHALLENGE BEATEN`**.
- Side-by-side **`SCORE`** vs **`BEST`** display.
- **4-Cell Score Breakdown:** `Distance`, `Coins x Combo`, `Close calls`, and `Perfect arcs`.
- Earned **`RANK`** badge.
- Action buttons: **`RUN AGAIN`**, **`CHANGE LOCATION`**, **`SHARE CARD`**, **`POST ON X`** (prefilled tweet intent), compact **`BuyButton`** (shown when `$CBULL` is live), and **`BACK`**.

---

## 12. Share Card Generator

Generated entirely client-side on an off-screen **`1080 × 1350`** HTML5 canvas (`src/play/shareCard.ts`) whenever a run finishes:
- **Header:** League/Season badge and `$CBULL` label.
- **Hero Scene:** Rendered snapshot of the selected location arena with the bronze bull (plus the snarling bear closing in on the left when caught).
- **Stamps:** Optional **`SEASON 1 ALPHA`** stamp and red **`CHALLENGE BEATEN`** rubber stamp.
- **Score Banner:** `OUTRAN THE BEAR FOR {score}`, earned Rank, Location name, and Daily/Weekly metadata.
- **Run Verification Code:** Deterministic 6-character **`RUN {HASH}`** code computed from `SHA-256(score | seed | startMinute | tier)` for lightweight community leaderboard verification.
- **Watermark:** `BULL ON CANTON` footer mark.
- **Export Flow:** Uses the native **Web Share API** (`navigator.share` with image file) on supported mobile browsers, falls back to an iOS long-press save image sheet if needed, or triggers a direct PNG download on desktop.

---

## 13. Sprites, Spring-Physics Animation & Audio

### Layered Sprite & Spring Rig (`src/play/artLoader.ts` & `public/assets/game/anim.json`)
Instead of baking rider poses into every bull frame, the runner is composed dynamically in two layers:
- **Bull Statue Layer (`statue-run-sheet.webp`):** 20-frame sprite sheet (`462 × 300` per frame) played at `24 FPS` base speed (scaled with run speed). Hoof dust particles spawn specifically on ground-contact frames **`0, 5, 10, 15`**.
- **Rider Layer (4 Independent Poses):**
  - `rider-up` (normal gallop / jump)
  - `rider-duck` (tucked low during Dodge)
  - `rider-hit` (staggered during stun & `DYING` fall)
  - `rider-charge` (forward sprint during Charge)
- **Spring Saddle Physics:** Each of the 20 bull frames stores a calibrated `saddle[i]` anchor coordinate. The rider attaches to that anchor through a **2nd-order damped spring** (`oy'' = -k·oy - c·oy' - 0.55·a`, default `k = 90`, `c = 12`) with **`120ms`** crossfade transitions between poses, dynamic air pitch lean (`-6°` rising / `+5°` falling), and an `+8°` hit jolt.
- **Bear Layer:** 15-frame run cycle (`bear-run-sheet.webp`, `377 × 300`, `12 FPS`) for the chase, plus `bear-still.webp` for the catch finale.

### Sound Architecture (`src/play/sound.ts`)
The engine invokes **12 semantic audio hooks** at exact gameplay moments (`jump`, `land`, `coin`, `combo`, `hit`, `charge`, `growl`, `banner`, `wreck`, `pickup`, `ui`, `caught`). These hooks are wired throughout the engine as clean silent no-ops, ready for sound effects to be dropped in without changing game logic.

---

## 14. Local Storage & Debug Tools

### Local Storage Keys
| Key | Stored Data |
| :--- | :--- |
| `bulloncanton_play_best` | All-time highest score |
| `bulloncanton_play_unlocks` | Array of unlocked free cosmetic IDs |
| `bulloncanton_play_first_jump` | Flag to dismiss the first-run `TAP` hint |
| `bulloncanton_play_location` | Last selected location (`wallStreet` / `bearStorm` / `cantonDawn`) |
| `bulloncanton_weekly_challenge` | Completed Weekly Challenge week IDs |
| `bulloncanton_herd_pass` | Active seasonal Herd Pass tier & season ID |
| `bulloncanton_herd_rate` | Failed code attempts & 30s lockout timestamp |
| `animTune` | Saved local overrides from the Animation Tuner |

### Live Animation Tuner (`?debug=anim`)
Appending **`?debug=anim`** to `/play` opens a collapsible live tuning panel directly over the canvas:
- Adjusts `saddleX`, `saddleY`, `scaleMult`, per-pose `x/y` offsets, and spring constants (`springK`, `springC`).
- Toggles live **hitbox wireframe** and **saddle anchor point** debug overlays on the canvas.
- Includes **Copy settings** (copies JSON ready to paste into `ANIM_TUNE` in `src/config.js`) and **Reset** controls.
