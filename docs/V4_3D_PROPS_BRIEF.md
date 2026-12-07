# BULL RUN — V4 brief: real 3D props, rider's-eye camera, closer camera

Branch `main`. Never touch `public/assets/game3d/` or `public/assets/aistudio/`. Public repo: no secrets. Keep 55+ FPS.
LOOK AT: `docs/reference/PROJECTION-guide-3q-view.png` (the projection rule, MOST IMPORTANT), `docs/reference/TARGET-3d-camera-and-hurdle-obstacle.jpg`, `street-3d-layout-1..3.png`.
Keep as they are now: the current buildings, the road/near-sidewalk layout, UI, pace curve, jump timing, no human runners, stumble clip, text. Only change what this brief says.

## The owner's pain (read this twice)
Right now every prop is drawn FLAT, as a 2D side picture: the WALL ST sign is a flat plate, crates are a front rectangle with a sliver of side. Nothing feels like it is in the street. The player should feel they are RIDING the bull down a real street and that objects are real things standing ON the road, turned to face the rider, with volume (front, top, side). Not everything should face the camera as a flat billboard.

## 1. One projection for all props (3/4 rear-side view)
The camera sits behind-left of the rider and a little above, looking ahead. Use ONE oblique projection everywhere:
`screen_x = x * 0.88 - z * 0.47`, `screen_y = ground_y - z * 0.40 - height` where x = along the road (right = forward), z = across the lane (positive = far side, drawn higher and shifted LEFT), height up.
Consequences (see the diagram): every prop shows THREE faces: (a) the face that points at the oncoming rider (the left face), (b) the near long face, (c) the top. Use three tones: rider-facing face = lit mid tone, near face = darkest, top = lightest. Thick ink outline (2.5-3 css px) on every face edge plus a thin cream rim on obstacles so they pop on every palette.
Write a small helper (e.g. `drawBox`, `drawCylinder`, `drawSkewQuad` in a new `src/game/props3d.ts`) and use it for all props. Pre-render each prop type into a cached offscreen sprite once per size/DPR/palette (like the world tiles); never build paths per frame except for tiny animated parts (swinging parts, wick light).

## 2. Obstacles = hurdles that span the lane
- The lane has real depth (z from about -0.5 to +0.5 lane width). Ground obstacles are boxes whose LONG axis runs ACROSS the road, so the rider sees a long face pointing at them: red/white striped barricade (striped board on two legs with two amber lamps, lamps glow), concrete jersey barrier, row of cones across the lane, crate/pallet stack, fallen red candle, bear trap, bricks. They are thin in x (about 30-50 world px) and long in z, so jumping them is fair; height stays <= 46 world px so a jump clears them. Their collision stays a simple 2D rect (x extent and height); depth is visual only.
- Overhead hazards (duck) hang over the lane and also span it: traffic light on a span wire (signal heads seen 3/4 with visors, lit lamps), shop sign on a bracket (the sign plate is perpendicular to the road, turned toward the rider and skewed), crane hook + steel beam (beam across the lane), bunting/banner strung across the street (a diagonal line receding up-left), scaffold pipe, SELL banner, wrecking ball (sphere with proper shading, chain going up). Bottom edge clears a duck, hits stand/jump.
- Soft contact shadow under every prop, shaped to its footprint (parallelogram), not a round blob.
- Obstacles are drawn BEHIND the bull; coins stay in front of obstacles.

## 3. Street furniture = real objects, turned toward the rider
- Street signs: a black pole with TWO blades at 90 degrees: one readable (e.g. WALL ST) and one turned toward the rider and skewed (e.g. BROAD ST). Never a single flat plate facing the camera.
- Lamp posts with an arm reaching over the road toward the camera lane; warm glow cone at night. Fire hydrants and bollards as cylinders with elliptical tops and shading. Mailboxes, newspaper boxes, trash cans, benches, scaffolding as boxes with three faces. Cones and barrels as cylinders.
- Road details with depth: crosswalk zebra stripes as slanted parallelograms across the lane, manhole as an ellipse, painted arrows, tyre marks, drain grates, patches. Dashes of the centre line as thin parallelograms. Curbs with a visible vertical face and a top face.
- Near-sidewalk foreground props (lamp pole, bollards, sign poles) are drawn IN FRONT of the bull at ~1.2x speed, using the same projection, so they sweep across it.
- Far sidewalk: doors recessed with a visible reveal, awnings with underside and a side face, shop windows with a frame depth, stoop steps with a top face and a front face.

## 4. Camera, bull/bear size, buildings, obstacle visibility — ALREADY DONE by Claude (do NOT undo)
Reference: the owner's screen recording (road thin and low, huge buildings, minimal street dressing). Already in `main`:
- Bull is ~1/3 of the screen width (`BULL_MAX_W_FRAC` 0.335); the chase bear is drawn 1.7x (`bearScale`) so it looms; it cross-fades into the baked swipe/caught clips.
- Bull anchor X is 0.25 (portrait) for a longer runway; thin road (~7% height), far sidewalk ~3%, near sidewalk ~12.4%.
- Near buildings are 3 huge detailed facades per tile (bricks, ashlar stone, dentil cornices, lintels, sills, blinds, AC units, flower boxes, wall lamps, drain pipes) via `paintStreetNear` + `finishFacade`, painted at 1.32x scale. Dust environment buildings are taller too.
- Street dressing is minimal: per tile ONE far lamp, ONE far sign, a hydrant and a newsbox; only LOW props (bollard, hydrant) pass in front of the bull. Do not add tall foreground poles/lamps (they covered the bull).
- Cinematic film layer (`drawCinematic`): grade + light shafts + vignette, one drawImage.
- Obstacles: ground hurdles are drawn 1.22x larger than their hitbox, sit on a bright floor decal, and use saturated hazard colours (orange/white jersey, yellow crates, red/white barricade, red trap) so they never blend with road/sidewalk on any palette.
- Sprite sharpness: tier choice now requires the sheet to be >= 1.25x the needed device pixels, and canvas smoothing quality is 'high'.
Only adjust these if something is clearly broken; keep the look.

## 5. Remove the ring
The cream ring around the bull is already removed; do not add any ring/halo around the bull. Shield/magnet/charge effects may only appear while those power-ups are active.

## 6. Quality bar
Every prop must read at a glance on a phone: strong shapes, 3 clear tones, ink outlines. No prop is a flat front rectangle with a thin edge. Compare against the diagram and make it better with your own creativity (subtle gradients are fine inside cached sprites, never per frame). Test portrait 390x844, 320x568, 430x932, landscape 844x390 for all palettes (?env=street, day, night, storm, dawn, mud, dust) with `&skip=60` to see late obstacles.

## Report
Report only: builds? console errors? debug-panel numbers (tier, FPS, gate, pace)? what is done / not done.
