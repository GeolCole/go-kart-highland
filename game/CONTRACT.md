# Highlands kart simulator: shared contract (all three helpers read this first)

S = /work   (work here only, nothing goes into the git repository, nothing is uploaded or published)
G = S/game

## What it is
A browser driving simulator of the outdoor kart track at Highlands Motorsport Park, Cromwell NZ. The client races their family on the real track
tomorrow morning, fastest lap wins, one session of about 12 laps, and has about 100 hours of F1 sim experience. They will practise with this game tonight and
tomorrow morning on a computer with an NVIDIA RTX 3060 laptop GPU and an Xbox controller. Their words: "make sure sound and graphics are amazing,
and the physics are real life and work perfectly with controller". They also want to show the family how powerful this AI is. They notice small fake details.
If a corner in the game teaches them a wrong brake point, the game has done harm: truth to the real track comes first, then beauty.

## Who does what
| part | files | owner |
|---|---|---|
| lead: loop, states, physics, controller, cameras, racing line, ghost, HUD, coaching, build | src/main.js physics.js input.js hud.js game.js, build.mjs, test/ | LEAD |
| graphics: world, light, kart model, sky, post-processing, all exported assets | src/world.js, assets/, tools/ (Blender/python exporters) | GRAPHICS |
| sound | src/sound.js, assets/snd/ | SOUND |
Do not edit another owner's files. Ask by SendMessage, or write a note into G/NOTES.md (append only, sign it).

## Axes and units
Data everywhere: local metres, +X east, +Y north, +Z up, concrete surface z = 0. Heading h: radians, 0 = +X, anticlockwise positive.
three.js scene: position = (x, z, -y); an object that points along +X in data space points along +X in three space; rotation.y = heading.
Track data: `import` S/py/plandata.py in python (P, s, v, hd, ax, ay, thr, brk, steer, L=601.287, left, right, centre, ACT, COR). s = 0 is the start/finish line. Lap direction = increasing s.
The kart touches a wall when its centre line is .685 m from left/right edge polylines (half width; length about 2.0 m, wheelbase 1.07 m).

## Per-frame state (produced by physics.js, read by everyone)
state = { t, x, y, z, h, v (m/s), vx, vy, r (yaw rate), steer (road wheel rad, + = left), wheel (steering wheel rad, + = left), thr 0..1, brk 0..1,
 rpm, slipF, slipR (0..1.5, 1 = peak of the tyre), ax, ay (m/s2, body), roll, pitch, wheelSpin [fl,fr,rl,rr] (rad),
 s (track position m), n (offset from centre line m), hit (0..1 impact this frame), scrape (0..1 rubbing a wall), lap, lapTime, paused, view }

## Interfaces
world.js   export async function buildWorld({THREE, renderer, assets, quality}) -> {
             scene, kart:{root, setPose(state), setView(view)}, ghost:{root, setPose(state), visible}, line:{setVisible(b)}, 
             update(dt, state, camera), render(camera, dt, state), setSize(w,h), setQuality(q) }
sound.js   export async function createSound(ctx, assets) -> { update(state, dt), setView(view), setMaster(0..1), beep(kind), stop() }
assets     `assets` is an object with async getters: assets.arrayBuffer(name), assets.text(name), assets.blobUrl(name). name = path below G/assets/. The build embeds them.
           No fetch(), no CDN, no external URL anywhere: the finished game is ONE html file that must run by double-click from disk (file://) with no internet.
Until a part exists, the lead uses simple stand-ins. Whoever finishes a version copies it in place only when it runs (no broken files in src/ or assets/).

## Delivery
G/dist/Highlands_Kart_Sim.html , one file, at most 60 MB (assets together at most 42 MB before base64). Always the last version that works.
First playable version: 10:30 UTC. Then improve: second version 11:45 UTC, final 13:30 UTC. Check `date -u`.

## This computer is shared (4 cores, 16 GB). A film render has priority.
- Start everything heavy with `nice -n 12`. Blender processes that load the whole scene need 3-5 GB: only ONE at a time, always through
  `flock $S/bpy.lock nice -n 12 $S/venv_bpy/bin/python script.py`, at most 2 threads, and quit at once when done. Never leave a process running.
- Headless Chromium for tests: require('playwright') works from any folder; launch args ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'];
  software rendering is slow, so test at 960x540 and one page at a time, close the browser after every test.
- npm registry is reachable (three, esbuild, @gltf-transform, meshoptimizer...). Each command should finish within about a minute; split long ones.
- python: $S/venv/bin/python (numpy, scipy, opencv, PIL), Blender: $S/venv_bpy/bin/python (import bpy).

## Rules
- Files under S/scene/refs/ (photos, video frames) are for looking only: never use them as textures and never copy them into the game.
- Aerial-based textures come from LINZ, licence CC BY 4.0: the About panel says "Contains data sourced from the LINZ Data Service licensed for reuse under CC BY 4.0".
- No personal names anywhere, no copied music, no downloaded sounds or models with unclear licence.
- Write a short README section for your part at the end (what it does, what is weak, what you could not test).

## NEW from the client, 09:01 UTC (their words, binding for all of us)
"With the game make sure the person driving mechanics are all fully realistic as well, including braking, throttling, and steering. The bodies need to look and
behave in a lifelike manner. HUD / Overlays can be individually turned off in settings (including race line). Keep hud minimalistic, track (including your
position), speed. User can decide between the follow camera and first person. Render test frames, critique every unrealistic detail and iteratively refine the
scene. Eliminate robotic animation, flat lighting and unnatural physics. Preserve the distinctive visual identity of a high-budget next generation go karting /
racing game."

### HUD and settings (LEAD)
- Default HUD = track map with your position + speed. Nothing else stays on screen. Racing line on the road is on by default. The lap time appears for a few seconds when
  you cross the line. Small, quiet, sharp typography, lots of empty picture.
- Settings: one switch each, remembered (localStorage, with a fallback if file:// refuses it): racing line, track map, speed, lap time (permanent), delta to best, pedals and
  steering display, coach calls (lift / brake / throttle), ghost kart, controller vibration, motion blur, volume. Plus "hide everything" on one pad button for clean pictures.
- Camera: exactly two choices for the user, "First person" and "Follow camera". Chosen on the start screen, switchable any time (Y / Triangle, key C), remembered.
- Everything reachable with the pad alone (stick or D-pad, A / Cross, B / Circle), with the right button symbols for Xbox and PlayStation.

### Lifelike driver. One new file, src/driver.js (LEAD): physics state + raw pedals and wheel -> `state.body`, read by kart.setPose (GRAPHICS)
Physics always reacts to the raw input at once. The body is a person who carries it out: every channel is a mass-spring-damper or a critically damped follower, never a direct copy, no
linear ramps, no two channels exactly in step, never frame-rate dependent (fixed 120 Hz sub-steps).
 body = { footR 0..1 pedal travel, liftR 0..1 (foot off the pedal, ball of the foot 15 to 25 mm clear), footL, liftL, legR, legL (knee, mm), torsoRoll, torsoPitch, torsoYaw (rad), 
          shoulderL, shoulderR (m, fore-aft with the steering), headYaw, headPitch, headRoll (rad), headX, headY, headZ (m, relative to the torso), gripL, gripR 0..1, breath, shake [3] }
- Feet: right foot works the throttle, left foot the brake, heels rest on the floor and the foot turns about the heel. Pressing takes a person 90 to 140 ms, a quick lift 70 to 100 ms,
  with a tiny overshoot. Before the brake goes on, the right foot is off (the kart cuts the engine anyway). When coasting, both feet hover just clear of the pedals.
- Hands: palms stay on the rim at ten to three over the whole steering range (the film kart does this to 0.3 mm). Elbows, forearms and shoulders follow. In the straight-ahead position there are small
  corrections of 0.5 to 1.5 degrees, about once a second, plus the buzz of the surface.
- Upper body: leans to the outside with sideways g (about 3 to 4 cm at the shoulder at 1.2 g, natural frequency 2.0 to 2.5 Hz, damping about .5), settles, comes back with a small overshoot. 
  Forward under braking (1 to 2 cm), pressed into the seat on power. Shoulders roll a little with the wheel.
- Head: looks where the driver wants to go, 0.5 to 0.8 s ahead on the track, eyes first, so the head starts BEFORE the hands (150 to 250 ms). It stays more level than the body (about 60 % of the roll
  is taken out). Helmet shiver from engine and surface, stronger with speed, a nod on every impact.
- First-person camera sits in that head: same motion, but level the horizon enough that nobody gets seasick. 
- After a crash the body is thrown (up to 6 cm) and recovers in about a second. In idle: breathing, a small look around, hands relaxed.

### Kart and physics that look alive (LEAD: numbers, GRAPHICS: picture)
- Front wheels steer with Ackermann, the kart lifts its inner rear wheel slightly (a few mm to 2 cm) at the limit, the frame twists, the kart rolls and pitches by small, damped amounts. Whip flag bends with acceleration and
  drags in the wind. Engine shiver at idle, less at speed. Rear wheels stop turning when they lock. Marks, dust and light tyre smoke only when a tyre really slides.
- Tyre walls: soft, energy-absorbing, tyres in the row move a few cm and swing back. The kart never bounces like a ball, never sticks, never slides along without loss.

### Picture (GRAPHICS)
- No flat light: low warm sun with long crisp-to-soft shadows, cool sky light in the shade, bounce light from the concrete, contact shadows under kart, feet and tyres, glare on the concrete against the sun, haze in the
  distance, light dust in the sun, eye-like exposure (slow, small), film curve as in the lap film.
- Work in rounds: render test frames (follow camera and first person, at least 8 places, plus 6 consecutive frames), put them next to the film frames (S/film) and the look-only video stills, write down
  every detail that looks unreal, fix the worst, render again. Keep that list in G/NOTES.md. I will send an independent critic later.

## NEW from the client, 09:20 UTC: the pits are the start screen (binding, belongs into the computer version)
"See where karts are parked up. In the game, users should always start in there, and going back into there goes back to a pause screen. Maybe it's just a screen of you chilling in the kart, with some animations,
looking around, kart sounds in the background etc. That would be the start screen basically, and it would say press the throttle to go, would have settings etc too, shows leaderboard somewhere. And when you exit and
enter the pits the game takes over basically (like most car games)." Later: "add celebration animation if you get a fastest lap, win race etc." and with the multiplayer races "a pre rendered short podium video (that you can skip) with names".

World coordinates (m), measured on the aerial photo:
- Parked karts: two queues facing SOUTH (heading -90 deg), x = -59.8 and x = -57.9, about 2.0 m apart, from y = 46.7 (front of the left queue) to y = 61 (8 karts left, 6 right, the canopies stand over y 50 to 62). A few karts standing beside at (-62.8, 61).
  PLAYER = front of the left queue: (-59.8, 46.7), heading -90 deg. It stands in the open, in the low sun.
- Way out (centre of the lane): (-59.8,46.7) (-60.2,42.6) (-62.6,38.6) (-64.9,34.6) (-65.3,31.2) (-64.7,27.2) (-63.2,23.2) (-60.6,20.6) (-57.0,21.4) (-52.5,23.8) (-48.5,26.2) (-45.2,28.0), then through the gate and in a
  wide right-hand curve onto the straight, heading south: (-43.2,26.8) (-42.6,22.5) (-42.9,15). About 5 m/s in the lane, 7 at the gate. Hand over to the player at about (-42.9,15), still 30 m before turn 1.
- Gate: the red and white barrier between the two big tyres (-43.0,30.5) and (-44.0,24.1). It is the pit mouth. Let it swing open (hinge at the north tyre, against the lawn) while a kart goes in or out, closed otherwise.
- Way in: right after the finish line on the right-hand side ("SLOW DOWN, PIT ENTRY" sign). Going slower than about 25 km/h on the right-hand asphalt strip beside the gate, or the pad button for "to the pits", or the entry in the pause menu ->
  the game takes the wheel, drives the kart round to the queue (way out in reverse order of places is wrong: drive in forwards, along the same lane on the left side, turn in the yard and stop at the PLAYER place), then this screen again.

LEAD: state machine PIT -> OUT (autopilot, camera glides from the pit camera into the chosen view, "Your kart in 3, 2, 1" is not needed, just a soft hand-over with a small rumble) -> DRIVE -> IN -> PIT. Trigger pulled = go. In the pit screen: driver's name (change
driver), settings, leaderboard, mode (hot laps, 10-minute session, corner practice), last session's laps. All UI small and at the sides, the picture is the star. Pause button on the track = pause, with "to the pits".
Pit camera: slow, alive (3 or 4 set-ups of 8 to 12 s each: over the shoulder, low at the front wheel, three-quarter front against the sun, first person looking around), depth of field, skip by moving the right stick.
Driver at rest (driver.js, state 'idle'): one hand on the wheel, the other on the thigh or both relaxed, looks left and right at the other karts, looks up to the board, rolls the shoulders, breathes, taps the wheel, wiggles the front wheels. No loop that anybody can recognise.
GRAPHICS: parked karts (low-cost instances of the same kart, different numbers, no drivers or two with drivers), gate as its own node that can turn, leaderboard as a real board or screen in the yard (texture from a canvas that the lead fills), light in the yard. New exact lawn
and pit outlines are coming from the film scene (scene/near/edges.pkl, poly_conc.pkl, about 09:40 UTC): concrete right up to the tyres, crisp lawn edges, darker asphalt strip.
SOUND: pit ambience (own engine idling, two or three other karts idling at different speeds left and right, one kart passing on the track now and then, voices far away without words, birds, wind, a compressor hiss), cross-fade when leaving.

## NEW from the client, 09:25 UTC: race mode against computer drivers (binding)
"It'd also be cool if you built AI for the game, all with different driving levels (some of them elite), and some of them novice, all taking different lines each lap etc., completely interactable. Think full feature racing AI. Accidentally spin
out, you can hit them and might spin yourself out or spin them out. Proper physics. Same with multiplayer obviously."  Earlier: "add celebration animation if you get a fastest lap, win race etc."; "do a pre rendered short podium video (that you can
skip) at the end of a race with names etc."

Who does what
- RACE helper (new): `src/race.js` (race engine: several karts in one simulation, grid, start lights, laps, positions, gaps, flags, results), `src/contact.js` (kart against kart), `src/ai.js` (the drivers), `src/lines.js` (families of lines and their speed
  profiles), tests `test/race-*.mjs`. Pure JS, no DOM, runs in node. Also the base for multiplayer: every kart is either 'human', 'ai' or 'remote', and a kart can be written out and read back in as a small array of numbers.
- LEAD: mode "Race" in the pit screen (opponents 1 to 7, level: mixed / novice / club / elite, laps 3 / 5 / 10, start place: last / middle / own qualifying lap), feeding the player's pedals into the race engine, race display (only "3 / 8" and "lap 2 / 5" added to
  the HUD, each with its own switch; the other karts as dots on the map), start lights, results page, then the podium video (file comes later: `assets/podium.mp4` plus `podium.json` with the four corners of three name boards for every frame, names are drawn on top with matrix3d).
- GRAPHICS: up to 8 karts with drivers at once, each with its own number and helmet / overall colour, same pose data (`state.body`) for all, cheaper version beyond about 25 m, contact marks and dust on hits. `world.karts.set(i, state)` and `world.karts.count(n)` or what you
  find better; tell the lead in NOTES.md.
- SOUND: other karts as moving sources (engine note from their rpm, distance, Doppler, left/right), bumper contact sounds by strength (plastic thud, steel clank, tyre scrub), start light beeps, crowd murmur only at the podium.

## Correction from the client, 09:26 UTC: 12 karts
"In races they do 12 karts at once, maybe that's the limit for multiplayer and for the number of AI. As users join, less AI karts etc. And if the user wants, they can go time trial mode and just be the only one on track."
- A race has up to 12 karts in total (player included), default 12. Computer drivers fill the free places; every person who joins (multiplayer, later) replaces one of them. Everything written above for 8 karts now holds for 12: physics budget, drawing, sound, grid (6 rows of two), HUD ("3 / 12").
- "Time trial" = alone on the track, clock and ghost: the default mode. Names of the modes on screen: Time trial, Race, 10-minute session, Corner practice.

## NEW from the client, 09:28 UTC: avatars
"We will need different avatars. Maybe keep them all the same but create different clothing, helmets, colour choices, height, male / female?"
One rig, one set of poses, many looks. An avatar is a short text code (saved in the browser, sent with the ghost and later over the network), fields:
- `build` m | f (f: narrower shoulders and neck, slightly narrower waist, hair tied back under the helmet), `height` 1.55 to 1.95 m in 5 cm steps (torso, arms and legs scale, hands and feet stay on wheel and pedals), `skin` 6 tones
- `helmet` design 0..7 with two colours, visor dark / mirror / clear, `outfit` suit | hoodie | tee (short sleeves, bare forearms), colour 1 and 2, `hands` gloves | bare, glove colour, `shoe` colour, `number` 1..99
KART helper: exports the meshes (two builds, three outfits, helmet with a mask texture for the designs, gloves and bare hands) on the same skeleton. GRAPHICS: colours and patterns in the shader from the masks, no extra textures per person, 12 different people at once. LEAD: page "Driver" in the pit
screen (big live preview in the kart, few clear choices, random button), your own sleeves and gloves show in first person. RACE helper: every computer driver gets an avatar code, a mix of ages, builds and tastes; body weight stays independent from the look for the player (89 kg), for computer drivers it fits the height.
