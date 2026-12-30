# Kart Away: the racing line for the Highlands outdoor kart track

A private, unofficial fan project about the outdoor kart track in Cromwell, New Zealand: the fastest line, a film of the perfect lap, and a browser game. Not affiliated with Highlands Motorsport Park.

## The race pack (`outputs/`)

| File | What it is |
|---|---|
| `1_Racing_Line_Plan_A3.pdf`, `.png` | Plan of the track with the line, lift and brake marks, speeds (1:500 on A3) |
| `2_Lap_Guide.pdf` | The lap corner by corner, plan for a ten-minute session, cost of typical mistakes |
| `3_Phone_Card.png` | The six marks on one phone screen |
| `track/` | The digitised track: edges, centre line and racing line (GeoJSON, DXF, CSV; NZTM and local metres) |

Target lap: **48.6 s** in the dry. Six lifts, two of them with a 0.4 s tap of about 20 % brake, everything else flat out.

## The game

Play it at https://kartaway.colebrown-nz.workers.dev/ in a browser on a computer, tablet or phone (iPhone and iPad need iOS 16.4 or newer), with an Xbox or PlayStation controller, a steering wheel, a keyboard, your thumbs or by tilting the phone.

- Time trial with a ghost kart, medals and a shared leaderboard; laps with driving help have a list of their own.
- Races against up to eleven computer drivers from novice to champion, online races for up to twelve people, a family challenge that passes one controller around, and two players on one screen.
- A race day as at the track: a marshal waves you out of the pits, one lap to warm up, one lap that counts, then you drive to your own grid box, race, and drive back into the pits for the podium. Or a quick race that starts on the grid.
- The racing line lies fixed on the track. Only its colours follow your speed: full throttle, foot off, or brake when you are really too fast for the next corner. It can show the whole line, only the braking, or nothing.
- Four camera views: first person with or without the steering wheel in the picture, and a high or a low follow camera.
- Steering wheels Thrustmaster T248, T300 and TX and Logitech G29, G920 and G923 are set up in the settings (tested with simulated devices only, no force feedback).
- Your own driver: build, size, helmet, clothes, gloves and 24 colours, plus the colour and number of the kart.
- Every display, the racing line and the driving help can be switched off. The standard setting is the plain simulation.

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
