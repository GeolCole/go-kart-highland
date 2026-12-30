# Kart Away: the racing line for the Highlands outdoor kart track

A private, unofficial fan project about the outdoor kart track in Cromwell, New Zealand: the fastest line, a film of the perfect lap, and a browser game. Not affiliated with Highlands Motorsport Park.

How it works inside, how to build, test and change it, and which parts are worth reusing: [HANDOVER.md](HANDOVER.md).

## The race pack (`outputs/`)

| File | What it is |
|---|---|
| `1_Racing_Line_Plan_A3.pdf`, `1_Racing_Line_Plan.png` | Plan of the track with the line, lift and brake marks, speeds (1:500 on A3) |
| `2_Lap_Guide.pdf` | The lap corner by corner, plan for a ten-minute session, cost of typical mistakes |
| `3_Phone_Card.png` | The six marks on one phone screen |
| `3b_Phone_Card_Damp.png` | The same for a damp track |
| `track/` | The digitised track: edges, centre line and racing line (GeoJSON, DXF, CSV; NZTM and local metres) |

Target lap: **48.6 s** in the dry. Six lifts, two of them with a 0.4 s tap of about 20 % brake, everything else flat out.

## The game

Version 1.0. Play it at https://kartaway.colebrown-nz.workers.dev/ in a browser on a computer, tablet or phone (iPhone and iPad need iOS 16.4 or newer), with an Xbox or PlayStation controller, a steering wheel, a keyboard, your thumbs or by tilting the phone.

- Time trial with a ghost kart, medals and a shared leaderboard; laps with driving help have a list of their own.
- Races against up to eleven computer drivers from novice to champion, online races for up to twelve people, a family challenge that passes one controller around, and two players on one screen.
- A race day as at the track: a marshal waves you out of the pits, one lap to warm up, one lap that counts, then you drive to your own grid box, race until the chequered flag, and drive back into the pits for the podium. Or a quick race that starts on the grid.
- The racing line lies fixed on the track. Only its colours follow your speed: full throttle, foot off, or brake when you are really too fast for the next corner. It can show the whole line, only the braking, or nothing.
- Four camera views: first person with or without the steering wheel in the picture, and a high or a low follow camera.
- Steering wheels such as Thrustmaster T248, T300 and TX or Logitech G29, G920 and G923 can be set up in the settings. One real Thrustmaster has been tried by a player, all others only as simulated devices. There is no force feedback.
- Your own driver: build, size, helmet, clothes, gloves and 24 colours, plus the colour and number of the kart.
- Every display, the racing line and the driving help can be switched off. The standard setting is the plain simulation.
- What is not good yet: [the list of weak points](HANDOVER.md#11-weak-points).

Where it is:

- `web/` is what Cloudflare serves: the finished game (`public/`), the Worker with leaderboard and lobby (`src/`). Every push to the connected branch publishes it.
- `game/` holds the source: physics, controller, sound, graphics, race engine, tests, build script.

## How it was made (`src/`)

| Folder | Content |
|---|---|
| `src/lap/` | Digitising the track from LINZ aerial photos, minimum-lap-time optimisation, checks with a second simulator. `newtrack.py` works out line and speeds for any other outline |
| `src/video/` | Reading speed, engine revs, yaw and cornering force from one on-board video |
| `src/plan/` | Plan, guide and phone cards |
| `src/scene/`, `src/film/` | The film: scene, cameras, rendering, grading, overlays |

The scripts show how it was done. Except for `newtrack.py` they expect a work folder at `/work` with the aerial photos, the video and the 3D models, which are too large for this repository or belong to somebody else.

## How far to trust it

- Track edges come from aerial photos at 10 to 15 cm per pixel; two years agree to about 6 cm.
- Speed, engine power and sound come from one on-board video of this track. The grip was chosen so that it fits the side force in this video and two known lap times. If the grip is 5 % lower, the lap is about 0.6 s slower.
- The track is modelled as flat; its heights are not known. Bumps, damp patches and worn tyres are not in the plan. The joints between the concrete slabs, which you feel and hear in the game, are placed by a rule, not measured.
- Nobody has driven this plan yet. Use it at your own risk and follow the track's own rules.

## Sources and rights

Contains data sourced from the LINZ Data Service and licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Aerial photos: Woolpert, Landpro and Aerial Surveys for the Otago Regional Council and the Central Otago District Council. Height model: Geographx. (The height model is used for the mountains around, not for the track.)

- Speed and sound: one on-board video of a lap on this track. It belongs to its maker and is not in this repository.
- Body shape of the drivers: [MakeHuman](http://www.makehumancommunity.org), CC0. Libraries: [three.js](https://threejs.org) and [esbuild](https://esbuild.github.io), MIT. Font: [Inter](https://rsms.me/inter/), SIL Open Font License 1.1. The licence texts are in `game/build/licences.txt` and in the game under Settings, About, Licences.
- Track and kart facts: [Highlands](https://www.highlands.co.nz/go-karts), [RiMO EVO6](https://en.rimo-germany.com/technical-data-of-the-evo6.html).
- Signs, logos and names on the track and the karts belong to their owners.
- Everything else was made for this project. There is no licence file: whoever wants to use something from here asks the owner of the repository.
