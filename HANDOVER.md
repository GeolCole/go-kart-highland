# Handover: Kart Away

For somebody, a person or an AI, who has never seen this project and wants to run it, change it, or take parts of it into another program or engine. Every section can be read on its own.

**What it is.** A kart game in the browser, for computer, tablet and phone. You drive a rental kart on one real outdoor track (Highlands, Cromwell, New Zealand): against the clock, against up to eleven computer drivers, against people over the network, or through a whole race day from the pits back into the pits. It is an unofficial fan project, not affiliated with the track.

**What it is made of.** 87 JavaScript modules (2.4 MB), no framework, two npm packages: three.js for the picture, esbuild for the build. The physics of the kart is self-made and runs at 960 steps a second. All sound is calculated while you play. A small server on Cloudflare keeps the leaderboard and the online rooms.

This text describes version 1.0 (`web/public/version.json`).

## 1. The first minute

| You want to | Answer | Section |
|---|---|---|
| play it | address in `README.md` | |
| run it from a clone | `python3 -m http.server 8000 -d web/public`, open http://localhost:8000 | 2 |
| build it | `cd game`, `node build/restore.mjs`, `npm install`, `node build/build.mjs --all` | 2 |
| test it | `node test/physics4.test.mjs a` in `game/`, and 62 more like it | 2 |
| release it | put the build into `web/public/` and push | 2 |
| understand it | one plain object per picture, `state`, connects simulation and drawing | 3 |
| change a start setting or a display | where they are set, and how a new value reaches people who have played before | 3 |
| find a file | game `game/src/`, server `web/src/`, track `data/track.json`, tests `game/test/` | 4 |
| reuse parts | **Worth it:** track outline and racing line (JSON, CSV); kart physics, computer drivers, race rules, online races (JavaScript to translate); sound (one file of synthesis); meshes and textures (own format, AVIF). **Not worth it:** shaders, menus, phone controls | 5 |
| add a second track | five steps, tried with an invented track | 6 |
| rebuild the physics | one page for a translation: map, check values, traps | 7 |
| learn from mistakes | 15 lessons; weak points | 10, 11 |
| publish a version | credits that must stay, logos that must go | 12 |

## 2. Run, build, test, release

### Run

In the root of the repository:

```sh
python3 -m http.server 8000 -d web/public      # the finished game: http://localhost:8000
npm install && npx wrangler dev                # the same with leaderboard and online races: http://localhost:8787
```

The second runs the server on your own computer with an empty database. It needs no account.

### Build

You need Node (tried with 22) and, for the web version, Python 3 with Pillow 11.3 or newer (it reads AVIF).

```sh
cd game
node build/restore.mjs          # once per clone, and again when web/public/ has changed
npm install
mkdir -p dist                   # the build does not make this folder itself; restore.mjs does
node build/build.mjs --all
```

`game/` holds text files only. Meshes, textures, fonts, sound tables and icons lie in `web/public/`, with a content hash in their names; `restore.mjs` copies them back. Git ignores these copies and everything the build makes.

| Command | Result |
|---|---|
| `node build/build.mjs` | `dist/Kart_Away.html`: everything in one file of 55 MB, opens with a double click |
| `node build/build.mjs --web` | `dist/web/`: 86 files, 67 MB, what the server delivers. Phones get their own pictures at half size (`build/phonetex.py`) |
| `node build/build.mjs --all` | both, about 3 s. `--version=1.0.1` sets a new version number |

The build stops when a file is larger than 25 MB (limit of the host). Built from a clone, the result is the published game; only the date in `game.<hash>.js` differs, and with it this file name.

### Test

```sh
node test/physics4.test.mjs a      # reference lap and basic numbers of the kart, 5 s
node test/clock.test.mjs           # lap timer, 8 s
node test/board.test.mjs           # leaderboard client, 3 s
```

The exit code is 0 when all is well. Lines marked OPEN are known differences (section 11), not failures; the first test has two. Three of the 63 `*.test.mjs` fail in every version and say nothing about the game: `physics` belongs to the older model, `weather-ground` and `weather-dry` to the unfinished weather.

| Files in `game/test/` | What they are | They need |
|---|---|---|
| 63 × `*.test.mjs` | rules, physics, races, network, input; the first lines of each say what it checks. Most take less than a minute, `finish` one and a half; `physics4` without a letter, `net-fake`, `race-player` and `direct3d` several, `net-robust`, `net-rough` and `net-race-day` up to ten, on a busy computer more | Node only |
| other `*.mjs` | measuring tools: `race-run.mjs` prints one race, `race-stats.mjs` counts over many races, `race-day.mjs` over whole race days; `race-yellow.mjs` and `race-after.mjs` repeat one scene: somebody stands on the track, somebody still races after the flag | Node only |
| `*.cjs` | the real page in a real browser with a simulated controller. Begin with `node test/smoke.cjs "$PWD/dist/Kart_Away.html" /tmp/shot_`: once through the whole page, with pictures, in two minutes or more | Playwright, not in `package.json`: `npm install --no-save playwright`, `npx playwright install chromium` |

### Release

1. Build with the new version number, run the tests, look at the page on a real Windows computer and a real phone.
2. Replace the files of `web/public/` by those of `dist/web/`; delete the old ones first, their names differ. Three files do not come from the build: `version.json` (write the new number into it; without this file `restore.mjs` stops) and a speed test. That is `speed.html`, a copy of `index.html` with a simulated controller, and `speed.js`: renew the copy by hand or drop both.
3. If `src/netfmt.js` or `src/raceday.js` changed, copy them to `web/src/`: page and server must use the same rules. If the messages changed, raise `PROTO` in `netfmt.js`.
4. Push. Cloudflare publishes every push to the connected branch. There is no staging step.

For a copy of your own you need a Cloudflare account. Change `name` in `wrangler.jsonc` and run `npx wrangler deploy`, or connect the repository as `web/README.md` describes. The database is created at the first deploy. Then change the address in `build/build.mjs` (`__BOARD__`) and `src/net.js` (`SERVER`): the one-file version uses it.

## 3. How it works

```mermaid
flowchart LR
  subgraph page["Page (browser)"]
    LOOP["main.js<br/>start, loop, glue"]
    IN["Hands and feet<br/>input.js, wheel.js,<br/>touch.js, tilt.js"]
    ENG["Who runs the session<br/>game.js: time trial<br/>race.js + day.js: races<br/>net.js: online races"]
    PHY["Physics, 960 steps/s<br/>physics4.js,<br/>contact.js"]
    AI["Computer drivers<br/>ai.js, lines.js"]
    BODY["Driver's body, 120/s<br/>driver.js"]
    ST(["state<br/>one plain object<br/>per picture"])
    PIC["Picture<br/>world.js, gfx/"]
    SND["Sound<br/>sound.js,<br/>kart.worklet.js"]
    HUD["Displays and menus<br/>hud.js, ui.js, racing.js"]
  end
  subgraph server["Server (Cloudflare Worker)"]
    BOARD["worker.js<br/>leaderboard, D1"]
    ROOM["lobby.js, netfmt.js,<br/>raceday.js: one Durable<br/>Object per room"]
  end
  TRACK[("Track and lap plan<br/>track.js, trackdata.js")]
  PACK[("assets/<br/>meshes, textures")]
  LOOP --> IN --> ENG
  AI --> ENG
  ENG <--> PHY
  PHY --> BODY --> ST
  ENG --> ST
  ST --> PIC
  ST --> SND
  ST --> HUD
  TRACK --> PHY
  TRACK --> AI
  PACK --> PIC
  ENG <-- "own karts 15/s,<br/>results" --> ROOM
  HUD <-- "laps, ghosts" --> BOARD
```

One picture, step by step:

1. `main.js` asks `input.js` for steering, throttle and brake and writes them into `kart.cmd`.
2. The session (`game.js`, `race.js` or `net.js`) moves everything forward in steps of 1/960 s until it has caught up with the clock: first every kart's `step()`, then the contacts between karts.
3. The result goes into `state`: place, speed, wheel angle, pedals, revs, slip and load of every tyre, body, lap data, and the same for the other karts in `others`. `blank()` in `game.js` and `race.js` lists all fields. Places are blended between the last two steps.
4. `world.js` draws `state`, `sound.js` plays it, `hud.js` writes it. They never write back.

**The simulation knows nothing of the page** (no DOM, no three.js), so it runs in Node and can be tested without a browser. **A step never becomes longer:** below ten pictures a second the game runs in slow motion instead, and a lap that lost more than a second this way does not count.

### Start settings and displays

- **Start values** stand in `cfg` at the top of `main.js` (view, picture, camera), `SHOW0` in `hud.js` (displays), `DEFAULTS` in `input.js` (controllers, keys), `FINGERS` in `touch.js` (phones) and `RACE0` in `racing.js` (race). From the seat the head looks straight ahead and keeps still (`lookIn` and `head` are 0); phones steer with two arrows on the left.
- **A new start value does not reach people who have played before.** Their browser keeps the old one (`localStorage`, key `highlands-kart-1`) with a number, `cfg.ver`, now 6. Raise it and add a step in `main.js` that replaces the old value only where nobody has touched it. Pattern: step 6; for phones `carry()` in `touch.js`. `test/settings.cjs` tries old and damaged settings.
- **Where the displays stand** is decided only in `resize()` of `hud.js`: one block at the top left, the same in every view, nothing at the bottom, where hands and karts are. The small line at the top moves aside for the board on the arch (`meets()`). With two players `split.js` places them.
- The graphics chip in use is named under *Settings, Picture* (`cardName()` in `tune.js`, not on phones): a laptop with two chips can give the browser the slow one.

## 4. Map of the files

In `game/src/` if no folder is given. "Uses" names only what matters.

| Simulation | What it does | Uses |
|---|---|---|
| **Track and kart** | | |
| `trackdata.js`, `track.js` | outline, racing line and lap plan as numbers; decoding, walls, surfaces, `Locator` (where on the track is this point) | nothing |
| `physics4.js` | the kart: four tyres, axle, engine, walls. `phys.js` only passes on the physics in use | `track.js` |
| `contact.js` | kart against kart | `phys.js` |
| `auto.js` | reference drivers: `PlanDriver` (perfect lap), `Catcher` (saves slides), `Human` (a simulated person with a controller) | `phys.js`, `track.js` |
| `driver.js` | body of the driver as springs: head, torso, arms, feet | `track.js` |
| **Race** | | |
| `lines.js` | what the kart can do at every speed; several lines per corner; speeds along any path | `phys.js` |
| `ai.js` | one computer driver: character, eyes, choice of line, mistakes | `lines.js` |
| `race.js` | a race for up to 12 karts: start, order, flags, marshal, result | `ai.js`, `contact.js` |
| `finish.js` | when the chequered flag is waved, finishing order for the board on the arch | reads the race of `race.js` |
| `raceday.js` | rules of the race day as pure functions, also for the server | nothing |
| `day.js` | carries these rules out inside a race | `raceday.js`, `pitway.js` |
| `yarddata.js`, `yard.js` | the pits: ground, rails, gates, lanes, speed limiter | `contact.js` |
| `pitway.js`, `pit.js` | ways out of and into the pits, with a small driver; parked karts | `yard.js` |
| `game.js`, `coach.js` | time trial, practice of one corner, ghosts, when a lap counts; where on the lap the time went | `phys.js` |
| `assist.js`, `guide.js`, `wayline.js` | driving help; colours of the racing line; light on the ground in the pits and to the grid box | `lines.js` |
| **Online** | | |
| `netfmt.js` | messages and all rules of a room (`Room`), also for the server | `raceday.js` |
| `net.js` | clock, prediction, touches over the line, reconnecting | `race.js` |
| `web/src/worker.js`, `web/src/lobby.js` | server: leaderboard with D1 (a small SQL database); one Durable Object (a process with memory) per room | copies of `netfmt.js`, `raceday.js` |

| Page, picture, sound | What it does |
|---|---|
| `main.js` | start, loading, settings, loop. The only file that imports three.js |
| `input.js`, `pads.js`; `wheel.js`, `wheelui.js`; `touch.js`, `tilt.js` | controllers and keys: set-up, dead zones, the law from stick to wheel angle; steering wheels with pedals; phone |
| `ui.js`, `ui.css`, `start.js`, `logo.js`, `lobby.js`, `board.js`, `help.js` | menus and pages: settings, first page, online room, leaderboard, driving help |
| `hud.js`, `racing.js`, `dayrun.js`, `arch.js`, `clock.js` | displays: driving, races, race day, arch over the track; lap timer |
| `cams.js`, `kartcam.js`, `replay.js` | driving cameras, showroom camera, replay |
| `split.js`, `splitday.js`, `party.js` | two players on one screen; taking turns with one controller |
| `medals.js`, `joy.js`, `podium.js`, `paint.js` | medals, celebrations, podium film with the drivers' colours painted in |
| `avatar.js`, `kartlook.js`, `garage.js`, `faces.js` | look of driver and kart as a short text code; page to choose it |
| `extras.js`, `tune.js`, `awake.js` | optional parts; automatic picture quality, name of the graphics chip; keeps phones awake |
| `greybox.js`, `line.js` | plain grey world for tests and when the real one fails |
| `world.js` | builds and draws the real world, levels in `QUALITY`, shadows. When a long lens looks far away (replay), `fdist()` moves the shadow map of the other karts there |
| `gfx/pack.js`, `gfx/glsl.js` | reader for the asset packs; shader code shared by all |
| `gfx/near.js`, `gfx/gnd.js`, `gridbox.js`; `gfx/far.js`, `gfx/struct.js` | track, tyre walls, belts, lawn, painted start boxes; sky, mountains, distant trees, everything built |
| `gfx/plants.js`, `gfx/cards.js`, `gfx/cuts.js` | plants: placing, flat twigs (computers), solid outlines (phones) |
| `gfx/kart.js`, `gfx/arms.js`, `gfx/clips.js`, `gfx/people.js` | karts and drivers, arms and hands, celebrations, marshals and the cloth of the flag |
| `gfx/fx.js`, `gfx/post.js`, `gfx/smooth.js` | rubber, smoke, dust; motion blur, bloom, colours; smooth edges |
| `sound.js`, `assets/snd/kart.worklet.js` | everything you hear; engine and tyres on the audio thread |

| The rest | |
|---|---|
| `physics.js` | not in the game: older model with one tyre per axle, reference for the tests |
| `live.js`, `weather.js`, `season.js`, `ground.js`, `gfx/sky.js`, `gfx/precip.js` | not in the game: unfinished weather and seasons |
| `game/build/` | `build.mjs` (also holds the HTML of the page), `restore.mjs`, `phonetex.py`, `web/sw.js` (service worker), `licences.txt` (section 12). The others made track data, reference values and icons |
| `game/tools/` | scripts that made the asset packs from Blender files. For taking things over: `gpk_read.py`, `struct2obj.py`, `export_track.mjs`, `learn_steer.mjs` |
| `src/lap/`, `src/plan/`, `src/video/`, `src/scene/`, `src/film/` | how the track was digitised, the lap calculated, the kart measured, the films made. To read, not to run (data missing), except `src/lap/newtrack.py` (section 6) |
| `data/track.json`, `outputs/` | outline in map coordinates; plan, lap guide, GeoJSON, DXF, CSV |
| `wrangler.jsonc`, `web/README.md` | settings of the server (the copy in `web/` is not used); how to put it online, how to remove a leaderboard entry |

## 5. What is worth reusing

Paths start in `game/`, except `data/` and `outputs/`. `assets/` is there after `node build/restore.mjs` (section 2).

| Thing | Where, in which format | Quality | How to take it over |
|---|---|---|---|
| **Track outline** | `data/track.json` (map metres, a point every 0.25 m); `outputs/track/` as GeoJSON and DXF | very good: photos with 10–15 cm per pixel, two years agree to 6 cm. No heights | read the JSON, or export everything at once (section 6) |
| **Racing line, lap plan** | `outputs/track/racing_line.csv` (one row a metre: place, speed, pedals, forces); `plan`, `ACT`, `COR` in `track.js` | calculated, checked with a second simulator, not yet driven for real | base for ghost, computer drivers, help, tests |
| **Kart physics** | `src/physics4.js` (412 lines, no libraries), `src/contact.js` | good for dry concrete | translate, keep the names, compare with section 7. Vehicle parts made for cars do not fit: a kart has no suspension, differential or gears |
| **Reference drivers and values** | `src/auto.js`; `test/physics4.test.mjs`, `test/ref_values.json`, `test/ref_events.json` (what each mistake costs) | exact | first tests of any new version |
| **Computer drivers** | `src/ai.js`, `src/lines.js`, `src/race.js` | good, checked over many races | translate. They use only wheel and pedals, and measure the kart themselves, so they adapt to other numbers. No path finding needed |
| **Race day rules** | `src/raceday.js`, 113 lines of pure functions | good | translate |
| **Online races** | `src/netfmt.js` (messages, rules), `src/net.js` (prediction, touches) | good | take the idea and the rules (section 8) |
| **Body of the driver** | `src/driver.js`: about 40 channels, springs at 120/s | good | translate; the channels become inputs of the animation |
| **Input laws** | `gripAngle()` in `physics4.js`, `src/input.js`, `src/wheel.js` | good in the tests, but these used simulated controllers and wheels only | the law from stick to wheel angle, the set-up questions for wheels. `k.steerTorque` is there for force feedback |
| **Sound** | `assets/snd/kart.worklet.js` (387 lines, no samples), `src/sound.js` | engine and tyres: good | port it to C++, or record loops from it at fixed revs and loads |
| **Meshes** | `assets/*.bin`, own format HKP1 | good from the track, not close up | `tools/gpk_read.py`, `tools/struct2obj.py` (section 9) |
| **Textures** | `assets/tex/*.avif`, 24 files | good for ground, tyres, hands | any AVIF reader. Some are packed: the code in `gfx/` says what R, G, B mean |

**A new engine replaces completely:** materials, levels of detail and shadows; skeleton and animation; reading of devices, force feedback; mixing and placing of sound; compression of textures; transport, accounts and matchmaking of online races. It replaces nothing in the first six rows.

**Not worth taking over:** shaders and drawing code in `src/gfx/` (made for WebGL 2 and phones; look there only to see how something should look), menus and displays, touch and tilt steering, automatic picture quality, service worker, one-file build, the unfinished weather.

## 6. The track

### Frame and numbers

- Local metres. Origin = NZTM2000 (EPSG:2193), easting 1298330, northing 5003410. +X east, +Y north, +Z up; angles in radians, 0 = east, counterclockwise. In three.js a point (x, y, z) becomes (x, z, −y).
- Racing line 601.29 m, 1,202 points. Centre line 637.25 m, 2,549 points. **Places on the lap (`s`) are metres along the racing line** from the start line at (−39.06, 40.68). A lap runs counterclockwise.
- Width 4.5 to 9.2 m, 5.75 m on average. 17 corners (`COR`), 6 places with an action (`ACT`). The four pale painted areas beside corners (`aprons` in `data/track.json`) are track.
- Tyre walls on both sides, except for 70 m on the west side of the main straight: there a strip of asphalt and 3.4 m of lawn follow (`surfaceAt()`, `WR.open`).
- The pale strip between two tyre walls beside metre 505 is a closed piece of old concrete: not part of the lap, and not water.
- **There is no height survey.** The track is drawn and driven flat (z = 0). The banks, about 3 m high, are estimated from pictures (error up to 0.3 m). The ground beside the track is a height map: 1,001 × 811 points, every 0.3 m, from (−125, −118) (`gh` in `near.bin`).
- **The 85 joints between the concrete slabs are invented:** 4 to 10.5 m apart, at a slight angle (`CUTS`, `SKEW` in `physics4.js`), measured along the centre line. The tyres feel them and you hear them.

### The perfect lap

48.61 s as calculated, 48.67 s when `PlanDriver` drives it with the kart of the game (`LAP` in `track.js`).

| Corner | Foot off at (m) | Brake 20 % (m) | Foot goes down (m) | Flat again (m) | Slowest (km/h) |
|---|---|---|---|---|---|
| 1 | 58.4 (to 42 %) | – | 65.7 | 69.4 | 44.4 |
| 2 | 112.8 | – | 123.7 | 127.8 | 41.2 |
| 5–6 | 210.1 | 219.2–223.7 (0.39 s) | 225.9 | 229.7 | 37.6 |
| 7 | 278.5 | – | 293.7 | 297.5 | 38.7 |
| 8 | 354.1 | 363.6–368.1 (0.38 s) | 375.1 | 378.6 | 35.4 |
| 16–17 | 553.1 | – | 565.7 | 569.7 | 39.7 |

Everything else is full throttle. Top speed 48.2 km/h, 42 m after the line.

### Export for another program

`node tools/export_track.mjs` in `game/` writes `track_export.json` (1.4 MB): racing line with speed, wheel angle and pedals, centre line, edges, walls with normals, joints and all physics numbers of the kart. The script explains the names.

### A second track

The code knows one track: `track.js` holds constants, and 33 files import it. (For several tracks in one program, first turn it into an object that is handed over.) The quickest way is a copy of the project with other track data, tried here with an invented track of 340 m:

1. **Outline.** Write it as a JSON file in the form of `data/track.json`: centre line, left and right edge, tyres or open side. The head of `src/lap/newtrack.py` says exactly what goes in. `python3 src/lap/newtrack.py --example outline.json` writes the invented track, to try the steps and as a pattern.
2. **Line, speeds, pedals.** `python3 src/lap/newtrack.py outline.json game/src/trackdata.js` (needs numpy, scipy, shapely, casadi) calculates them in 8 s for 340 m, half a minute for the real track. It prints length, lap time and a table `CORNERS`.
3. **Constants.** Put this table into `lines.js`, the length into `LAP` in `raceday.js`, the time into `DRIVEN` in `track.js`. Empty `CUTS` in `physics4.js`; fill `DEV` in `guide.js` with zeros, one for every 2 m. Then places and names: `SPLITS` in `race.js` and `game.js`, `CORNERS`, `RESTART` and `PIT` in `game.js`, `SEC` in `coach.js` (`mark` counts in `ACT` from 0, `cor` names entries of `COR`).
4. **Wheel angles.** `node tools/learn_steer.mjs` in `game/`. The perfect driver laps seven times and learns which wheel angle this kart needs on this line (`DSTEER` in `physics4.js`).
5. **Look at it.** `node test/race-run.mjs` prints a race. Build, then open `dist/Kart_Away.html?grey`: a plain grey world made from the new track data. Choose Skip at the start, the pits still lie at the old place.

Result: 26.3 s calculated, 26.4 s for the perfect driver, 26.8 s for the best class of computer drivers (median of 24 laps). A race of eight karts and the time trial in the page work; a clockwise track gives the same times. Given the real outline, the script finds the six places of the table above within 2 m, adds two short lifts and is 0.3 s slower than the final plan, which was refined further.

Still made for the real track after these steps:

- pits, grid, way to the grid: `yarddata.js`, `yard.js`, `pitway.js`, `pit.js`; `slot()`, `POLE`, `HOLD` in `raceday.js`
- server: area `BOX` and `spotY()` in `netfmt.js` (places are sent in 16 bits and reach ±131 m); shortest lap that counts, `LAP_MIN` in `web/src/worker.js`
- picture: every file in `assets/`, the arch in `arch.js`, the marshals in `gfx/people.js`, camera places in `cams.js`

How the real track was measured (`src/lap/`): aerial photos of two years laid over each other (`regist.py`), centre line by hand, edges traced to less than a pixel (`digit1.py` to `digit3.py`), several styles calculated (`ocp.py`, `styles.py`) and driven by a second, independent simulator (`verify.py`).

## 7. The kart physics

`src/physics4.js` moves one kart by 1/960 s per call: one Runge-Kutta 4 step over 14 inner states. The same inputs give the same result to the last digit. A step costs about 5 µs: twelve karts with their drivers take about 1.2 ms of the 16.7 ms of a picture.

**Modelled:** four single tyres with slip lengthways and sideways, load, and a delay until the force has built up; a solid rear axle with its own speed; an engine with one fixed gear, a centrifugal clutch and hesitation at low revs; a brake on the rear axle only; a frame that twists, so that turning the front wheels takes load off the inside rear wheel (without this a kart with a solid axle hardly turns); dust beside the racing line, asphalt, lawn, joints; tyre walls that give way. **Not modelled:** hills, suspension (a kart has none), tyre temperature and wear, fuel, damage. Water and snow are in the code with guessed numbers, switched off.

```js
const k = new Kart({ mass: 219 });                // also walls: false, or p4: { … } to change single numbers
k.reset(s, v, off);                               // on the racing line at s; without v with the speed of the plan
k.place(x, y, heading, v);                        // anywhere
k.cmd.steer = .1; k.cmd.thr = 1; k.cmd.brk = 0;   // angle of the front wheels in rad, + = left; pedals 0..1
k.step();                                         // 1/960 s
```

SI units, everything at the centre of gravity.

- `k.z`: x, y, heading, speed forwards, speed sideways (+ = left), yaw rate, wheel angle, throttle, brake.
- `k.x`: both speeds and yaw rate again, axle and engine speed (as speed of the tyre surface), sideways slip of four tyres, lengthways slip of the two rear tyres, roll moment and its rate, load moved to the rear axle.
- For the outside: `k.loc` (place on the track), `k.w4` (slip, load, grip of every wheel), `k.rpm`, `k.hit` (impact), `k.steerTorque` (Nm).

| Topic | Where to read |
|---|---|
| Numbers, with comments | `P4` at the top of the file; masses and sizes: `par` in `trackdata.js` |
| Grip and unevenness of the ground | `surface()`, `gripAt()`, `ground()`; which ground: `surfaceAt()` in `track.js` |
| Engine, hesitation, clutch, brake | `engine()`, `feed()`, `grab()`, `brake()` |
| Order of one step; equations of motion | `step()`; `rhs()`; steering geometry and twist of the frame: `lockTo()` |
| Tyre walls; kart against kart | `collide()`, `side()`; `contact.js` |
| Start values; steady state | `reset()`, `place()`, `settle()`; `deriv()` (used by `lines.js` and `assist.js`, not for driving) |
| Values for picture and sound | `after1()`, `frame()` |
| From the stick to the wheels; perfect driver | `gripAngle()`, `SteerLaw` in `input.js`; `PlanDriver` in `auto.js`, `planSteer()` |

Values for a first comparison (`physics4.test.mjs`, parts a, d and g, prints these and more):

| Case | Value | Test allows |
|---|---|---|
| Lap of `PlanDriver`; top speed | 48.673 s, at most 19 cm off the line, no contact; 48.22 km/h | 0.15 s; 0.3 km/h |
| Full throttle, 22 to 40 and 32 to 45 km/h | 4.05 and 3.24 s | 0.1 s |
| Foot off at 45 and 38 km/h | −0.814 and −0.743 m/s² | 0.03 |
| 20 % brake at 43 km/h | −1.873 m/s² | 0.03 |
| Full brake from 45 km/h, straight | axle locks after 0.39 s, kart stands after 2.09 s and 12.7 m | |
| Largest side force at 30, 40, 48 km/h | 1.164, 1.239, 1.318 g | |

Power and top speed were fitted to one on-board video; the grip was chosen so that it fits the side force in this video and two known lap times. Masses and sizes come from public pages or are estimates. A longer specification exists outside this repository; a trial version in C++, written from it, stayed within 0.2 mm of this one over 12 s.

**Traps for a translation**

- Use double precision and no fused multiply-add. The table of the unevenness comes from a random generator in rounded doubles, not in 64-bit integers: `s = (double)((uint32_t)(uint64_t)(s * 1103515245.0 + 12345.0) & 0x7fffffff)`. Until that is right, compare with `p4: { rough: 0 }`.
- Steps of 1/240 s change the lap by 2 ms and leave hits into the tyres as they are. With 1/120 s the walls react differently.
- Do not mix it with the rigid bodies of an engine: two solvers on one body fight. Step this code yourself, place the finished kart.
- `Locator` starts from the last known place. After a jump call `reset()` or `place()`.
- After a change of any number in `P4` run `tools/learn_steer.mjs`. Otherwise `PlanDriver` leaves the line and these values say nothing.

## 8. Computer drivers, race day, online races

### Computer drivers

They sit in the same kart as the player: a wheel angle and two pedals, no extra grip, no rails. The same seed gives the same race.

1. At the start `lines.js` measures the kart: possible side force, pull and braking at 24 speeds (0.5 s of work, spread over the loading time). From this `Path.speeds()` calculates speeds along any path. Nine corners get five lines each: inside, outside, early, late, wide.
2. About 18 times a second a driver looks where everybody will be in the next 5 s (`outlook()` in `ai.js`) and chooses a line and speeds for the next 90 m.
3. 240 times a second hands and feet follow, as well as this person can (`character()`: share of the grip used, spread, reaction time, courage, patience, fairness).

| Class | Skill | Laps alone on the track in s: best, fastest tenth, median, slowest tenth, worst |
|---|---|---|
| novice | 0.02–0.20 | 54.9, 57.0, 59.7, 63.3, 80.7 |
| average | 0.30–0.46 | 50.9, 52.4, 54.0, 55.9, 66.9 |
| club | 0.56–0.68 | 49.6, 50.3, 51.2, 52.4, 66.4 |
| expert | 0.80–0.86 | 49.1, 49.3, 49.6, 50.2, 51.1 |
| elite | 0.95–1.0 | 48.9, 49.1, 49.2, 49.4, 49.8 |

(300 drivers and 600 flying laps per class: laps 2 and 3 of a standing start, 219 kg with kart.) With "close racing", drivers more than 4 s ahead of the person lift earlier, those more than 4 s behind try harder: less than 0.5 s a lap, can be switched off.

Three rules keep the field moving (`ai.js`):

- **Nobody waits for each other.** A kart that has stood for less than 1.2 s and points forward counts as about to go. At a narrow place the one ahead goes first; if he does not, the other one does.
- **Yellow flag for a person** who stands, crawls or has just set off again (below 5.2 m/s or 45 % of the usual speed there, until above 6.5 m/s or 60 %). The others slow down gently (2.2 m/s²), leave room and do not overtake into the gap (`yellow()`).
- **After their own finish** they keep the pace of a person who still races and let him past (`letBy()`).

Tried with simulated people: no jam after the start in 72 race days with a slow person (before these rules 5), 5 in 96 quick races with a quick one (before 17). Into the pits the drivers queue one by one (`tail()` in `day.js`).

### Race day

Every kart has a number for the part of the day it is in (`PART` in `raceday.js`). All decisions are functions of a table with one row per kart; `day.js` carries them out.

| Part | What happens | Limits (`RULE`) |
|---|---|---|
| 0 pits, 1 called, 2 out | a marshal waves the karts out one after another, 20 km/h in the pits | one every 2 s; who does not move becomes a ghost after 10 s |
| 3 warm, 4 quali | warm-up lap, then one timed lap | 160 s until the lap begins, 140 s for it |
| 5 set, 6 box | lap to the grid, stop in the own painted box | 1.2 m deep, 0.5 m to each side, 12°; over the line costs 0.5 to 2.5 s at the start |
| 7 race | five red lights, about 2.5 s after all stand; then green | ends 150 s after the winner |
| 8 back, 9 in, 10 parked | lap back, a marshal shows the lane, park | 75 s from the gate to the lane |

Grid places: `slot()`, one every 1.8 m, in turn left and right. A quick race has only grid, lights and race.

**The finish.** A marshal waves the chequered flag, from 55 m before the leader's finish until 2.5 s after the last one, and the board on the arch fills with the finishing order. `finish.js` reads both from the race alone, so every page shows the same and nothing is sent. On phones the board keeps its painted picture.

**Karts that nobody can hit.** On a race day somebody who has finished and somebody who still races drive through each other, and a ghost through everybody (`solid()` in `raceday.js`). Such a kart looks like every other one and turns to glass only when it comes near: it begins at 14 m, from 7 m down it is all glass. `glass()` in `racing.js` writes the share, 0 to 1, into `gh` of its state. Up to the start it is always glass.

### Online races

- **Who computes what.** Each page computes its own kart and sends it 15 times a second (31 bytes). One page also computes the computer drivers. The server simulates nothing: it passes states on, decides about the room, waves, start, order and result, and drops impossible states.
- **What the others see.** A state is 40 to 200 ms old when it arrives. `net.js` moves it on to "now" with the same physics and the pedals as last seen. A soft spring takes out the error, at most 3 m/s; above 4 m the kart is put in place.
- **Touches.** Each side computes the push on its own screen. Then they compare, and only the missing part is added, so a push counts once on both screens.
- **Clock.** The best of several quick answers of the server. Corrections are bent in slowly (6 ms a second).
- **Lost connection.** After 2 s without news a kart is a ghost that nobody can hit. A place is kept for 15 s. If the page with the computer drivers is lost, another one takes over.
- **The end of a race.** Only the room closes a race, and every page shows its table (`seal()` in `net.js`). A driver hears his place when everybody who was near him at the line has been heard of, at most 18 s later. Laps counted while the line was dead are taken back (`undo()`), laps the room did not accept are said again. Computer drivers still on their way when the last person has finished get a time from their pace (`rest()` in `netfmt.js`). Tried with lines that die or stick right at the finish: in 110 of 112 race days all pages showed the right table (before: 71), two ran into the time limit of the test.
- **Rooms** have a code of four letters, no accounts. For tests, `LocalRoom` and `fake(n)` in `net.js` run a room with bad lines inside one Node process.

## 9. Pictures and sound

### Asset packs (HKP1)

`game/assets/` is there after `node build/restore.mjs` (section 2). Every `*.bin` in it is a gzip file. Inside: the letters `HKP1`, the length of the header (32 bit, little endian), a header in JSON, then the arrays. The header lists each array: name, type, numbers per element, count, position, length, encoding, smallest and largest value. x is east, y north, z up, in metres.

| File | Content |
|---|---|
| `near.bin` (2.0 MB) | 5,121 tyres, belts, bolts, concrete, asphalt, ground (154,000 triangles), height map, tufts of grass |
| `struct.bin` (2.4 MB) | fences, buildings, bridges, signs in 46 blocks: 182,000 triangles, colour and roughness per point |
| `kart.bin` (6.5 MB) | kart with driver in 5 levels (266,000 to 2,850 triangles), 17 bones, arms in 15 positions of the wheel |
| `hands.bin` (4.4 MB) | arms, hands, gloves and sleeves of all drivers: 3 body sizes, 15 positions of the wheel |
| `people.bin` (0.2 MB) | four marshals, one of them with the chequered flag, 52 bones |
| `plants.bin` (2.0 MB) | 118 variants of plants in 22 groups (gum, spruce, flax, lawn …) and where they stand (about 67,000 places, stones included) |
| `far.bin` (2.9 MB) | sky, mountains, valley, distant trees and houses |
| `light.bin`, `lut48.bin` | light and shade on the ground; film colours as a table of 48 × 48 × 48 |
| `tex/*.avif` | 24 textures. Phones get WebP at half size |
| `podium.*` | rendered film of the podium with masks for the drivers' colours |

`tools/gpk_read.py` reads any pack in Python: `read(path)` gives the header and numpy arrays. `python3 tools/struct2obj.py` turns everything built into one OBJ file and is the pattern for the others; the files in `gfx/` that use a pack show how its arrays fit together. Normals are two signed bytes (octahedral), colours are stored as square roots. **Some pieces of `kart.bin` are inside out**, triangles and normals, among them the rod with the small flag on every kart, tubes of the frame and the rim of the steering wheel. The game draws both sides; turn these pieces for an engine that leaves out back faces. There is no converter to glTF. The models were made in Blender with scripts; the Blender files are not in this repository.

### Sound

Nothing is a recording. `kart.worklet.js` runs on the audio thread and computes the engine firing by firing, the drum of the clutch, four tyres (rubbing, then singing at 1.7, 2.65 and 3.6 kHz near the limit, then howling), tyre walls, joints, stones and wind. For every picture `createSound().update(state, dt)` in `sound.js` sends it 27 numbers, among them revs, throttle, speed and the slip of each tyre. The engines of the other karts are twelve loops at fixed revs with and without load (`karts.bin`), made with the same code. That is also the easiest way into an engine that only plays samples.

## 10. The lessons that cost the most time

1. **Text over the kart, the wheel or the boards** was the most frequent fault and came back after small changes. Rule: one block of figures, at one place in every view; everything else uses only the space the kart leaves free (`ownBox` in `cams.js`, `free()` in `hud.js`), and a test tries all views and screen shapes (`onkart.cjs`).
2. **The racing line is part of the road and lies still.** Rule: only its colour answers to the speed (`guide.js`).
3. **Pure simulation is the default.** Rule: help is a switch that everybody can see, changes only wheel and pedals, never the physics (`assist.js`), and has its own list of laps.
4. **Plants and hands were judged too kindly, twice.** Rule: judge a picture only beside a photo and the last version, by somebody who does not know which is which.
5. **A white page, only on Windows.** Browsers there translate shaders to Direct3D, which refuses `textureLod` on a shadow map in a vertex shader. Rule: use the macros in `gfx/glsl.js`, let a test search every shader (`direct3d.test.mjs`), try real Windows early.
6. **One-off work makes the hitches**, not the load of every picture: a sign painted at the finish, the first use of a shader, code that runs for the first time. Rule: do it behind the loading page (`firstDraws` in `world.js`), while people wait (`rehearse()` in `net.js`), or in slices of a few milliseconds.
7. **Two surprises of phones.** A canvas is empty after a change of size: black flashes. Low power mode looks like a slow game. Rule: change the size only directly before drawing (`main.js`); first find out how many pictures the device allows (`tune.js`).
8. **One race proves nothing.** All lap times were wrong for a while because two parts of `race.js` used the same field; no single race looked odd, the statistics did. The network test was green with its one seed; with 20 seeds the same version passed 4 of them. Rule: seeds for every kind of chance, many races, sums that must add up (`race-stats.mjs`; `W0=7 node test/net-robust.test.mjs`).
9. **Tests with invented situations missed faults between two parts**, each of them right. Rule: also play the whole game with simulated people, from the first page to the end of a race day (`race-day.mjs`, the `*.cjs` files).
10. **A message into a dead line is lost without an error.** Rule: never build a state from single messages alone; compare complete lists after a new connection (`agree()` in `net.js`).
11. **Two computers must not answer the same question.** Every page closed the race by itself, from what it had heard; with bad lines the tables differed. Rule: one place decides and says so: the room about laps, places and the end of a race, the page that drives a kart about whether it is solid (`veil` in `netfmt.js`). Rules that both sides need are exact copies of files without side effects (`raceday.js`, `netfmt.js`).
12. **Stored settings can be damaged or old.** One broken number can give a black picture for good; a new start value has no effect where the old one is stored. Rule: check every value when loading, give every new start value a numbered step (section 3).
13. **Names, not places, when a texture atlas moves.** In one version 18 of 56 far pictures of plants stood in the place of another plant: a distant spruce was a round leafy tree. No test noticed. Rule: find pictures by the name of the plant, and compare the finished file with the plants themselves, not with the list it was made from.
14. **A mask that decides about shadows needs a soft edge.** One told whether a shadow moves or lies still. Its edge was hard, so neighbouring points of one shadow got different answers, and the smoothing drew a bright jagged line between them. Rule: let such a mask fade, here over 40 cm (`manS()` in `gfx/glsl.js`).
15. **The fastest calculated lap is not the best plan.** Rule: calculate several styles with few, clear actions, let an independent simulator drive each some hundred times with human timing errors, then choose (`src/lap/styles.py`).

## 11. Weak points

All tests ran without a graphics card and with simulated controllers, wheels, phones and lines. Sound was checked by its numbers, not by ear.

**Physics**
- Speed, engine and sound come from one on-board video on a dry track. The grip was chosen so that it fits the side force in this video and two known lap times. Dust, asphalt, lawn, tyre walls, contacts, centre of gravity and inertia are estimates. Nobody has reported a lap driven to this plan on the real track.
- **The track is modelled as flat and smooth.** No height survey covers it. By report the real one has no slopes or dips but plenty of bumps, above all on the back straights. They are not measured, and they are missing here.
- **The joints between the concrete slabs are placed by a rule, not measured.** You feel and hear them, but places and strength are invented.
- Early throttle may be punished too little: 5 m too early in all six places costs 0.9 s a lap here, 2.2 s in an older independent study. Which is right is not known. Work on the tyres should start here.
- After a slide the kart gains speed a little too fast: 1.3 km/h on average at the end of the six slides in the video. Against the older model it is 0.75 km/h slower at the exit of turn 8, and with full throttle at 30 km/h it corners up to 0.10 g harder.
- The inside rear wheel gets light but never leaves the ground; real karts lift it. A kart that rolls along a tyre wall at a small angle stays pressed against it.

**Driving and races**
- There is no force feedback; browsers offer none for wheels. The arrows, the standard on phones, cost about 3 s a lap against the stick (a simulated person, best lap in half an hour: 53.9 and 50.5 s).
- Of 96 simulated quick races with a quick person 5 had a jam after the start. In 2 a driver stood for up to 20 s: a marshal had set him down right beside the tyres, and with full lock a kart reaches only 0.35 m/s in 3 s. For the same reason a kart can creep for about 4 s after a pile-up.
- Two players on one screen: karts that have finished look solid, although one drives through them.

**Online**
- Somebody loads the page again on the way home after a full race: in about 1 of 9 tries two karts stand in each other in the lanes until the next race.
- Twelve people and a line slower than 200 ms: two distant karts can stand in each other for up to 1.4 s on that screen.
- In the lobby the list can move under the finger when somebody comes or goes.
- Some networks let no online race through; the game gives up after about 10 s and says so. No login: names can be used twice, and lap times are only checked for being possible.

**Picture**
- From very near: the fingers of a fist, faces and clothes of the marshals, small gaps at elbow and armpit of the sleeves, hard edges on the trees beside the road.
- Far plants are set for this evening sun (`FSUN`, `FL` in `gfx/cards.js`); with a higher sun they come out too bright. Two of the five forms of gum tree get visibly lighter or darker when they change to the far picture. On phones, golden bushes are greener far away than near; on the lowest level some distant trees look coarse, and junipers that pass close by show large pointed branches.
- A kart right in front of the camera fades, its shadow stays. The shadow of the pole at the way into the pits has an edge like a comb when you drive past fast. The bend at metre 115 shines white in the low sun.
- The film of the podium shows the suits of an older version. On phones the small line at the top can touch the painted board on the arch.

**Code and devices**
- One track only (section 6). Very long lines and short names. Comments are good, but some are out of date or name scripts that are not in this repository.
- **Only one real steering wheel has been tried:** a Thrustmaster, by a player, and it worked well. With a wheel of an unknown maker the axis may come out mirrored; the set-up page lets you repeat it.
- **Real controllers, phones and graphics cards are known from single reports of players only.** Controllers drive well by these reports; dead zones, vibration and the feel of the stick were set with a simulated one.
- Windows gives the browser the weaker of two graphics chips until it is told otherwise. One laptop showed 40 to 80 pictures a second on Ultra with the strong one, 5 with the other.

## 12. Sources, licences, credits

| What | Source and licence | What you must do |
|---|---|---|
| Aerial photos (outline of the track, ground) and the national 8 m height model (far landscape) | LINZ Data Service, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | keep this credit in the game and its documentation: "Contains data sourced from the LINZ Data Service and licensed for reuse under CC BY 4.0. Aerial photos: Woolpert, Landpro and Aerial Surveys for the Otago Regional Council and the Central Otago District Council. Height model: Geographx." |
| Body shapes of drivers and marshals | [MakeHuman](http://www.makehumancommunity.org), CC0 | nothing |
| three.js 0.188; esbuild 0.28 (build only) | MIT | ship the licence text of three.js (see below) |
| Font Inter 4.0, © 2016 The Inter Project Authors | SIL Open Font License 1.1 | ship the licence text (see below), do not sell the font alone |
| Code, models, textures, sounds, film, without the signs and logos | made for this project; there is no licence file | ask the owner of the repository |
| Signs, logos, names | belong to their owners | see below |

`game/build/licences.txt` holds these credits and licence texts. The build puts it into the game (*Settings, About, Licences*) and beside the web version (`licences.txt`). Keep it up to date when something new comes in.

Signs, logos and names on the track belong to their owners. They were redrawn from sight and are shown because they stand there. The project is not affiliated with the track, the maker of the karts or any other company. **Whoever reuses the material elsewhere asks these owners, or replaces the signs and names.** The on-board video that was measured belongs to somebody else and is not in the repository. Facts about track and karts: public pages, see `README.md`.

## 13. How the work was organised

- Every file has one owner; the areas are physics, racing, network, picture, sound and controls. Changes are made against a frozen version and handed over as patches. One place puts them together, tests and releases.
- Parts agree first on what they exchange: the fields of `state` and of `Kart`. New fields are added, old ones keep their meaning. Every part runs alone, in Node or in the grey world of `greybox.js`.
- A fault gets a test before it is repaired. Somebody who did not build it looks at the whole game before every release. Notes get out of date within days: in doubt the code is right.
