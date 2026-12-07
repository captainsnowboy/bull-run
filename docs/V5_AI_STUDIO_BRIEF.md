# BULL RUN — V5 brief for AI Studio

Game name is only **BULL RUN**. No "BULL ON CANTON", no memecoin or "not affiliated" text anywhere in the game.
Stack: React + Vite + TypeScript, Canvas 2D sprite sheets. Target: iPhone Safari, 55+ FPS.

## 0. Before you start (important)
`git pull origin main` first. Main moved a lot (latest includes the items below) and you will get conflicts if you build on an old copy.
Already done by us, do not redo or rewrite:
- `world.ts` cinematic street (big detailed buildings, film grade), `renderer.ts` (push-in camera on swipe/caught, BULL MARKET overlay, best-distance flag, bear lunge).
- `simulation.ts`: auto-save (full CHARGE ring), bear lunge/retreat, BULL MARKET (100 coins = 10 s of 2x coins), missions engine (`missions.ts`), opening "bull pokes bear" beat, attempt counter.
- Hazard language: every obstacle gets a dark ink floor decal with a danger-red ring and a bobbing red chevron (`drawVisibilityPad` in `obstacles.ts`). New hazards MUST go through `drawObstacle` so they inherit it, and must keep `GROUND_VISUAL_SCALE` (visual 1.22x of hitbox).
- Sprite sheets live in `public/assets/game3d_s/` (sharpened copies). Never edit the sheets or `clips.*.json`.

## 1. Finish the 3D props pass (if not merged yet)
Obstacles drawn as chunky 3D props facing the rider (front face toward the bull, visible top and side faces), thick `#0E0D0C` outlines, cream rim highlight. They must stay obvious on every environment palette (`?env=street|day|dawn|night|storm|mud|dust`), including bright pavement and dark asphalt. Ground hazards <= ~46 world px tall and <= ~90 wide. Overhead hazards keep bottom edge at ~162 world px (duck under).

## 2. Daily letters B-U-L-L + streak
- Four collectible letter pickups B, U, L, L, one per run at most, spawned along the run at roughly 25 %, 50 %, 70 %, 90 % of a typical run, in order.
- Collect all four in a single run = bonus (+100 coins and a "BULL!" popup). Persist today's letters in `localStorage` keyed by UTC date (reuse `getUtcDateKey` in `meta.ts`), so progress carries across runs that day.
- Daily streak: consecutive days with a completed BULL. Show a streak chip on `StartScreen.tsx` (flame + number). Reset if a day is missed.
- Pickup art: gold letter tiles with ink outline, drawn from code (no new image files), same pooling approach as existing pickups in `pickups.ts` (no per-frame allocations).

## 3. Sound (`sound.ts`, WebAudio synth only, no audio files)
- Looping synth beat under the run that speeds up with the pace band (warm-up / medium / fast / endgame). Mute button must silence everything. Start audio only after the first user gesture (iOS).
- New SFX: coin (rising pitch with combo), jump, land, close-call whoosh, SAVED! (shield-like chime), POKE! (short bass hit), BULL MARKET start (rising arpeggio) and end, mission complete, catch (low thud).
- Keep it light: reuse one AudioContext, short envelopes, nothing allocated per frame.

## 4. New hazards (after item 1 is merged)
Add to `obstacles.ts` + spawn tables, drawn in the existing style:
- **Pigeon flock** (overhead-ish, low): 3-5 pigeons flapping across the lane at head height, must duck.
- **Taxi** (ground, wide): yellow cab front facing the rider, jump needed. Hitbox must remain <= ~90 wide and the cab must still be readable against yellow-ish pickups.
- **Bronze statue** (ground): small bull statue on a plinth, jump.
Unlock them gradually by pace band so the first 20 s stay simple.

## 5. Jump feel
Hold-vs-tap jump height: a quick tap = low hop (clears ~46 px hurdles), holding the button up to ~150 ms longer = full jump (peak ~68 world px). Do not change hitboxes or the perfect-arc / close-call detection thresholds without checking `simulation.ts` (the perfect-arc popup depends on clearance).

## 6. Do not
- Do not touch `public/assets/game3d*`, `clips.*.json`, the BACK button (href to bulloncanton.cc), or existing buildings/UI layout.
- No human runners. No per-frame gradients, `shadowBlur` or allocations; pre-render to cached canvases.
- No new big dependencies.

## Acceptance
`npx tsc --noEmit` and `npx vite build` clean; screenshot every env at 390x844, 320x568 and landscape; confirm the first 20 s are fair on a no-input run and obstacles are visible before the bull reaches them.
