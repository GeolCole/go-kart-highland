# Kart Away: the racing line for the Highlands outdoor kart track

A private, unofficial fan project about the outdoor kart track in Cromwell, New Zealand: the fastest line, a film of the perfect lap, and a browser game. Not affiliated with Highlands Motorsport Park.

## The race pack (`outputs/`)

| File | What it is |
|---|---|
| `1_Racing_Line_Plan_A3.pdf`, `.png` | Plan of the track with the line, lift and brake marks, speeds (1:500 on A3) |
| `2_Lap_Guide.pdf` | The lap corner by corner, plan for a ten-minute session, cost of typical mistakes |
| `3_Phone_Card.png` | The six marks on one phone screen |
| `track/` | The digitised track: edges, centre line and racing line (GeoJSON, DXF, CSV; NZTM and local metres) |

Target lap: **48.6 s** in the dry with an 89 kg driver. Six lifts, two of them with a 0.4 s tap of about 20 % brake, everything else flat out.

## The game

Play it at https://kartaway.colebrown-nz.workers.dev/ (Xbox or PlayStation controller, or keyboard).

- `web/` is what Cloudflare serves: the finished game (`public/`), the Worker with leaderboard and lobby (`src/`). Every push to this branch publishes it.
- `game/` holds the source: physics, controller, sound, graphics, race engine, tests, build script.

## How it was made (`src/`)

| Folder | Content |
|---|---|
| `src/lap/` | Digitising the track from LINZ aerial photos, minimum-lap-time optimisation, checks with a second simulator |
| `src/video/` | Reading speed, engine revs, yaw and cornering force from an on-board video |
| `src/plan/` | Plan, guide and phone card |
| `src/film/` | Scene, cameras, rendering on several machines, grading, overlays |

The scripts show how it was done. They expect the work folder at `/work` with the aerial photos, the video and the 3D models, which are too large or not ours to share.

## How far to trust it

- Track edges come from aerial photos at 10 to 15 cm per pixel; two years agree to about 6 cm.
- Grip, power and top speed were fitted to one on-board video. If the grip is 5 % lower, the lap is about 0.6 s slower.
- There is no height survey; bumps, damp patches and worn tyres are not in the model.
- Nobody has driven this plan yet. Use it at your own risk and follow the track's own rules.

## Sources

Aerial photos: LINZ Data Service, sourced from Otago Regional Council and Landpro, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Body shape of the drivers: [MakeHuman](http://www.makehumancommunity.org), CC0. Track and kart facts: [Highlands](https://www.highlands.co.nz/go-karts), [RiMO EVO6](https://en.rimo-germany.com/technical-data-of-the-evo6.html).
