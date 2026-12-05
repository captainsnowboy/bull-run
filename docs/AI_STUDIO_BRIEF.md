# BULL ON CANTON — Game brief for AI Studio

Repo: `captainsnowboy/bull-run`, branch `feat/fhd-assets`. React + Vite + TypeScript, Canvas 2D. Side-view endless runner:
a suited bull-headed trader on a bucking bronze bull (green handkerchief), grey-suit bear chasing from behind.
This is the next version of the live game at bulloncanton.cc/play. The classic game is documented in
`docs/BULL_RUN_CLASSIC_GAME_GUIDE.md` (mechanics we are keeping and improving). Screenshots are in `docs/reference/`.

## Hard rules (do not break)
1. NEVER modify or regenerate anything under `public/assets/game3d/` (the bull/bear sprite sheets, user's own art). Never redraw the characters.
2. Never crossfade two sprite clips. Clips switch cleanly (run / jump / duck / stumble / swipe / caught).
3. No wallet, sign-in, backend, or real prices/logos. Compliance: no "earn", "yield", "staking", no ownership claims. Footer stays: "independent community meme, not affiliated. not financial advice."
4. Performance target >= 55 FPS on a mid-range phone. No per-frame gradients, shadowBlur, filters or allocations. Pre-render big layers to offscreen canvases once per size/palette/DPR change (see `src/game/world.ts`). Pool everything (see `obstacles.ts`, dust pool in `simulation.ts`).
5. Repo is PUBLIC: never commit secrets. `.env*` is ignored; `.env.example` holds placeholders only.
6. Keep the website look: ink `#0E0D0C`, bronze `#C97B1A`, gold `#F2B24A`, newsprint `#E8DFC9`, stamp red `#C23B22`, ticker green `#2FD27A`; fonts Anton (headings/numbers) + IBM Plex Mono (labels); bronze 3px outlined buttons with hard offset shadow; red rubber stamp for CAUGHT. Classes live in `src/index.css` (`btn-bronze`, `plate`, `chip`, `stamp`, `f-anton`, `f-plex`).
7. Run `npx tsc --noEmit` and `npm run build` before finishing. Report build status and console errors only.

## What exists already (do not rebuild)
- `src/game/simulation.ts` fixed-step sim: states RUN/JUMP/DUCK/STUMBLE/SWIPE/CAUGHT; chase `gap` 0..1 (hit costs 0.3, caught at 0, claw swipe at gap <= 0.30); `pace` (slow start, smoothstep to full over ~9 s); `surface` ('tar' | 'wet' | 'mud') drives particles (tar: no dust, grit sparks; wet: splashes; mud: clods).
- `src/game/obstacles.ts`: pooled obstacles (brick1-3, candle, bearTrap, banner, wreckingBall, pigeon, plane, trader), 16 weighted patterns with `minTime`, difficulty ramp. Ground obstacles must stay <= ~46 world px tall (the jump clip peaks ~68 world px); overhead obstacles' bottom sits ~178 world px above ground (duck clears, standing/jumping hits).
- `src/game/world.ts`: pre-rendered parallax world, palettes `day | dawn | night | storm | mud`, soft shadows, rain/lightning. `?env=<name>` selects, `?skip=<seconds>` fast-forwards difficulty, `?debug=1` opens the debug panel.
- `src/components/Hud.tsx`: website-styled HUD, title screen, pause, CAUGHT stamp card, BACK button (links to https://bulloncanton.cc/).
- `public/assets/audio/`: `bull-grunt.mp3`, `snort-1..3.mp3` (from a Freesound horse snort; licence to be confirmed before launch).

## TASK 1 — New default environment: "street" (the look the owner loves)
Reference: `docs/reference/street-3d-1..4.jpg`. This is a street-level, almost 3D-looking Wall Street: the camera is close, huge flat-shaded
buildings fill the whole screen height, and the bull is small, running on a narrow asphalt lane in front of them.
Recreate and improve it as a new env `street` (make it the default; keep day/dawn/night/storm/mud as palette variants of the same street):
- Buildings fill the frame from the sidewalk up past the top of the screen (they are cropped by the screen top). Mix: red brick (`#94432B`-ish), sandstone/tan (`#A68A64`), grey-blue stone (`#6B7480`), cream limestone.
- Thick dark ink outlines (2-3 css px) on every window, cornice, door frame. Windows: tall rectangles in a regular grid, mostly dark navy `#25384F` with ~25% lit sky-blue `#93CCF4`, white/ink sills.
- Fake depth: each building shows its front face plus a narrow darker side face (a thin skewed strip) where it meets the next building or the gap, and gaps between buildings show sky and a farther, lighter, lower row of buildings. Optional two-layer parallax (far row slow, near row at ~0.5x road speed) so it reads as 3D when moving.
- Ground floor details: gold-framed black doorways, shop windows, striped awnings, stone steps, a balcony/columns on the classical building (see street-3d-1), cornice bands, fire escapes on brick buildings.
- Street furniture on the sidewalk (props layer, moves at ~0.8x): black lamp posts with warm lamps, green street signs "WALL ST" / "BROAD ST" / "BULL ST" (white text on green with white border), fire hydrants, mailboxes, newspaper boxes, trash cans, scaffolding, bus stop.
- Layout bottom-up: road band (dark asphalt `#2A2E36`, yellow dashed centre line, gritty speckle, small manhole/patch), curb, wide sidewalk band, then the building bases. Keep the bull's ground line on the road band. The current HUD/controls must not cover the playfield: leave the bottom band for touch controls (see Task 2).
- Do NOT draw dust on tar (`surface: 'tar'`). Soft shadow under the bull and obstacles already exists (`drawShadow`).
- Build all of this inside `world.ts` as pre-rendered tiles (like `paintNear`/`paintProps`). Keep it seamless (tile width `SPAN`, wrap-safe). Add 3-4 distinct building "recipes" and vary them with a seeded RNG so no two neighbours look alike. Add a `?env=street` param and make `street` the default when no param.
- Billboards and signage must be generic ("THE BULLS ARE ONCHAIN", "BUY THE DIP", "BULL RUN", "HODL THE LINE"), no real logos or prices.

## TASK 2 — Dusty environment (new surface)
The owner wants a separate dusty location, e.g. a dirt road at the edge of town / construction site (`?env=dust`, surface `'dust'`):
- Add `'dust'` to `EnvName`/`Surface`. Warm tan/ochre palette, dirt road tile with tyre tracks and stones, low brick/warehouse buildings, hazy sun, wooden fence/barrels props.
- Only this surface shows dust: hoof puffs (the original soft tan circles, `kind: 'hoof'`) on every hoof strike, bigger dust bursts on stumble/swipe/caught, drifting haze. Keep the existing tar/wet/mud behaviour untouched.
- NOTE: the stumble/caught sprite sheets currently have a little dust baked in by the original video. A clean regenerated clip is being produced separately; do NOT try to edit the sheets. On the dusty env that baked dust is fine.

## TASK 3 — Gameplay parity with the live game (do in this order, one phase at a time)
Source of truth: `docs/BULL_RUN_CLASSIC_GAME_GUIDE.md`. Our chase model replaces `bearGap 0-100` with `gap 0..1`: map -30 → -0.30 (`hitGapCost`), coin +2 → +0.02, gold bar +6 → +0.06, passive regen after 3 s without a hit +5/s → +0.05/s.
Phase A — Coins & scoring: spinning gold coins (bull-horn crescent emblem, see classic screenshots) placed on arcs over ground obstacles, low strips under overhead obstacles, zigzags and the 9-coin crescent "bull horn" show; pooled; combo x1..x5 (every 5 coins within a 1.2 s window); score = distance + coins x combo + close calls (+25) + perfect arcs (+100); HUD shows score `0000` in Anton, coin count with combo badge, best. Rare Gold Bar (+10 coins).
Phase B — Power-ups: Charge (fills at 12 coins, tap centre button / Enter / E, 3.5 s: x1.2 speed, smashes every obstacle with debris, afterimages), Shield (absorbs one hit), Magnet (8 s, pulls coins within 220 px). Control deck at the bottom: DODGE (hold), CHARGE ring, JUMP, as in the classic game but in our website style.
Phase C — Patterns & director: port the 24 hand-tuned patterns' ideas into `obstacles.ts` (coin paths attached), difficulty `min(5, 1 + t/22)`, breather after 5 obstacle patterns, never the same pattern 3x, never two hard patterns back-to-back, spacing 1.15 s → 0.65 s.
Phase D — Meta: career ranks (Intern 0, Analyst 600, Associate 1800, VP 4000, Managing Director 8000, The Bull 15000), locations (street/night, storm, dawn, mud, dust) with unlock-by-best-score, daily seeded run (Mulberry32 seeded with `BULLRUN-DAILY-{UTC date}-{location}`), 5 free unlocks, weekly challenge stamp, share-card PNG generator (1080x1350 canvas, `OUTRAN THE BEAR FOR {score}`), all in localStorage with `bulloncanton_play_*` keys.
Phase E — Sound: wire `bull-grunt.mp3` / `snort-*.mp3` to events (jump, hit, charge, growl, caught) with a mute toggle in the HUD; audio must start only after the first user tap.

## Deliverable per run
Do Task 1 and Task 2 first. Then stop and report: builds? console errors? debug-panel numbers (tier, FPS, gate). Do the Task 3 phases only when asked, one per run.
