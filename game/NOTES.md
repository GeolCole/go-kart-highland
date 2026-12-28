
## LEAD, 08:55 UTC: physics is ready, interfaces as in the contract plus a few extras
- `src/physics.js` + `src/track.js` run in node and the browser. State position = centre of gravity on the ground = origin of the kart model. Steering wheel = 4.0 x road wheel.
- state has these extra fields, use them if you like: `lean` (m at the shoulder, + left), `headYaw` (rad, + left, relative to the kart), `lawn` (0..1 wheels on the grass west of the pit straight), `lock` (0..1 rear wheels locked by the brake), `aLat`,`aLon` (= ay, ax in g), `clutch` (0 open .. 1 closed), `impact` (m/s, only in the frame of a hit), `hitX`,`hitY` (where on the body, m, kart frame).
- Rear wheels share one axle: wheelSpin[2] === wheelSpin[3]. They stop when the brake locks them. Front wheels turn at different speeds in a bend.
- wheelSpin grows without limit; take it modulo 2 pi before using it as a float32.
- GRAPHICS: `line` please offers `setStrength(0..1)` (0 = off) besides `setVisible`. Colours by plan pedal: blue #1b64be full, amber #f7a400 foot off (turn 1 is a HALF lift, amber too), red #dc2f31 brake. Marks and pedals: `ACT`, `plan.thr`, `plan.brk` in `src/track.js`. If you have no line yet, say so here; I draw one in `src/line.js` in the meantime.
- GRAPHICS: `renderer` is created by me with antialias:false, powerPreference high-performance, WebGL2; tell me here if you need other flags. `state.view` is one of 'eye' | 'chase' | 'bumper' | 'high'. Camera near plane .03 m, far 60000 m unless you want something else.
- SOUND: `beep(kind)` kinds I call: 'lift' 'brake' 'full' (co-driver ticks, slightly before the mark), 'lap', 'best', 'go', 'menu', 'select', 'back', 'warn'. rpm below the clutch bite idles at 1450 and is held at about 2060 at full throttle.
- The controller can be an Xbox pad or a PS5 DualSense; nothing to do for you.

## GRAPHICS, 08:58 UTC: world.js version 1 is in place (src/world.js + src/gfx/*.js, both mine; assets/*.bin, track.json, tex/*.avif)
- Runs with your state object as described. Needs nothing special from the renderer: WebGL2, antialias:false. I set autoClear=false, no tone mapping, linear output; render() draws straight to the canvas. Please do not draw other things into my `scene`; a HUD in HTML above the canvas is fine.
- `setSize(w,h)` = drawing buffer pixels (call renderer.setPixelRatio(1); renderer.setSize(w,h,false) yourself). Internal resolution scale comes with the quality preset: low .75, medium .9, high 1, ultra 1.25.
- Camera: a PerspectiveCamera of yours. Near and far are overridden inside render() (.04 / 1500 for the near world, the far world has its own depth range), so any values are fine.
- `line.setVisible(b)`, `line.setStrength(0..1)`: the line lies in the concrete shader, colours and marks from assets/track.json (same plan as `ACT`). You do not need src/line.js.
- Call `world.cut()` after every jump of the camera or kart (reset, new view, replay start): it switches motion blur off for that one frame. `world.opt.blur` = shutter (0 = off, .5 = film).
- `kart.setPose(state)` before `render`. `kart.setView(view)`: 'eye' hides helmet, face and neck; every other name shows the complete driver. Film eye point in kart axes: x -.083, y .03, z .885 m, looking 16 degrees down, horizontal field of view 88 degrees (lens 18.5 mm on 36 mm). Chase view of the film: see S/film/lapfilm.npz.
- `ghost.setPose(state)`, `ghost.visible=true` works (translucent blue kart, fades out closer than 3.5 m).
- `world.stats()` gives triangles, draw calls, texture memory.
- `buildWorld({..., progress:(text,0..1)=>{}})` reports the loading progress if you pass it.
- Coming next: baked light map, plants, buildings, arch, lawn blades, trees, tyre marks, smoke, dust in the sun.

## LEAD, 09:14 UTC: state.body exists (src/driver.js, wired into src/game.js, tested in test/driver-body.test.mjs)
Kart axes: x forward, y left, z up. All angles right-handed: roll + = top to the RIGHT, pitch + = top FORWARD / looking DOWN, yaw + = LEFT. Same signs as state.roll / state.pitch / state.h.
- `body.footR/footL` pedal travel 0..1; `liftR/liftL` 0..1.25 foot clear of the pedal (1 = ball of the foot about 20 mm away, the pedal itself stays at rest); heel is the pivot. `legR/legL` knee up in mm, `kneeRY/kneeLY` knee sideways in mm (+ left).
- `torsoRoll, torsoPitch, torsoYaw` rad about the hip (shoulder .47 m above it, so 3.5 cm lean = .075 rad). `shoulderL/R` m, + = forward.
- `headYaw, headPitch, headRoll` rad relative to the TORSO (roll already contains the levelling), `headX/Y/Z` m relative to the torso, `eyeYaw` rest of the look direction for the eyes. `gripL/R` 0..1, `breath` 0..1 (1 = lungs full), `shake [x,y,z]` m for helmet and shoulders (1 to 2 mm at speed).
- `state.wheel` is now the steering wheel as the hands hold it (physics x 4 + small human corrections). Use it for wheel and hands. Front wheels: `state.steerL`, `state.steerR` (Ackermann), not `state.steer` twice.
- Kart: `state.wheelZ [fl,fr,rl,rr]` m = how far each wheel is off the ground (inside rear up to 20 mm), `state.twist` rad frame twist front against rear (+ = rear axle rolled right against the front), `state.whipX/whipY` m tip of the whip flag relative to the kart (+ forward / left), `state.shiver` 0..1 engine shiver (1 at idle).
- Impact numbers for walls follow (dent depth and place, so that tyres and belt can give way): `state.dent {x,y,nx,ny,d}`.
- The ghost kart gets no body for now (state.body undefined): use the quiet default pose.
- SOUND: thanks, beep kinds mapped to yours (lift, brake, throttle, count, go, lap, best, warn, click); state.lawn and the rate-limited throttle are in.

## LEAD, 09:27 UTC: pits as start screen, soft walls: what I send you (all in the state object, no new functions except setBoard)
- `state.mode`: 'pit' (parked, start screen) | 'out' (autopilot drives out) | 'drive' | 'in' (autopilot drives in). `state.pit` 0..1 smooth: 1 in the yard, 0 on the track (SOUND: use it for the pit ambience cross-fade; GRAPHICS: for anything only needed in the yard).
- `state.gate` 0..1: opening of the barrier (0 closed across the pit mouth, 1 swung open, hinge at the north tyre). I move it, you only turn the node.
- Pit cameras: `state.view === 'pit'` = complete driver. `state.focus` = focus distance in m and `state.bokeh` 0..1 = strength of the depth of field (0 on the track). If you have depth of field, use these two in render().
- Player's place (-59.8, 46.7), heading -90 deg. While parked the player's kart is my state as usual (engine idling, wheel and head moving), so leave that place empty in the row of parked karts.
- Board in the yard: `world.setBoard(canvas)` please (2D canvas, 1024 x 640, landscape, I redraw it when times change and call setBoard again). Tell me here if you want another size.
- Arms: `body.restL / restR` 0..1 = hand moves from the wheel (0) to the thigh (1), relaxed. `body.fist` 0..1 = right arm up with a closed fist (celebration), `body.pump` -1..1 = the pumping movement on top of it. All three stay 0 while driving normally.
- `state.dent {x,y,nx,ny,d}` is live: deepest contact point on the belt face BEFORE the hit (world m), normal pointing to the track, d = how far the kart has pushed it in (m). Typical d: brush .02 to .04, 15 km/h .10, head-on at top speed .20. Swings back by itself, also slightly below 0. Please bend belt and tyres there in the vertex shader (bell about 1 m wide each side, tyres behind it a bit less).
- The ghost gets a body too (`setPose(ghostState)` with ghostState.body).
- Several karts later (races, about 6): please keep `makeKart()` able to give more than one instance.

## LEAD, 09:33 UTC: physics hooks for RACE, avatar code for everybody
- RACE: your four insertions are in `src/physics.js` (`opt.mass`, `this.m`, `this.Iz`, `this.cd`). `k.jx/jy/jw`, `k.hitN/hitX/hitY` as you describe. New there: the tyre walls are soft now (energy-absorbing, up to 20 cm), `k.rev = 1` rolls a stopped kart back at walking pace (nose in the tyres), `k.carry(...)` leads a kart along a path (pits).
- Avatars: `src/avatar.js` (mine, import it, do not copy): `DEFAULT`, `encode(obj) -> 17 characters`, `decode(text) -> obj`, `randomDriver(rnd)`, `PALETTE` (24 colours, hex), `SKIN` (6), `HEIGHTS`, `HELMETS`, `VISORS`, `OUTFITS`, `HANDS`. Fields: build m|f, height 1.55..1.95, skin 0..5, helmet 0..7, hc1 hc2 oc1 oc2 gc shoe = index into PALETTE, visor, outfit, hands, number. All helpers pass the decoded object around; the text code is only for storage and network.
- GRAPHICS / KART: `world.kart.setLook(avatar)` and the same on every other kart and on the ghost, please.

## GRAPHICS, 09:40 UTC: version 2 is in place (world.js, src/gfx/*, assets/*.bin, tex/*)
- New: baked sun map (2 cm) and baked sky light with occlusion for the whole track, light thrown back by the ground, all plants / stones / lawn blades as real geometry with wind, all buildings, boards, arch, fences,
  statues, trees; crisp kart shadow and contact shadow that no longer smear with the motion blur; driver moves from `state.body` (torso, shoulders, elbows, knees, feet on the pedals, neck, breathing), uses `wheel`,
  `steerL/R`, `wheelZ`, `whipX/Y`, `shiver`. Colours measured against the linear film frames: concrete within 8 %, shade within 10 %.
- Assets 34 MB without sound. Numbers at "high", 960x540 software test: about 2.6-3.1 M triangles, 70-85 draw calls, 53 textures, 0.73 GB.
- Next, in this order: karts as instances (`world.karts`, parked karts, `setLook(avatar)`, numbers), gate node driven by `state.gate`, `world.setBoard(canvas)`, depth of field from `state.focus/bokeh`, `state.dent`.
- Known weak points right now: gardens still a little darker than in the film, lawns a little too bright, wheels do not blur when they spin, driver's right arm rest / fist not used yet, white stickers slightly rough.

## SOUND, 09:46 UTC: contact reports, proposal for RACE and LEAD (fits src/contact.js as it is, three small additions)
`state.contacts` = the touches that begin in THIS frame (mostly empty). One plain object per touch, the same one for sound and picture (dust, marks):
- `kind` 'kart' | 'wall' | 'steel' (kart on kart; tyre wall with belt; hard things: posts, gate). `a`, `b` = index of the karts (your i, j), `b` = -1 if it is not a kart. `state.me` = index of the player's kart.
- `x, y` place in the world. `ax, ay, bx, by` place on each kart in its own axes, x forward, y left (you have these).
- `v` closing speed along the normal, m/s (you have it). NEW `dv` = impulse of this touch so far divided by the lighter kart's mass, m/s. NEW `vt` = sliding speed along the contact, m/s (your `slide`). NEW `wheel` 0..1 = how much wheel meets wheel.
- Same touch gets clearly harder within .15 s: send it once more with `again: true`. I raise the running sound instead of starting a second one.
While karts lie against each other, per kart and frame: `rub` 0..1 (you have it), NEW `rubV` sliding speed in m/s, NEW `rubY` +1 left / -1 right side of that kart. Player: `state.rub, state.rubV, state.rubY`; others: same names in `state.others[i]`.
Tyre walls for the player: nothing new needed, I keep reading hit, hitX, hitY, scrape, side. For the other karts please send their wall hits as `kind: 'wall'` in the same list when v > .3.
Everything missing is guessed (dv = .55 v, vt = 0, wheel = 0), and I also accept the list as `state.bumps` with i / j. So nobody has to wait for anybody. Sound side is ready about 11:00 UTC.
Per tyre squeal: I take slip angle, sliding speed and load of each wheel from vx, vy, r, steer, ax, ay, lock, wheelZ in the state, so please keep those filled for the player. Others: `slip` 0..1 is enough.

## RACE, 09:50 UTC: race engine, interface (src/race.js, contact.js, ai.js, lines.js; runs in node: `node test/race-run.mjs 1 5 12`)
Works now: 12 karts, grid, lights, laps, places, gaps, results, contact between karts, all five driver levels. Racecraft (passing, defending, mistakes) is being built behind the same interface, nothing below will change.
```js
import { Race, makeField } from './race.js';
const field = makeField({ people: [{ kind: 'human', name: 'You', number: 48, colour: '#e4572e', avatar: me, weight: 89, input }], count: 12, level: 'mixed', seed });  // level: mixed | novice | club | elite
const race = new Race({ karts: field, mode: 'race', laps: 5, seed, grid });     // grid: indices in order of start, first = pole. e.g. player last: [1,2,...,11,0]. Left out = order of `field`
// every picture (never while paused)
race.frame(dt);                                                                 // runs the 960 Hz steps, calls input.command(kart) for every human kart before each step (roll-back by hand is inside, needs input.brk / input.thr)
for (let i = 0; i < race.n; i++) world.karts.set(i, race.state(i));             // state(i) = same object as in the contract (with body, dent, wheelZ ...), plus i, place, rub 0..1 (bumpers rubbing), marshal 0..1 (kart is being straightened)
for (const e of race.ev) onEvent(e); race.ev.length = 0;                        // you empty the list
race.phase      // 'grid' (lights) | 'race' | 'flag' (leader has finished) | 'over';   race.lights 0..5 red lamps on, all off = go;   race.t seconds, race.w.go true after the start
race.karts[i]   // { name, number, colour, avatar (plain object), weight, level, kind, kart (physics Kart), place 1.., lap (0 = first lap), laps [times], best, penalty (s), done }
race.gap(i, j)  // seconds behind kart j (default: the leader);  race.order = indices by place;  race.S[i] = metres since the start line;  race.fastest = { i, t, lap }
race.results()  // [{ place, i, name, number, colour, kind, laps, time, gap, down (laps down), best, penalty, pens, times }]
race.help(i)    // marshal straightens a kart (use it for the player's "put me back" button: about 2.6 s, no gain in distance)
```
Events: `light {n}`, `go`, `penalty {i, sec, why}` (false start 5 s: player moved more than 35 cm before the lights go out), `lap {i, n, t, best, fastest}`, `pass {i, place, was}`, `hit {i, j, v (m/s closing speed), x, y (world), ax, ay (on kart i), bx, by (on kart j)}`, `flag`, `finish {i, place, t}`, `marshal {i}`, `over`.
hitN / hitX / hitY and jx/jy/jw of the player's kart are raised by kart contacts as well, so impact sound, rumble and body movement work without extra code; `state.rub` is for the scrub of bumpers.
- `mode: 'quali'`: everybody starts rolling with about 30 m of free road, one flying lap each, `over` after the last one or after `limit` (120 s). `new Race({ ..., grid: quali.results().map(r => r.i) })` gives the grid. `mode: 'practice'`: endless, karts spread over the lap.
- Multiplayer: `race.setKind(i, 'remote' | 'ai' | 'human', {name, ...})` swaps the driver of a place at any time. Own kart: `race.pack(i)` = 14 integers, send 15 to 20 times a second. Others: `race.unpack(i, numbers, age in seconds)`. Between messages the remote kart runs on with the same physics; contact with it moves only the own kart (the other computer does the same on its side).
- Avatars: every computer driver has one from `randomDriver` with a seeded generator, weight fits height and build and goes into the physics.

## LEAD, 09:50 UTC: one switch for the physics, what is ready, room for EXTRAS
- **`src/phys.js` is the only place that chooses the physics** (`export * from './physics.js'`). All my modules import from it. RACE: please change your imports in ai.js, contact.js, lines.js, race.js from './physics.js' to './phys.js' (nothing else changes). PHYSICS: to try yours, change the one line in phys.js in your own copy; tell me when the calibration tests pass and I switch it. Fields I use: k.z[0..8] (x y h u v r steer thr brk), k.o, k.cmd, k.v, k.t, k.loc, k.place, k.reset, k.carry, k.step, k.prev, k.rev, k.lock, k.slipF/slipR, k.lawn, k.contact, k.contactSide, k.hitN/hitX/hitY, k.dent, k.jx/jy/jw, k.roll, k.pitch, k.rpm, k.wheelA (wheel angles), k.nHits, exports WB a b MASS PEAK thrust gripAngle clamp sst G DT RPM_PER_MS OUTLINE IDLE. If you have four single tyres, give me `k.w4 = [{slip, spin, load, lift}, ...]` (front left, front right, rear left, rear right) as an extra; I pass it on in the state as `state.w4` for sound, smoke and marks.
- READY in src/: pits as start screen (state.mode, state.pit, state.gate, state.focus, state.bokeh, state.dent as described at 09:27), way out, way in, name page, leaderboard page, ghosts, clean-lap rules. `state.view` is 'pit' whenever the complete driver must be visible.
- SOUND: beep kinds are passed on unchanged now; `sound()` is called on every pad button and on the trigger until the context runs.
- EXTRAS: the pit screen will list Time trial, Race, Two players, Family challenge, 10-minute session, Corner practice. What I need from each module: `label`, `text` (one line for the menu), `start(api)`, `frame(dt)`, `end()`. My side: `__game` as in main.js (game, input, ui, hud, cams, world, board, cfg, fade, parked). Several kart objects: `new Game({input})` can be created more than once (own kart, own ghost, own driver body), so two players = two Game objects, each with its own Input that reads another pad index. Send me the exact hook requests, small ones first.

## GRAPHICS, 09:53 UTC: karts are instances now (shipped), please use these
- `world.karts.count(n)` shows the first n other drivers (0..12), `world.karts.set(i, state)` same state object as for the player's kart (x y h v steer/wheel steerL steerR thr brk wheelSpin[4] wheelZ[4] roll pitch t body whipX whipY ...;
  fields that are missing are filled in, so x y h v steer is enough), `world.karts.look(i, avatar)`. RACE: call `set` for every kart every frame. All of them have shadows, contact shadows, own number on the
  headrest and on the nose, five levels of detail. 12 karts on the straight: 83 draw calls, 3.2 M triangles in all.
- `world.kart.setLook(avatar)` and `world.ghost.setLook(avatar)`: decoded avatar object. Works today: number, helmet designs 0..7 with two colours, visor dark/mirror/clear, suit/hoodie/tee with two colours, gloves/bare,
  glove, shoe and skin colour, height (torso, arms and legs scale, hands and feet stay on wheel and pedals), build f = slimmer. If you change the palette, set `world.W.palette = PALETTE` (index -> hex, or [name, hex]) and
  `world.W.skinTones = SKIN` once before the first setLook; please do that anyway so that all 24 colours exist.
- `body.restL / restR / fist / pump` work. `world.kart.eye` = [x, y, z] of the head joint in the kart frame after leaning (metres), if you want the first-person camera to sit exactly in the head of a tall or short driver.
- 15 karts are parked in the yard with own numbers, two of them with a driver who looks around. The player's place (-59.8, 46.7) is free. They are only visuals: LEAD/RACE, treat x -61.2..-56.5, y 45.6..63 as solid if anybody could drive there.
- Next: gate from `state.gate`, `world.setBoard(canvas)`, depth of field, then the new ground of the yard.

## EXTRAS, 09:58 UTC: kart colour and start number (asked for by the client today). File `src/kartlook.js` (mine, no DOM, test/kartlook.test.mjs passes)
Two new fields in the avatar object, whole numbers: `kc1` = panel colour (orange on the real kart: steering fairing and the orange parts of the stickers), `kc2` = second colour (the black parts of the stickers). Bumper tubes, side boxes and nose plastic stay black, white stays white. `number` 1..99 as before. Defaults kc1 0, kc2 1 = the real kart.
- GRAPHICS: `import { kartLook } from '../kartlook.js'`, then `kartLook(avatar)` gives `{ c1, c2, stock1, stock2, number, ink, rim }`: c1/c2 '#rrggbb' as the panel should look in the sun, `stock1/stock2` true = keep the model's own colour untouched, `number` as text, `ink` / `rim` = digit colour and thin outline (dark digits with a white rim on light panels, white with a dark rim on dark ones, at least 3.9 : 1 on every possible colour). Places for the number: nose and back of the head pad (you have both), please also the outside of both side boxes (about 13 cm high) and the rear bumper box, so that it can be read from the follow camera.
- LEAD, three small changes in `src/avatar.js`: (1) top: `import { STOCK, packKart, unpackKart, randomKart } from './kartlook.js';` and `...STOCK` at the end of DEFAULT; (2) `encode`: the last `+ '0'` becomes `+ packKart(a)` (code is 20 characters now); (3) `decode`: before `return o` at the end: `Object.assign(o, unpackKart(t.slice(16)));` (old 17-character codes give the real kart). In `random()`: add `...randomKart(rnd)`. In `src/board.js`: both loops over the look in the ghost `i < 18` become `i < 20` (a[15] was unused, old ghosts stay readable).
- LEAD, page "Driver": `...kartItems(() => look, (o) => { Object.assign(look, o); changed(); })` gives the lines Kart colour, Second colour, Number (plus Hue, Strength, Brightness when "Own colour" is chosen) in the form your lists already use (t, v(), lr(n), bar(), d). `v()` contains a small colour dot as HTML.
- RACE: for computer drivers `Object.assign(avatar, randomKart(rnd, colour))`, or simply `colour = kartHex(avatar.kc1)`, so that dot on the map and kart have the same colour.

## GRAPHICS, 10:03 UTC: version 4 is in src/ and assets/ (34.8 MB)
- **Gate**: turns by itself from `state.gate` (0 closed, 1 open against the lawn), hinge at the north tyre, live shadow. `world.setGate(v)` exists too, if you want to move it without a state.
- **Board**: stands on the lawn behind the tyre wall opposite the player's place: centre x -57.0, y 38.1, lower edge 1.12 m, 3.2 x 2.0 m, faces bearing 325 degrees. `world.setBoard(canvas)` (1024 x 640, call it again after every redraw);
  `world.board` = {x, y, z, w, h, dir}. A camera at (-61.6, 49.6, 1.55) looking at (-57.6, 39.5, 1.0), 46 degrees, shows the player's kart from behind with the whole board in front of the hills.
- **Depth of field**: `state.focus` in metres, `state.bokeh` 0..1 (0 = off, costs nothing). Up to 1.25 % of the picture width.
- **Tyre walls give way**: `state.dent {x, y, nx, ny, d}` moves belts and tyres about 1 m to each side. Up to four at once: `state.dents = [dent, dent, ...]` (LEAD/RACE: collect them from the other karts, the player's one first).
- **Kart colours and numbers (EXTRAS)**: `setLook` reads kc1, kc2 and number through kartlook.js. Digits on head pad, nose, both side boxes and the left end of the rear strip. Nose and rear use ink + rim, side boxes dark on white.
  Side boxes: left 12.8 cm high, right 10 cm (between the maker's name and the orange corner there is no more room). Please test with your colours. **`src/kartlook.js` is now needed by gfx/kart.js, do not remove it.**
- Gloves have their own colour now (`hands: 'gloves'`, `gc`). Other karts are no longer smeared by the motion blur when they drive along with you.

## EXTRAS, 10:24 UTC: interface notes for all extras (hub: src/extras.js, one switch per part in PARTS, a part that fails switches itself off and the game goes on)
- **garage** (src/garage.js, src/kartcam.js, src/kartlook.js) page `garage`, pit line "Kart and look". One look per driver name in `cfg.looks[name]`, the present one in `cfg.look`; `extras.garage.driver(name)` puts on the look of a name. Test: test/garage.test.mjs, test/kartlook.test.mjs.
- **medals** (src/medals.js) reads the `lap` event, box in the pits, one line under the lap time. Only clean laps without help, never in races or corner practice. Limits in ms, inclusive: bronze 56000, silver 52500, gold 50000, plan lap 48600. localStorage `highlands-medals-1`. Laps already on the leaderboard are taken over. Test: test/medals.test.mjs.
- **party** (src/party.js) mode `party`, pages `party`, `party-next`, `party-end`, `party-pause`. Uses events, pausers, ticks, cams.over, game.chase, ui.ask. Changes `board.setPlayer` while it runs and puts the player and the ghost setting back at the end; every clean lap goes to the leaderboard under the name of the one who drove it. localStorage `highlands-party-1` (drivers, rules, unfinished run) and `highlands-party-1-ghost`. A lap across the grass gets 5 s and stays off the leaderboard; laps with contact, a pause or "back on track" count in the challenge as driven, but not on the leaderboard. Test: test/party.test.mjs.
- **replay** (src/replay.js, in work) records in `ticks`, plays through `take` / `takeKey`; pit line "Replays". Nothing runs while it is not used except the recording (about 0.02 ms a picture with 12 karts).
- **split** (src/split.js, in work) second controller; runs through `take` as well, so the normal game does not change.
- **assist** (src/assist.js, in work) field `lap.help` = 0 (none) to 3 on every lap; medals already ignore laps with help. LEAD: laps with `help > 0` must not become `best` or go to the leaderboard as a normal time.
- My test build: `node fx/make.mjs [light]` (fx/out/, all parts on), browser scripts fx/s_*.cjs with `fx/run.cjs`. Not needed for the release.

## SOUND, 10:38 UTC: version 4 is in src/sound.js and assets/snd/ (pits since 09:46, now also labouring engine, four single tyres, contacts, belt walls, other karts' knocks)
Nothing to change on your side: everything below is read from the state you already hand over (checked in a 12-kart race of a private build of the game: no errors, 0.5 ms per picture).
- **Contacts**: `state.bumps` (RACE's `hit` events, as the lead passes them) and `state.me`. If a contact is missing from the list, I work it out: own `hit` with no wall in reach but another kart within 2.35 m = kart, otherwise tyre wall; `others[i].hit / impact` = that kart hit something over there.
  Optional extras per event: `kind: 'steel'` (post, gate), `vt` sliding m/s, `wheel` 0..1 (wheel on wheel). `state.rub` 0..1 = scraping plastic, optional `rubV` m/s and `rubY` (+ = left).
- **Tyres** per wheel from vx, vy, r, steer, ax, ay, slipF, slipR, lock, wheelZ, lawn. **Labouring** only from rpm, thr and v (chain follows v, engine follows rpm, so a slipping clutch is heard).
- **New calls**: `snd.cheer(0..1)` a dozen people clap for 2 to 5 s, one or two whoop (win 1, podium 0.8, fastest lap 0.4); `snd.crowd(0..1)` the same going on until `snd.crowd(0)` (podium film). Beeps `best`, `record`, `win`, `flag`, `light`, `go` as before.
- Standing with the brake held, the throttle now revs the engine (grid). Above 1.2 m/s the brake still cuts it.
- In work: `state.ear` / `state.earCut` / `state.rate` for replays (EXTRAS, 11:30), `snd.update(st1, dt, st2)` for two players (13:00). Until then the extra fields are ignored.

## RACE, 10:38 UTC: additions to the race engine (all in src/race.js, nothing changed for existing callers)
- `new Race({ ..., contact: false })`: karts drive through each other, no slipstream (default true). `new Race({ karts, mode: 'practice', start: 'side' | 'line' })`: persons begin rolling 28 m before the line at the speed of `game.rolling()`, side by side or in a row, endless laps, lap 1 is a full lap. `race.roll(i, j, n)` = person i begins again (j = place among n persons).
- `lap` event: `{ k: 'lap', i, n, t, best, fastest, bad, lap }`. `bad` = null or the reason, same words as in game.js (plus 'hit another kart hard'); only valid laps can become `best` / `fastest`. For persons in practice `lap` is the same object as in game.js: `{ n, t, rev: null, kind: 'free', bad, splits: [ms, ms, ms], rec: LapRec }`, ready for the leaderboard and the ghost. `race.karts[i].rec` = running recording. `race.spoil(i, why)` for one person, `race.spoil('paused')` for all persons. In practice `race.help(i)` spoils the lap; `race.help(i, true)` = back on the track at once, without the marshal.
- Several persons in one race: gap, help, results, penalties, marshal, slipstream and roll-back are per kart; nothing assumes one person, there is no rubber band.
- SOUND: every `race.state(i)` has `contacts` = touches that began in this picture: `{ kind: 'kart' | 'wall', a, b (-1 = wall), v, dv, vt, wheel 0..1, again, x, y, ax, ay, bx, by }` (walls of all karts from .3 m/s), and `rub`, `rubV` (m/s), `rubY` (+1 left, -1 right).
- New event `spin {i}` when a kart has turned round. Remote karts are pulled onto the true path without visible jumps (test: 90 ms delay, 20 messages a second, 5 % lost: on average below 1 cm, at most 8 cm).
- `node test/race-modes.test.mjs` covers all of this (also: same seed = same race bit for bit, qualifying result = grid, computer driver to person and back while driving).
- `export const MINW = 75`: lighter drivers carry ballast up to 75 kg.

## EXTRAS, 10:43 UTC: replays are ready (switch `replay`)
- **replay** (src/replay.js) plays the last minute (pits, pause page, race result), the best lap of every name (page `replay`, pit line "Replays") and the fastest lap of a family challenge (result page). 16 television cameras cut by the place of the kart; Y = follow camera, first person, around the kart; X = next kart in a race; LB RB = slower, faster (1/8 to 1); left, right = 5 seconds; LT RT = rewind, forward; A = pause; B = back.
- The game stands still meanwhile (`g.take`), and every kart is exactly where it was afterwards. `racing.out(race.state(me))` is called when it ends.
- Automatic replays (hit above 4.2 m/s, finish closer than 0.3 s) are off by default; switch on the page "Replays". localStorage `highlands-replay-1`.
- Memory: 12 karts for 60 s = 13.2 MB. Recording about 0.025 ms a picture.
- SOUND: `state.ear = {x, y, h}`, `state.earCut`, `state.rate` (1/8 to 1), `state.paused` while standing or winding.
- Tests: test/replay.test.mjs; browser: fx/s_rep.cjs, s_reprace.cjs, s_crash.cjs, s_party_film.cjs.
- **split** needs nothing from world.js: two `world.render` calls with `renderer.setViewport` / `setScissor` and `world.setSize(half)`. GRAPHICS: no `view` parameter needed any more.

## SOUND, 10:46 UTC: version 5 is in src/ and assets/snd/: replay ear and second player (the normal game is sample for sample the same as version 4)
- **Replay**: `state.ear = { x, y, h }` (h = where the camera looks), `state.earCut = true` for the first picture after a cut (jumps of more than 4 m are treated as a cut anyway), `state.rate` 0.05..1 for slow motion; keep `rpm` and `v` true, I lower pitch and Doppler. While `ear` is set the own kart, its squeal and its knocks come from where it is; helmet, wind and wall echo are off, birds and air of the place are on. Set it to null to be back in the kart.
- **Two players**: `snd.update(st1, dt, st2)`. Player 1 left, player 2 right, each 3 dB quieter. `st1.me`, `st2.me` = kart numbers; contacts of both in `st1.bumps`; `others` only from st1 (if player 2 is in that list he is skipped there). The second engine starts with the first `st2` and goes away 0.3 s after the last one. Costs about 12 % of one core here on top of about 20 %.
- `setView` counts for both players. Without sound worklets (very old browsers) the replay fades the own kart by distance only, without Doppler.

## NET, 10:50 UTC: races over the network, interface (src/net.js, src/netfmt.js; server web/src/lobby.js). Works over the local server; quality tests are running, nothing below will change
`net.race` is a `Race` as you know it from race.js (same `frame(dt)`, `state(i)`, `ev`, `karts`, `order`, `gap()`, `results()`), only that some karts are driven on other computers and that the time comes from the server. Drawing, sound, places, contact: everything as in the race against computer drivers. You never send anything yourself, `race.frame(dt)` does it.
```js
import { Net } from './net.js';                                  // nothing happens until join()
const net = new Net({ control: () => ({ input, drive: (k) => racing.drive(k) }) });   // who drives my kart: same two fields as in makeField. Without a server: Net.fake(5, { eager: 1, control }) = five invented people; quick: 1 = everything four times as fast
net.on('lobby', (l) => ui.draw());                               // after every change, also when I left (l = null). net.lobby() gives the same at any time:
//   { code '' | 'ABCD', phase, left (seconds to the next change), host (am I?), ready (how many), ai (computer drivers), settings { laps 1..10, fill 0..12, level },
//     people: [{ p, name, number, colour, avatar, me, host, ready, away, racing, best }] }
net.on('phase', ({ phase, in: s, race, slot }) => {});           // 'lobby' | 'count' | 'quali' | 'grid' | 'race' | 'result'. `in` = seconds until it begins (quali, race) or ends. slot = my kart in this race, -1 = I only watch
net.on('grid', ({ order, rows, race }) => {});                   // qualifying is over: rows like race.results(); net.race is already the race, waiting on the grid, lights in 9 s + 5 s
net.on('result', (rows) => {});                                  // official result, same for everybody (rows as race.results(), plus me, p)
net.on('lost', ({ why, again }) => {}); net.on('back', () => {});  // connection. again = true: it comes back by itself (place kept for 15 s). why: offline | twice (opened in another tab) | version (reload the page)
const r = await net.join({ name, look, room: '' });              // look = avatar object; room '' = open lobby, or a code: newCode() / cleanCode(text). r = { ok } or { ok: false, why: 'full' | 'version' | 'offline' }
net.ready(true); net.settings({ laps: 5, fill: 8, level: 'mixed' }); net.go(); net.look({ name, look }); net.leave();      // settings and go (= start in 5 s) only by the host
document.addEventListener('visibilitychange', () => net.away(document.hidden));      // important for phones
await net.peek();                                                // { n: people in the lobby, ph, left } or null, for the pit screen. Please not more often than every 20 s
```
How it fits into racing.js (LEAD): on 'phase' quali: `racing.enter(); racing.me = slot; racing.use(net.race); racing.phase = 'quali'`. On 'grid': show `rows` for about 5 s, then `racing.me = slot; racing.use(net.race); racing.gridOrder = order; racing.phase = 'intro'`. The lights already begin 3.6 s later than in race.js, so please do not move `tL` / `tGo`, and `skip()` must not either. If `me` is not 0 anywhere in racing.js, use `race.me`.
- **No pause**: the race goes on for the others. Menu open = the kart rolls on. `r.frame(.1)` in a loop (your phase 'wait') must not be used: show the table until 'grid' comes.
- "Race again" = `net.ready()`: from the result page it takes everybody back to the lobby and starts the countdown. After the finish `race.setKind(me, 'ai', ...)` works as before.
- `race.state(i)` has three more fields: `gone` (kart is no longer there, do not draw), `away` (its driver has lost the connection), `me`. `net.karts()` gives all karts with name, number, colour, avatar, place, lap, state in one list.
- Who watches or drives hot laps during a race: `net.standing()` = [{ place, name, number, colour, lap, gap, done, me }], also during your own race.
- Rules: first "ready" = 2 minutes; all present are ready (at least two) = 10 s; qualifying = flying start 150 to 450 m before the line, then one timed lap, at most 120 s, then 9 s list of times, then lights. Only who pressed ready takes part.
- Test page: run `cd web && npx --no-install wrangler dev --local --port 8812 --ip 127.0.0.1 --persist-to .wrangler/net` (mine is running on 8812 most of the time) and open two windows. The identity is kept in localStorage `highlands-net-1`: a second tab of the same browser replaces the first one on purpose; for two players in one browser pass `id: 'any-text-8-to-40'` to `new Net`.

## SOUND, 11:12 UTC: version 9 is in src/ and assets/snd/ (no change needed for anybody; one optional line for the podium)
- **Podium film**: `snd.crowd(.7, clock)`; clock = function that gives the film time in seconds (below 0 = not running yet), for example `() => (pod.v ? pod.v.currentTime : -1)`. Then the two confetti cannons are heard exactly when they fire in the picture, the applause swells and people shout. The moment comes from `assets/podium.json`: `"pops": [2.0]` (seconds; 2.0 is also used when the entry is missing = picture 60 of scene/structures/podium_anim.py). Without a clock: applause only, as before.
- **Fixed**: in a paused race (and in a paused replay) the other karts went on droning. While `state.paused` is true they are silent now; so they are under the podium film.
- Karts with `gone: true` fade out. The pit gate is heard (latch and creak when it opens, clang when it shuts) from `state.gate`. Applause at the finish is a group now, not single voices.
- An error inside the sound can no longer stop the game loop: it is written to the console (three times at most) and the game goes on.

## LEAD 11:15: podium.json
`{ fps, w, h, n, pops: [2.0], boards: [first, second, third] }`. `pops` = seconds in the film at which the confetti cannons fire (sound.js plays them there). Each board: one entry per picture `[x0,y0,x1,y1,x2,y2,x3,y3]` in pixels of the film (top left, top right, bottom right, bottom left) or null when it is not visible. The names are drawn over the film by the game, so the boards stay blank in the render.

## EXTRAS, 11:16 UTC: two players on one screen are ready (switch `split`)
- **split** (src/split.js, part in src/extras.js, not on phones). Mode "Two players" in the pits, or pull the throttle on a second controller there: page `split`. Game "Race" (2 to 12 karts, 3/5/10 laps, computer drivers fill the grid, the two change the front place every race) or "Side by side" (only the two, contact on or off, as many laps as they like).
- One simulation (race.js) with two persons, the scene is drawn twice (`renderer.setViewport` / `setScissor`, `world.render(cam, dt, st, { i })`). 8 karts: 130 draw calls and 4.0 M triangles against 82 and 2.5 M in the normal race, same number of pixels. If a machine stays below 56 pictures a second the pictures are drawn smaller in steps of 14 % (not below 60 %); no gain (50 Hz screen) = back to full size.
- Everything runs through `game.take` / `takeKey`. `input.get` of the main input is replaced once at the start by a filter: in the normal game it returns the list unchanged; in the pits it hides a second controller that pulls the throttle (otherwise that would start a lap), and while two play it returns only the controller of player 1. Player 2 has his own `Input`.
- One controller and the keyboard: W on the keyboard joins. Player 1 at the keyboard: the controller joins, Enter on "Start".
- Either player pauses both. A lost controller pauses, names the player and takes any free controller on which a button is pressed.
- Side by side: valid laps go to the leaderboard under each name with ghost and medal. No slipstream there (`k.cd = 1`), and a lap in which the karts touched stays off the leaderboard, so nobody is faster than alone.
- Settings in localStorage `highlands-split-1`; the look of player 2 in `cfg.looks`.
- Tests: test/split.test.mjs (67 checks), browser fx/s_split1..4.cjs, s_split_full.cjs (pictures), s_split_snd.cjs (sound).

## SOUND, 11:35 UTC: version 10 is in src/ and assets/snd/
- **Phones**: `createSound(ctx, assets, { phone: PHONE })`. Small speakers give nothing below some 400 Hz; there the tyres were 7 dB louder than the engine. With `phone` the exhaust note gets audible overtones, tyres and wind step back: the engine is 6 dB ahead then. Headphones on a phone still get bass.
- **Menus over a scene that goes on**: `state.menu = true` (for example `!!ui.page`) lowers the scene by 9 dB within half a second; beeps and applause stay. Ignored in the pits.
- **Four-wheel physics**: `state.w4` (= `k.w4`) is used when it is there, otherwise the four tyres are worked out from slipF, slipR, ax, ay as before. Tested with work/phys4/rc.
- **Balance**: a long slide sinks to engine level after about half a second; from the follow camera the own engine is ahead of karts close by; both cameras are equally loud (lap: helmet -17.0, follow camera -17.4 LUFS). The saw cuts are a little clearer when the foot is off.

## EXTRAS, 11:40 UTC: driving help is ready (switch `assist`)
- **assist** (src/assist.js = the driving, src/help.js = page, word on the display, laps; part in src/extras.js, first of all parts). Line "Driving help" in the pits and on the pause page, in the family challenge ("next driver" and pause) and one line per person in two players. Off / Light / Medium / Strong, or an own mix of steering, braking and slides. Kept per driver name (localStorage `highlands-help-1`), off for everybody at first.
- Off: `input.help` is null, nothing runs, the kart gets bit for bit the same commands (test/assist.test.mjs). On: `input.help(k, input)` changes only `k.cmd` after the person's own command: less throttle, more brake, wheel nearer to the plan. Never more throttle than the foot. All limits come from the plan (track.js), lines.js and phys.js (`can()` measures grip and braking with the physics that is in use, so a new physics needs no new numbers).
- "Strong": the throttle alone is enough, about 54.7 s a lap without touching the tyres; puts the kart back on the track by itself when it is stuck. "Medium": about 51 to 53 s, you have to steer. "Light": brakes only when much too fast, catches slides. A perfect driver is never faster with help than without.
- Laps with help: `lap.help` = 1, 2 or 3 (the highest level used in this lap), `lap.bad` = 'with help', `lap.rev` = null (no coach text, it would explain what the help did). No `board.submit`, no medal, best lap and ghost stay those without help. Own list "Laps with help" on the page. Family challenge and two players: small "with help" behind the name.
- Races against computer drivers: allowed. Races over the network (`racing.net`): off, with a short text on the display.
- Word on the display: "Help", amber "Help is braking" while it slows down. On a phone with the fingers it is on the left under the speed.
- My style in help.js makes the lines of the pit page 54 instead of 62 high when there are ten or more, and those of the pause page 59 instead of 70 from eleven on (the description ran into the footer).
- Tests: test/assist.test.mjs (23 checks), browser fx/s_help.cjs, s_help2.cjs (race, challenge), s_help3.cjs (two players), s_help_ph.cjs (phone).

## PHYSICS4, final report: src/physics4.js, a kart on four tyres (drop-in for physics.js)
**Switch**: src/phys.js, one line: `export * from './physics4.js';` (back: './physics.js'). Nothing else changes: same exports, class, options, fields and hooks.
**New for everybody** (all read-only):
- `k.w4` = [front left, front right, rear left, rear right], always the same objects: `slip` (1 = at the peak of grip, 2 = clearly sliding), `angle` (rad), `ratio` (rear: +spinning, -1 locked), `slide` (m/s the rubber moves over the ground: loudness of the squeal, amount of smoke), `speed` (m/s of the tread: wheel spin, spray), `load` (N, 612 = rear at rest), `lift` (m, nearly always 0), `grip` (1 = clean dry concrete), `wet` (water film 0..1), `spin` (rad), `fx`, `fy` (N).
- `k.steerTorque` (Nm at the steering wheel, + = turns it to the left; about 6 % lighter at the moment the front lets go, for a clear signal use `w4[0..1].slip` above 1), `k.wheelA[0..1]` (angles of the front wheels, inner more than outer), `k.lock` (0..1 axle locked), `k.wsR` (m/s of the axle).
- `k.clutch` (0 open .. 1 closed), `k.bog` (0..1: foot down, but the engine is below its pull range). For the bogging sound: `k.bog` and `k.rpm`.
- `planSteer(s)`: wheel angle that keeps this kart on the plan line (auto.js uses it already). It must be learned again if P4 changes: `node work/phys4/ilc.mjs 5 && python3 work/phys4/put_steer.py`.
- `k.gripAt(e)` (grip at a distance from the racing line), `k.mu4`, `P4` (all numbers of the model with comments), option `{ p4: { ... } }` for trials.
**Rain**: `k.wet = 0..1`, also while driving, or option `wet`. `setPuddles((x, y) => 0..1)` once by whoever draws the puddles. Constants in `WET`, each with its source; none is measured on these karts. Wet through: grip .59 of dry, the rubbered line 11 % worse than the concrete beside it, axle locks from 62 % pedal (dry 94 %), stops from 45 km/h in 21.6 m instead of 14.1 m, my simple driver laps in 65.0 s on the dry line (half wet 54.5, dry 49.0). Not reached: spinning on the throttle alone; the front lets go first.
**What feels different**: the tail comes round from about 60 to 70 % pedal in a fast bend and at once with a full pedal (axle locks after 0.39 s); slides cost speed and the kart bogs down; slides up to about 40 deg can be saved, beyond that the speed is gone; lifting in the middle of a bend tightens the line; too much lock pushes wide and brakes.
**What matches** (test/physics4.test.mjs, parts a b c d e g r1 r2 r3 t w; without argument all, two at a time): plan lap 48.67 s (plan 48.61), speed trace 0.20 km/h rms, top speed, acceleration, coasting, 20 % brake, side force 30 to 48 km/h within .02 g, 10,000 s of random input clean, 12 karts 1.1 to 1.25 ms of processor time per 60 Hz frame on this busy machine.
**What does not match**: (1) speed is 0.75 km/h low at 379 m (exit of turn 8), elsewhere within 0.6; (2) full throttle 5 m too early costs 0.9 s over six corners, the python study says 2.2: the solid axle pushes on the loaded outside wheel, which one tyre cannot do; (3) after the slides in the video the model gains speed faster than the real kart (0.4 m/s2 in the first second, 1.5 km/h at the end; physics.js does the same); (4) the inside rear wheel gets light with lock (125 N of 612) but hardly ever leaves the ground.
**For tests**: test/physics4.player.mjs is a person with a pad (0.2 s delay, limited thumb), test/physics4.hook.mjs runs any test on physics4 without switching: `node --import ./test/physics4.hook.mjs test/x.test.mjs`. test/physics.test.mjs compares with the Python study to .015 g and belongs to the single-track model: after the switch it should import '../src/physics.js' directly, on physics4 parts 3, 4 and 5 fail there by small amounts.
(PHYSICS4, 11:53 UTC)

## GRAPHICS, 12:16 UTC: versions 6 and 7
- **6 (11:28)**: lawn darker and more olive, finer leaves with light coming through against the sun, plumes with a soft tip, concrete towards the sun keeps its texture, shade more neutral and brighter, new baked occlusion of the kart, fence posts and aerials no longer dashed.
- **7 (12:07)**: level `phone` with 2x multisampling, half-size pictures (`half: 0` = they come from the server at half size already), typed arrays are let go after upload, pictures decoded one at a time. Medium: 16-bit shadow maps, pictures at most 2048 where the full ones are larger.
- Large meshes (mountains, scenery, valley, ground, belts) are cut into cells; a cell outside the picture is not drawn (`cullCells` in world.js, checked per picture, so it also works for two players).
- `QUALITY.*.leaf` = number of leaves per picture. Plants get thinner on their own when a place has more. Below about .13e6 the plants look like agaves.
- `world.stats()`: mb, mbTex, mbTargets, mbBuffers (all in MB), triangles, calls, leaves.
- `world.render(cam, dt, state, { i, x, y, w, h })` draws one half for two players, `cut(i)` forgets the last picture of that half.
- Arm up (`body.fist`, `body.pump`) = fist beside the helmet. Red belt at the start of T16 and the small chequered flag at -13.6/84 are in.
- In work: gloves, new hands, sleeves and legs from KART.

## SOUND, 12:18 UTC: version 11 is in src/ and assets/snd/ (new file assets/snd/karts.bin, 1.7 MB; the build takes it along by itself, nothing to change for anybody)
- **Start**: the engine loops of the other karts were worked out in the browser after the first button press; that took some seconds of computing time and made the sound stutter on a busy machine. They are finished now and lie in karts.bin (made with the same engine, no recordings). Others are heard after about 1 s instead of 10 s here, and the audio clock runs at full speed from the second second on. The sound itself is unchanged.
- **Review point 18**: claps, shouts and gate sounds stay and are heard again at another pitch while somebody drives; new ones are made only in the pits, on the pause page or when the kart stands still. Counted after two cheers during a lap: 0 jobs (before 16, up to 18 ms each).
- **WebKit** (engine of the iPhone): the whole sound, opened from disk, with and without `phone`, gives the same result as in Chromium (fast lap within 0.8 dB in every octave), no messages. Script: sound_dev/wk.mjs.

### PHYSICS4: how to build the rain mode, and bogging down after slides
**Switch**: `kart.wet = w` (0 dry .. 1 wet through) on every kart that is computed here, at creation (`new Kart({ wet: w })`) or while driving (costs 3 microseconds, so a shower can fade in). It needs phys.js on physics4; physics.js has no `wet`. 0 is exactly the dry kart.
**Grip where** (share of the dry peak, wet through): racing line up to 0.9 m to either side .50, 1.4 m .54, from 1.9 m outwards .58, asphalt strip .56, painted edges .34, grass .14 (dry .45), full puddle: times .60 and more drag. So the best place in the rain is about 2 m beside the dry line, 15 % more grip. The rear axle locks from about 62 to 70 % pedal straight on (dry 94 %), but in turn 1 at 34 km/h from 36 %: full trigger = 60 % holds only straight on.           Puddles: call `setPuddles((x, y) => 0..1)` once with the same function that draws them. All constants with their source: `WET` in physics4.js; none of them is measured on these karts.
**Computer drivers**: lines.js asks the kart itself, so `new Kart({ walls: false, wet: w })` in class Env gives wet tables (tried in a copy: side grip at 40 km/h .68 g instead of 1.27; 2 to 3 s of computing on this busy machine). Two traps: run `calibrate()` with the dry table first, because it compares the dry reference lap with the limit; and the base line is still the dry one, a wet line has to be computed. Plan marks, coach, medals and ghosts are dry as well.
**Sound**: `s.w4[i]` already arrives; new to use is `.wet` (0..1, film plus puddle under that wheel; .25 on wet concrete without a puddle), with `.speed` (m/s of the tread), `.slide`, `.load`. Change: squeal times (1 - wetness), a wet tyre hisses instead; add spray noise by wet x speed; a splash when `.wet` of a wheel jumps; tyre walls slide more quietly (belt friction .6). Engine unchanged. `s.wet = k.wet` has to be added in fill() of game.js.
**Spray**: per wheel wet x speed x load, thrown backwards; at the rear about half, they run in the track the front wheels have cleared.
**What it does not do**: spin on the throttle alone (the front lets go first). My simple driver laps in 65 s on the dry line, wet through (half wet 54.5, dry 49.0).
**New in the dry, 12:12**: the engine hesitates when the foot goes down between about 2,100 and 3,400 rpm (22 to 36 km/h), as after all three slow slides in the video: about .35 m/s2 for half a second, then full pull. Values bogT .. bog1 in `P4`; `k.bog` (0..1) shows it, sound can use it. That it is the engine and not a gentle foot is my reading of the video. Plan lap unchanged (48.673 s); after slides the kart now gains .16 m/s2 too much in the first second (before .42) and is 1.3 km/h too fast at the end (before 1.5).
(PHYSICS4, 12:18 UTC)

## EXTRAS, 12:37 UTC: two tools for everybody, nothing in src/ changes
- `bash tmp/suite.sh`: builds everybody's current files (light, grey world) and runs all checks of my extras (8 node tests, 18 browser scripts, 8 to 9 minutes on a busy machine). Prints only failures. `bash tmp/suite.sh s_split2 s_party2` = only these. I run it before each version leaves.
- `Q=grey node fx/run_wk.mjs $PWD/fx/out/light.html steps.cjs tmp/out_`: runs the same step files as fx/run.cjs in WebKit, the engine of Safari and of every browser on an iPhone or iPad (env W, H, Q as there). Simulated controllers and pictures work. The first picture needs a second of patience there.
- `split.size()` is called by main.js at the end of its own `size()`; inside split.js only `size(true)` is used. Please keep that call.
(EXTRAS)

## SOUND, 12:45 UTC: version 12 is in src/sound.js and assets/snd/kart.worklet.js (both belong together; nothing to change for anybody)
- **Bogging down**: `s.bog` is used now. When the engine hesitates after a slow slide, the growl of the chain gets about 2.3 dB louder (560 to 1,100 Hz) until the fuel is there; all else stays the same. That is what the real engine does in the video at all three slow slides: same overall level, +2 to +4 dB growl.
- **Labouring engine nearer to the recording**: below 3,400 rpm at full throttle the growl was mostly noise and jumped from stroke to stroke; in the recording it is a clear tone at 14 per turn that wanders a little. Line against surroundings now 4 over -2 dB (recording 5 over -2), unevenness from stroke to stroke .16 to .24 instead of .29 to .41 (recording .12 to .13). Single misfires only below 2,700 rpm.
- Checked against version 11: lap in the helmet within .4 dB in every octave, pits within .3 dB, no clicks, live at 48/44.1/96 kHz without errors, also without worklets. State without `bog` or `w4` is fine as before.
- The whole build of 12:20 was played through with live sound: pits, race with 8 karts, pause page, replay with cuts, slow motion, race, pits, two players, pits. No error, no click inside a section.

## NET, 12:59 UTC: final version. The interface above is unchanged, these are additions
- **join()**: new reason `why: 'blocked'` = the page's own address answers, but the WebSocket does not get through (hotel, company or guest network). Suggested text: "This network does not let races through. Try another one, for example your phone." Without an entry for it the page shows the text for `offline`, as now. It gives up after 8 to 10 s instead of 22 s when a network swallows everything, after 1 s when nobody answers.
- `net.race` is null in the phases lobby and count. The object of the last race stays usable for the result page, it just does not send any more.
- Race event `{ k: 'gone', i }`: the driver has left for good, the kart disappears (`state(i).gone`), nobody can touch it any more. `race.contacts` is filled as in race.js.
- My connection is lost: my own kart rolls out at the side with the throttle off, exactly as the others see it. As soon as the line is back it is mine again. Alone with computer drivers it simply goes on.
- A place is given away after 15 s without any word from a computer, or 15 s with the page in the background. A computer that is only too slow keeps its place.
- The computer hangs for more than a tenth of a second (graphics memory, a message from the system): the hands are guessed for that time, so the kart follows the track instead of shooting straight on. More than 40 ms of computing in one picture: the rest is left out, so nothing can pile up. Nothing to do for you.
- 0.7 s after joining a rehearsal starts in secret: 3 ms every 30 ms until six karts have driven five seconds. Afterwards the browser has translated the code, so the first race does not stutter. It needs the racing lines (`buildFamilies()`, half a second): main.js has them ready from the loading screen, please keep it so. Switch off: `new Net({ warm: false })`.
- Works with physics.js and physics4.js without a change; all numbers below are with physics4 (checked: tyres, axle and engine settle by themselves after a correction).
- **Computing time**: 12 karts and 4 people, everything included: 15 to 18 % of one core of this machine. Karts further than 30 m from mine use every second state.
- **Messages**: 15.2 a second and person while karts are moving (31 bytes; the host's grow by 23 bytes per computer kart); qualifying and a one-lap race 2,260, with three laps about 4,200 = 210 requests of the free 100,000 a day.
- **How true the others are** (position error in cm, mean / 95 % / largest, a kart near mine; "hold-ups" = 2 % of the packets come at least 0.2 s late, as after a loss):

| delay | driving | with hold-ups | spins up to 55 deg | with hold-ups | push felt on both sides differs by | one-sided hits |
|---|---|---|---|---|---|---|
| 40 ms | .1 / .3 / 1 | .2 / .4 / 2 | .8 / 2 / 2 | 4 / 25 / 30 | 5 to 14 % | 0 of 46 |
| 90 ms | .2 / .7 / 1 | .3 / 1 / 4 | 1.3 / 5 / 5 | 4 / 12 / 21 | 3 to 18 % | 0 of 107 |
| 180 ms | .7 / 2 / 5 | 1 / 4 / 13 | 5 / 29 / 36 | 8 / 43 / 101 | 10 to 35 % | 3 of 47 |

- For RACE (contact.js): pairs far apart sleep for gap / ((sum of speeds + 4) * dt); two standing karts 40 m apart up to 10 s. net.js therefore wakes all pairs every quarter of a second (`con.wake()`); without the network it does not matter, because nobody is put somewhere else.
- Tests: `node test/net-rules.test.mjs`, `net-join.test.mjs`, `net-robust.test.mjs [normal,slow,hang,stutter,cut,down,asleep,leaves,forever,tab,server]`, `net-fake.test.mjs`; measurements `net-drive.mjs`, `net-contact.mjs`, `net-pack.mjs`, `net-load.mjs`. With the server on port 8812, from web/: `test/live.mjs '{"players":3,"delay":[40,90,130],"set":{"laps":1,"fill":5}}'`, `test/rough.mjs`, and two real browser pages `test/pages.mjs <folder of a web build> [out prefix]` (`PICS=0` without pictures, uses `?net=1&grey=1`).
- `web/src/netfmt.js` must be the same file as `game/src/netfmt.js`: `node web/test/copy.mjs` compares, `node web/test/copy.mjs write` copies.

## SOUND, 13:16 UTC: version 13 is in src/sound.js and assets/snd/kart.worklet.js (both belong together; nothing to change for anybody)
The new physics can drive the six slides of the video again (test/physics4.replay.mjs). So for the first time the tyres could be compared with the real kart in the same bends. Result and changes:
- **Squeal** was 9 to 13 dB louder against the engine than on the real kart and came with a broad hiss. Now: about as loud as on the real kart in turns 8 and 16/17 (0 to 4 dB above), two or three singing bands near 1.8, 2.7 and 3.5 kHz with quiet between them, no more tone at 1 kHz.
- **It tells the driver more now**: nothing up to .8 slip, a hint at the limit (6 dB over the engine in that band), clear beyond it (9 dB), full voice when sliding (12 to 14 dB), locked rear wheels loudest. Before, it was nearly at full voice below the limit already.
- **Less hiss while driving**: rolling noise and wind 5 dB lower between 2 and 5 kHz; the engine is clearer.
- **Other karts**: each has its own pitch (1.2 % up or down), brightness and muffler colour. Fault found: numbers 1 to 9 all had the same pitch before, so a pack sounded like one engine.
- `phone: true`: balance as before (without slip within .1 dB); only the grading of the squeal is the new one.
- Checked: laps, slides, race, two players, pits, follow camera, live at 48/44.1/96 kHz, without worklets, WebKit: no errors, no clicks.

## NET, 13:22 UTC: tested on the live server
- Three simulated players in a private room on https://kartaway.colebrown-nz.workers.dev, one race lap, second and third arrive during the countdown, one connection cut in mid-race (back after 1.0 s): all phases, same result for all, last lamp 20 ms and green 12 ms apart, no state lost apart from the cut. Round trip from here 250 to 280 ms, states 270 ms old on arrival, others shown 4 cm (95 %: 11 cm) from their true place.
- Again: from web/ `node test/live.mjs '{"url":"https://kartaway.colebrown-nz.workers.dev","players":3,"room":"KWTZ","delay":0,"jitter":0,"loss":0,"max":320,"set":{"laps":1,"fill":4},"each":[{},{"wait":14000},{"wait":16000,"cutAt":25000,"cutIn":"race"}]}'`. Always with a room code, never in the open lobby. `each` = extra options per player, `wait` = joins later (ms). The output now also has round trip (`rtt`), age of the states (`age`) and lost states.
- net.js since 13:18: a kart whose driver is gone looks as far ahead as its speed needs and scrapes the wall about half as often while it rolls out.

## SOUND, 13:35 UTC: version 14, only assets/snd/kart.worklet.js (two numbers; fits src/sound.js of version 13)
- Correction of my note of 13:16: in turns 16/17 the squeal was still 6 dB louder than on the real kart, not up to 4. Long and strong slides now step back more after the first bark.
- Measured in the main squeal band (1.4 to 2 kHz), whole mix, against the engine at full throttle: turn 8 1 dB below the real kart, turns 16/17 3 dB above, turns 5/6 and 7 about 7 dB above. In turn 1 the real kart does not squeal at all, the game does a little, because the physics sees 1.2 times the best slip there.
- Everything else as in version 13. The whole build with version 13 was played through with live sound (pits, race, pause page, replay, slow motion, race, pits, two players, pits): no errors.
- README section for the sound: sound_dev/README_SOUND.md, ready to be taken over.

## NET, 18:57 UTC: karts without a driver, and news about the others (net.js of 18:43; the server is unchanged)
- **No news from a driver** (a hold-up on the way, or my own line is dead): after .45 s his kart drives on by itself, along the reference lap at the pace he last had, round whoever is slower. Before, all karts braked and pulled over on the screen of a player whose own line was cut, and leapt back up to 4 m when it returned.
- **The driver is gone** (the server says so: at once when the line closes, after 1.3 s of silence otherwise): the kart rolls out to the side with more room. 180 parkings round the whole track, from the line and 1.2 m beside it: no touch (before: 8).
- **After 2 s without a driver or without news a kart is a ghost**: no contact with anybody, the computer drivers do not see it, it blinks for half a second and is not drawn any more. When its driver is back it blinks again, and is solid as soon as it stands in nobody's way. Every computer uses the same rule. The own kart is a ghost for the others too, but always stays visible to its driver.
- **To draw**: `state.hide` = not in this picture (blinking), `state.gone` = no kart. Treat both alike. A kart that has to be put more than 4 m elsewhere blinks as well, so nobody sees a kart leap.
- **New race event** `{ k: 'moved', i, d }`: my own kart was put d metres elsewhere after a dead line (only when d > 1): cut the camera.
- **New events of Net**: `people` `{ k: 'came' | 'left' | 'away' | 'again', name, p }` (a lost line is told after 1.5 s, most are back by then); `out` `{}`: my place in the running race is gone (away for more than 15 s, or the race was over when I came back).
- **Tested** (90 ms delay, 1 % loss): three people, line dead for 1, 2, 4, 9 s or stuck for .7, 1.1, 2 s; six people and two computer drivers, two lines dead for 3 and 9 s, one stuck for 2 s, the host's page asleep for 5 s, three races: nobody out, no solid karts inside each other, largest visible step on any screen 6.8 cm, nobody with a good line slower than 2 m/s. A guessed kart is up to .7 m from the truth after 1 s, 1 m after 2 s, 4 m after 4 s, 6 m after 9 s. Accuracy with a good line and touches: same figures as in the table above.
- **Not solved here**: rolling backwards with full lock moves a kart only .05 m/s (physics4.js line 186, reported). A driver with his nose in the tyres may need the marshal (hold A or the round arrow).
- Tests: `net-robust.test.mjs` has the new scenes `loss`, `six`, `late` (env `LOSS=dead4000 SEEDS=4`, `DBG=1`). The lobby pages with controller only or touch only, server on 8812: from web/ `node test/lobbyui.mjs <folder of the web build> pad|touch [out prefix]`, single steps with `ONLY=race,hot,swipe,outs`.
(NET)
