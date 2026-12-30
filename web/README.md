# Kart Away, web version

One small Cloudflare Worker: it serves the game (`public/`) and the shared top 10 (`/api/board`, `/api/lap`, `/api/lap/help`, `/api/ghost`). Times, names and ghosts live in a D1 database. Races over the network run through one Durable Object per room (`src/lobby.js`, rules in `src/netfmt.js` and `src/raceday.js`). How page and server work together: [HANDOVER.md](../HANDOVER.md).

## Set up once (about 5 minutes)

The settings live in `wrangler.jsonc` in the main folder of the repository, so nothing has to be typed.

1. Open https://dash.cloudflare.com/?to=/:account/workers-and-pages and sign in.
2. Click **Create application**.
3. Click **GitHub**.
4. In the GitHub window: **Only select repositories**, pick `go-kart-highland`, install.
5. Back in Cloudflare: click `go-kart-highland` in the list.
6. Change nothing, click **Save and Deploy**. If a branch is shown, choose the one that holds the finished game. The D1 database is created automatically.

The page then lives at `https://kartaway.<your-subdomain>.workers.dev`. Every later push to this branch updates it.

(The settings in this folder are for a set-up with root directory `web`.)

## Looking after the board

Cloudflare dashboard, **Storage & Databases**, **D1**, open the database, **Console**:

- Remove one driver: `DELETE FROM best WHERE key = 'name in lower case';`
- Start again from zero: `DELETE FROM best; DELETE FROM laps;`
- Laps with driving help are a list of their own: the same commands with `best_aided` and `laps_aided`.

Unofficial fan-made simulator. Not affiliated with Highlands Motorsport Park. Signs and logos belong to their owners.

Contains data sourced from the LINZ Data Service and licensed for reuse under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Aerial photos: Woolpert, Landpro and Aerial Surveys for the Otago Regional Council and the Central Otago District Council. Height model: Geographx.
