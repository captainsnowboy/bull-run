# BULL RUN — V2 fixes brief (read fully; this overrides earlier docs where they differ)

The game is called **BULL RUN**. (Brand line "BULL ON CANTON" / bulloncanton.cc stays only as a small tag.)
Work on branch `main`. Do not touch `public/assets/game3d/` or `public/assets/aistudio/` (the owner's sprite art). No secrets in this public repo.
Look at: `docs/reference/street-3d-layout-1..3.png` (THE target feel), `docs/reference/street-3d-1..4.jpg`, `docs/reference/classic-game-*.jpg`.

## 1. The 3D feel (most important)
The target recording is a street-level 2.5D scene with real depth. Rebuild the vertical layout and draw order to match it:
Layers, back to front: sky and far skyline -> big building faces -> FAR sidewalk (building bases, doors, shop windows, hydrants, street signs, far lamp posts) -> ROAD lane (the bull, the bear, obstacles, coins all live here) -> NEAR sidewalk / curb strip in the foreground -> FOREGROUND props -> weather -> HUD.
- The bull runs in the MIDDLE of the road band, not on the sidewalk edge. Today the bull's feet sit on the curb line and the whole road below is empty. Portrait 390x844 target: building bases end ~56% of the height, far sidewalk 56-61%, road band 61-80% with the bull's/bear's/obstacles' ground line at ~72%, near sidewalk 80-85%, controls deck below. Landscape: same proportions, shorter road.
- Foreground props (black lamp posts, bollards, street signs on poles, fire hydrants, trees/trash cans on the NEAR sidewalk) are drawn IN FRONT of the bull and move faster (parallax ~1.15-1.3x road speed), so a lamp post visibly passes in front of the bull for a moment. Keep them thin so they never hide an obstacle you need to see. Far props behind the bull move slower (~0.8x).
- Perspective cues: road lane dashes and curb lines are larger/thicker toward the bottom; building faces show a thin darker side face at gaps; two building rows (far row slower, near row faster); soft contact shadow under bull/bear/obstacles on the road (already exists, keep it).
- Everything stays pre-rendered offscreen tiles; target 55+ FPS.

## 2. Obstacles must be obvious
Currently obstacles are hard to spot or missing in the first seconds. Fix:
- They stand on the ROAD ground line (same line as the bull) and are bigger and bolder: minimum visible height ~50% of the bull's body height, ground obstacles max ~46 world px tall so a jump clears them, overhead obstacles clear a duck but hit a standing/jumping bull.
- Two-tone outline: thick ink outline + thin cream rim so they pop on every palette; saturated colours; flat shapes.
- The recording uses red/white striped construction barricades with warning lights, black bollards with a yellow band, big spinning gold coins: add the striped barricade (low), bollard pair (low), keep brick walls, red candle, bear trap, banner, wrecking ball, pigeons, paper planes, runner.
- Telegraphing: first obstacle appears ~2.2 s after the start at slow pace; overhead hazards get a small amber chevron warning at the right screen edge ~0.8 s before they enter. No obstacle spawns inside the first 2 s or right after a hit.
- Coins must never overlap or hide obstacles; coin arcs sit above ground obstacles.

## 3. Dust / mud rules
- Only the dust surface (and mud for clods in the Muddy Lane) may show dust or dirt. On street/asphalt/day/night/storm: NO tan dust, no brown clods, no puffs at the hooves or nose, no dirt debris. On hit show brick/prop debris in the obstacle's own colours and grey grit sparks only.
- The stumble clip has dust painted into its frames (the original video). Until a clean clip exists add `const STUMBLE_CLEAN = false` in `assets.ts`. While false and the surface is not 'dust': do NOT play the stumble clip; use a hit reaction made from the RUN clip: run rate x0.45 for 0.45 s, a brief white flash on the bull (draw the same frame again with alpha 0.45 and `lighter` blend), 8 px screen shake, speed drop, obstacle debris. On the dust surface (and if STUMBLE_CLEAN is true) play the stumble clip as now. Caught/swipe keep their clips.

## 4. Name and UI arrangement
Rename visible text to BULL RUN: start title "BULL RUN" (Anton, huge, one line, "RUN" in bronze), small gold tag above "THE MEMECOIN RODEO", tag under it "BULL ON CANTON · BULLONCANTON.CC" optional; share card title; tweet text; `<title>`.
Fix arrangement issues seen on a 390x844 phone:
- START: the locations panel currently covers the bull. The bull must be fully visible, running/standing on the road in the centre. Layout: top row [BACK] [BEST · RANK pill] [sound]; title block; bull hero in the middle; TAP TO RIDE + DAILY RUN under it; control chips; locations become a collapsed bottom sheet (horizontal card carousel with a "LOCATIONS" handle; expands upward on tap). Footer disclaimer must never overlap content.
- HUD: score plate left, BEAR bar centre, sound + pause right; nothing overlaps at widths 320, 390, 430 and landscape 844x390. BEAR CLOSE stamp sits under the bar, not on the score plate.
- CAUGHT card: compact (max ~45% of viewport height in portrait), never hides the bull or bear. Order: red CAUGHT stamp (slams in) on its own row, big Anton score centred, rank line, NEW BEST / CHALLENGE BEATEN stamps on their own row, 4-cell stats grid, RUN AGAIN full width, then LOCATION | SHARE CARD, then POST ON X. No overlapping stamps and text.
- Controls deck: DODGE 84px, CHARGE ring 68px, JUMP 96px per the classic guide, safe-area aware, equal baselines, big enough for thumbs.
- Share card: stamps must not overlap numbers; use a real, sharp scene snapshot, title BULL RUN.
- Loading: replace the plain "LOADING RODEO..." with a branded loader (BULL RUN wordmark + thin bronze progress bar).
- Smoothness: all transitions 160-220 ms, animate only transform/opacity, no layout shift, pressed states on every button, respect prefers-reduced-motion.
- Test at 320x568, 390x844, 430x932, 844x390 and 1024x768. Nothing clipped, overlapping, or misaligned.

## Report
When done report only: builds? console errors? debug-panel numbers (tier, FPS, gate)? and what is done / not done.
