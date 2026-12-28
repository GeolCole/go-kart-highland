# Kart Away, web version

One small Cloudflare Worker: it serves the game (`public/`) and the shared top 10 (`/api/board`, `/api/lap`, `/api/ghost`). Times, names and ghosts live in a D1 database. Races over the network run through one Durable Object per room (`src/lobby.js`, rules in `src/netfmt.js`).

## Set up once (about 5 minutes)

The settings live in `wrangler.jsonc` in the main folder of the repository, so nothing has to be typed.

1. Open https://dash.cloudflare.com/?to=/:account/workers-and-pages and sign in.
2. Click **Create application**.
3. Click **GitHub**.
4. In the GitHub window: **Only select repositories**, pick `go-kart-highland`, install.
5. Back in Cloudflare: click `go-kart-highland` in the list.
6. Change nothing, click **Save and Deploy**. If a branch is shown, it should be `claude/peaceful-archimedes-rbzlnl`. The D1 database is created automatically.

The page then lives at `https://kartaway.<your-subdomain>.workers.dev`. Every later push to the branch updates it.

(The settings in this folder are for a set-up with root directory `web`.)

## Looking after the board

Cloudflare dashboard, **Storage & Databases**, **D1**, open the database, **Console**:

- Remove one driver: `DELETE FROM best WHERE key = 'name in lower case';`
- Start again from zero: `DELETE FROM best; DELETE FROM laps;`

Unofficial fan-made simulator. Not affiliated with Highlands Motorsport Park.
