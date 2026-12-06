# BULL RUN — V3 brief (overrides V2 where they differ; V2 sections 4's loader/CAUGHT/HUD/start layout rules still apply)

Branch `main`. Never modify `public/assets/game3d/` or `public/assets/aistudio/`. Public repo: no secrets.
Reference images (LOOK AT THEM FIRST): `docs/reference/TARGET-3d-camera-and-hurdle-obstacle.jpg` = how the game must look and feel. `docs/reference/CURRENT-needs-fixing.jpg` = what the game looks like now (wrong). Also `street-3d-layout-1..3.png`, `street-3d-1..4.jpg`.

## A. Environment = a real 3D street (camera and depth)
The target is a 3D-style street seen from a slightly raised, further-back camera, even though the bull and bear are 2.5D sprites.
- Camera further back: the bull is SMALL in the frame (about 11-13% of the screen height in portrait), buildings are huge and cropped by the top of the screen. Today the bull is too big and the road too wide and empty.
- The road is a NARROW lane (about 7-9% of the screen height) with a thin yellow dashed centre line, a far curb + far sidewalk behind it (building bases, doorways, hydrants, street signs, lamp posts) and a WIDE near sidewalk in front of it (about 12-15% of the height, stone slabs with joints, drawn in front). The bull stands in the middle of the lane, feet on the centre line area, so it is visibly "in the road". Below the near sidewalk: the controls deck.
- Depth cues: building faces with a thin darker side face (3D corner), cornices and balconies casting soft shadows, far row of lighter, bluer buildings, slight scale difference between far and near props, the curb line and near sidewalk edge in perspective, soft contact shadows under everything on the road.
- Foreground props on the NEAR sidewalk (lamp posts, street-sign poles, bollards, hydrants) are drawn IN FRONT of the bull and scroll faster than the road, so they pass over the bull; keep them thin.
- Day/dawn/night/storm are palette variants of this same street. Keep it all pre-rendered offscreen layers, 55+ FPS.

## B. Obstacles = real objects placed on the road (like hurdles)
Redraw every obstacle as a believable solid 3D-looking object lying across the lane, with a visible top face and front face, a darker side, a soft contact shadow, thick ink outline + thin cream rim, strong colours. Think hurdles on a running track: the bull must clearly jump over them.
- Ground obstacles (jump), at least as wide as the lane depth so they read as blocking the road: red/white striped construction barricade with two amber lamps (as in the target image), stacked concrete jersey barriers, a row of orange traffic cones, a stack of wooden pallets/crates, a fallen red candle, a bear trap, bricks. Heights stay clearable (<= ~46 world px) and widths <= ~90 world px.
- Overhead obstacles (duck) must be real things that hang above a street, NOT birds or paper planes. Remove pigeons and planes entirely. Use: a traffic light hanging on a span wire, a swinging shop sign on a bracket, a hanging construction crane hook with a steel beam or pallet, a low strung line of bunting flags with a banner, a scaffold plank/pipe, a hanging "SELL" banner, the wrecking ball. Their bottom edge clears a ducking bull but hits a standing or jumping bull (bottom ~50% of the bull's height). Draw the cable/chain/bracket going up off-screen so it clearly hangs.
- Keep the runaway trader on the road (jump).
- Telegraph overhead hazards with a small amber chevron at the right edge ~0.8 s before they arrive. Coins never hide obstacles.

## C. Speed curve: slow -> medium -> fast, never 0 to 100
Replace the current fast pace ramp with a long, readable curve. Use world-speed factor `pace(t)` (t = seconds of running):
- 0-1.5 s: ease in from a near standstill (factor 0.20 -> 0.40, smoothstep), the bull builds up from a walk-trot.
- 1.5-25 s: SLOW (0.40 -> 0.55). First obstacles are simple singles with generous gaps.
- 25-70 s: MEDIUM (0.55 -> 0.80), obstacle patterns get combos.
- 70-130 s: FAST (0.80 -> 1.00).
- 130-240 s: very fast (1.00 -> 1.30), then clamp at 1.30.
Use smooth interpolation between bands (no steps). Run-cycle animation rate, parallax, bear speed and the jump clip time must all follow `pace`, and the obstacle spacing in SECONDS must shrink slowly with pace so the gap in road distance stays fair. Add a subtle "level up" cue at ~25 s, 70 s and 130 s (small green ticker text "FASTER", a short speed-line burst), nothing that interrupts play. Expose pace in the debug panel.

## D. Stumble clip returns everywhere
Revert the run-clip hit reaction. Play the real `stumble` clip on EVERY surface again (baked dust in it is accepted for now). Keep the reaction code behind `const USE_RUN_HIT_REACTION = false` in assets.ts so it can be re-enabled. Code-drawn dust still appears only on the dust surface (and mud clods on Muddy Lane).

## E. Text: only "BULL RUN"
Remove every visible mention of "not affiliated", "not financial advice", "BULL ON CANTON", "BULLONCANTON", "THE MEMECOIN RODEO", "memecoin", and any tagline built on those words (start screen, footer, share card, tweet text, page meta, loader). The title is just BULL RUN (Anton, one line, RUN in bronze). The BACK button keeps working: it still links to https://bulloncanton.cc/ (the URL is only an href, never shown as text). The share/tweet text becomes: "Outran the bear for {score} pts ({rank}) on BULL RUN · RUN {code}" plus the link. Internal localStorage keys stay unchanged. Keep "RIDE THE BULL. OUTRUN THE BEAR." as the only tagline.

## F. Screens
Keep the V2 layout rules for START, HUD, CAUGHT, controls deck, loader and share card (nothing overlapping, bull fully visible on START, compact CAUGHT card). Test at 320x568, 390x844, 430x932, 844x390, 1024x768.

## Report
Report only: builds? console errors? debug-panel numbers (tier, FPS, gate, pace)? what is done / not done.
