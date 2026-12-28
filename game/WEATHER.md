# Kart Away 0.11 and later: living sky, rain, snow (plan by MAIN, 28 Dec 20:00 UTC)

What the user asked for, in their words: time of day and clouds that change by themselves "over playing 5 or 10 min"; "awesome lighting";
rain and snow "with full particle effects, settling on the ground, volumetric lighting"; "rain and snow would be rarer of course";
"dynamic track changes, as it starts to rain, and ends and goes sunny"; "if snow gets falling thick, would it settle more? Same with rain?
Could have drizzle, and heavy. Also imagine how the track will look once rain ends, tracks wet, and sun comes out."
There is no deadline for the game. Quality first, frame rate on phones close behind.

What I promised them:
- It changes by itself (Dynamic, the default) and can be locked in the settings.
- The sunny evening of today stays exactly as it looks now (locked to Sunny + Evening: difference to 0.9 at six fixed cameras at most 1/255).
- One day in about ten minutes: sunrise, midday, golden evening, dusk; dark night is skipped.
- Real 3D clouds with drifting shadows. Rain now and then, snow rarer.
- Less grip in the wet; where karts drive it dries first; computer drivers and the coloured line adjust; online everybody has the same weather.
- The leaderboard stays fair: rain and snow only make you slower, never faster than dry.
- Drizzle darkens the concrete, a little less grip. Heavy rain: puddles in low spots, spray behind the karts, drops bouncing.
- Light flurries only dust grass and tyre tops. Thick snow builds up on grass and gardens first, then on the concrete; karts press tracks that slowly fill again; it melts to slush, then water; the track clears first.
- After rain: low sun under dark clouds, wet track lit gold, mirrors in the puddles, glowing spray, steam, a lighter dry line with more grip, wet edges stay slippery.

## 1. One truth: src/weather.js (WEATHER). Pure JS, no DOM, runs in node
`new Weather({ seed, weather, time })`, `w.at(t)` with t = seconds since the start of this weather (fixed steps of 0.25 s inside, so the same seed and t give the same
numbers on every device; jumping to t = 3600 must take less than 20 ms, e.g. by saving the state every 60 s). It returns one re-used object:

| field | unit | meaning |
|---|---|---|
| az, el | degrees | sun, clockwise from north. Real sun path for Cromwell (45.04 S, 169.2 E) on 29 December: rises at 124, noon 0 with 68 up, sets at 236. Today's picture is az 254, el 17 |
| day | 0..1 | place in the ten-minute day |
| cover, dens, type, high, base | 0..1, 0..1, 0..1, 0..1, m | share of sky covered; how thick and dark; 0 fair-weather heaps .. .5 broken sheets .. 1 closed rain layer; thin high streaks; height of the cloud base |
| wx, wy, gust | m/s | wind at the clouds (three to four times the real speed looks alive), gusts at the ground 0..1 |
| rain | mm/h | 0; drizzle .3 to 1; rain 2 to 6; heavy 10 to 25 |
| snow | mm/h as water | 0; flurries .2 to .6; thick 1.5 to 4 |
| temp | deg C | for the kind of flakes, melting, breath, steam |
| fog | 1/m | extinction near the ground: clear 1/60 km, heavy rain 1/2.5 km, thick snow 1/0.6 km, valley mist at sunrise |
| flash | 0..1 | distant sheet lightning in heavy rain only: soft, at most once in 20 s, never flickering |
| soak | 0..1 | how far the concrete has soaked itself dark (fills in a minute of drizzle, dries last) |
| film | mm | water standing on clean flat concrete, 0 to .5 |
| pool | 0..1 | how full the puddles are |
| snowG, snowT | cm | snow on grass and gardens (up to 8), on concrete nobody has driven on (up to 3) |
| slush, steam | 0..1 | melting snow; steam when the sun returns onto wet warm concrete |

Day: the clock runs slower in the beautiful hours. About 600 s: dawn (el -6 to 0) 45 s, morning gold (0 to 15) 110 s, day (up to 68 and down to 15) 200 s, evening gold (15 to 0) 175 s,
dusk (0 to -7) 50 s, deep blue 20 s. No jumps anywhere, speed changes smoothly. t = 0 is today's evening (az 254, el 17). It stands still while the player sits in the pits.
Spells: a chain of clear, few clouds, broken, grey, drizzle, rain, heavy rain, flurries, thick snow, clearing, drawn from the seed with believable neighbours (clouds build up for a minute before the first drop;
heavy rain never out of a blue sky). In ten minutes: rain in about one of three, snow in about one of ten, never in the first three minutes. A rain spell lasts two to four minutes and
likes to end in the evening gold (choose the moment so that at least half of all rain spells end with the sun between 4 and 20 degrees: that is the picture the user imagines).
Locks: weather 'dynamic' | 'sunny' | 'cloudy' | 'drizzle' | 'rain' | 'snow'; time 'dynamic' | 'morning' | 'noon' | 'evening' | 'dusk'. A lock on rain begins with a track that is already wet, a lock on snow with snow on the ground.

## 2. The track under the wheels: src/ground.js (WEATHER)
A strip along the centre line: cells of 2 m x 0.5 m from wall to wall, for each: water film (mm), snow (cm), packed (0..1). `ground.step(dt, w)`: rain and snow add, sun, wind and warmth take away,
`ground.pass(s, n, v)` for every wheel of every kart: throws water and snow aside. So a dry line appears where karts really drive, and with one kart it takes longer than with twelve.
`ground.wheel(s, n, out)` for the physics: { film, pool, snow, packed }. `ground.data` (Uint8Array RGBA, cells) for the picture: GRAPHICS uploads it four times a second and blurs the edges with noise.
Puddles: one map `low` (0.4 m per pixel, made at build time: real ground height, sagging slab corners, along the tyre walls, before the arch), used by the shader and by `setPuddles()` in physics4.js: what you see is what you feel.
Late joiners and locks: `ground.fill(w, karts)` gives a plausible state without history.

## 3. Physics (WEATHER, in physics4.js and assist/plan data together with their owners)
The wet model is there (k.wet, WET). New: film, puddle and snow per wheel; the shape of the tyre curve from the mean of the four.
- share of dry grip: soaked but no film .90; film .1 mm .80; .2 mm .70; .4 mm and more .58; puddle takes up to 40 % off; the rubbered line loses 10 % more than clean concrete, so the wet line is off the rubber.
- snow: loose .34, packed .28, slush .45; drag grows with depth (3 cm: about 60 N per wheel). Slides must stay catchable: wide, soft peak. It should be a laugh, not a punishment: a careful beginner must get round.
- never more grip than dry, not even on a dry line in the sun.
- braking and speed plans for grip 1, .8, .6, .35 (lift and brake points) and blending between them: for the coloured line, tips, driving help and computer drivers. `vplan.py` in $S/py did this for the race pack: 48.6 s dry, 51.5 s at .8, 56.5 s at .6.

## 4. The sky: src/gfx/sky.js (SKY, a new helper), used by GRAPHICS
- Air: tables after Hillaire 2020 (transmittance, multiple scattering, sky view), ozone, half-float targets, WebGL2 without extensions beyond colour-buffer half float.
- Clouds: really ray-marched volumes (Perlin-Worley 3D noise made at start, detail noise, weather map; Beer's law with several scattering octaves, two-lobe phase function, sky light from above and ground light from below, powder look), a second thin high layer.
  Drawn into a panorama of the sky, some tiles in every picture, never more than a fixed budget; the last two finished panoramas are blended and each moved on with the wind, so nothing jumps. The kart turns fast: that is why a panorama and not the screen.
  Resolution: PC 4096 x 1024, phone 2048 x 512 with more lines near the horizon; fine edges added when it is shown. The distance shows: clouds to 40 km fade into the haze.
- Shafts of light through gaps in the clouds, rain curtains hanging below dark clouds in the distance, a rainbow where physics puts it (42 degrees round the point opposite the sun, only against rain, with a faint second one).
- Gives back: sun colour and strength at the ground, sky light as 9 numbers (SH), cloud shadow map (track and valley fine, mountains coarse), reflection cube with rough levels, all updated in slices.
- At az 254, el 17 and clear sky it must agree with today's sun (6.8485, 5.2243, 3.1669) and sky light within 3 %, so that the grade fits.
- `sky.finish()` completes everything at once (start, camera tests).

## 5. Light on the ground (GRAPHICS)
- Sun shadow of the still scene: drawn again in slices while the sun moves, old and new map blended by dither; no visible steps. Bounce light from sunlit ground follows. In the locked evening the baked map as today.
- Mountains: colour without light, normals, and horizon angles in twelve directions, so that their own shadows creep over the valley at sunrise and sunset, and cloud shadows drift over them.
- Exposure: concrete in the sun stays about where it is now in the picture; dusk and storm may be darker (up to -.8 stops), snow brighter. Slow eyes: about two seconds.
- Shafts and glow in the air near the track: ray-marched at low resolution against the sun shadow map, with haze, rain mist, spray and dust in it.

## 6. Wet, puddles, snow on surfaces (GRAPHICS)
- Wet: porous things get darker (concrete, soil, bark, cloth), then smooth and mirror-like where the film covers the grain; joints and low spots first, high grain last. Rings of drops in puddles, tiny crowns on the film.
- Mirrors: what stands beside the track must appear in the wet track: karts, tyre walls, boards, arch, trees, sky. Mirrored low-detail pass or screen-space rays, whichever is steadier and cheaper; phoneLow may use the reflection cube alone.
- Drying: light patches grow from the high grain, the dry line has ragged edges, joints stay dark longest.
- Snow by exposure (what is under trees, boards and the arch stays free), on every upward face, grass tips look out until it is deep, soft caps on tyres, stones and board edges, sparkle in the sun, blue in the shade; tyre tracks with pressed edges at 4 cm per pixel; slush glassy grey.
- Kart and driver get wet too: darker cloth, beads and streaks on helmet and bodywork, snow on lap and helmet if they stand still.

## 7. In the air: src/gfx/precip.js (SKY, after the sky)
- Rain near the camera as streaks with the right slant and length for kart speed, wind and shutter; bright against the sun; none under the arch and the pit roof (height map from above). Farther away sheets of rain with depth. Drizzle: fine and slow, not just less rain.
- Splashes near the camera; spray from every kart by film depth and speed squared, thrown up by the wheels, hanging behind; lit through by the low sun. Drops on the visor in first person that run back with the wind (own switch).
- Snow: flakes of different size that sway and are carried round the kart by its wind, thick or thin, far veil; swirls behind karts. Steam over the wet concrete when the sun returns.

## 8. Others
- RACE: computer drivers choose speed and line from the grip under them; beginners are too brave in the first wet lap, the best find the grip off the rubber. Nobody crashes en masse at the first drops.
- SOUND: rain on helmet, ground, pit roof (three strengths, no loop to be heard), hiss of wet tyres, spray, soft thunder with the right delay, wind; birds in the morning, crickets at dusk; everything muffled in snow, tyres crunch.
- NET: seed, start time and the two choices belong to the room, clock of the server; late joiners get the same weather; replay stores the weather time.
- LEAD: page Weather in the settings (Weather, Time of day, Drops on the visor), start screen shows the current sky, HUD readable on bright snow and at dusk; coloured line and tips from the plans of section 3.
- Laps in any weather count for the shared list, they can only be slower.

## 9. Frame rate
Phones pick their quality by themselves (no menu). In the worst weather at most 3 ms more on an A16, 1.5 ms more in phoneLow and phoneMed on their own phones; PC (RTX 3060 mobile) 4 ms at 1440p.
First things to give up: refresh rate of the sky, number of drops, mirror resolution. Never: a steady picture.

## 10. Order
1. 0.11: sky, clouds, their shadows, time of day (dry). 2. 0.12: rain, wet track, spray, drying, after-rain light. 3. 0.13: snow. Each step is released when it is really good, the next one is worked on meanwhile.

## 11. Proof
Pictures at fixed cameras (chase and first person): sunrise el 4 with mist; noon with heaps of cloud and shadows on the mountains; evening unchanged; dusk el -3; drizzle; heavy rain behind two karts; heavy rain first person;
sun returns onto the wet track with dark clouds and rainbow; dry line; flurries; thick snow with tracks; melting. Look at them at full size against real photographs in your memory of such places and say what is wrong before I do.
Film strips of 60 pictures one after the other at three places: no flicker, no step in clouds, shadows or light. A ten-minute day in 60 pictures as an overview.
