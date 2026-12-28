# Highlands Kart, web version

One small Cloudflare Worker: it serves the game (`public/`) and the shared top 10 (`/api/board`, `/api/lap`, `/api/ghost`). Times, names and ghosts live in a D1 database.

## Set up once (about 5 minutes)

1. Open dash.cloudflare.com and go to **Workers & Pages**, then **Create application**.
2. Connect **GitHub** and pick the repository `go-kart-highland`.
3. Fill in:
   - Project name: `highlands-kart`
   - Production branch: `claude/peaceful-archimedes-rbzlnl`
   - Build command: leave empty
   - Deploy command: `npx wrangler deploy`
   - Root directory (under advanced settings): `web`
   - Builds for other (non-production) branches: **off**
4. **Save and Deploy**. The D1 database is created automatically.

The page then lives at `https://highlands-kart.<your-subdomain>.workers.dev`. Every later push to the branch updates it.

## Looking after the board

Cloudflare dashboard, **Storage & Databases**, **D1**, open the database, **Console**:

- Remove one driver: `DELETE FROM best WHERE key = 'name in lower case';`
- Start again from zero: `DELETE FROM best; DELETE FROM laps;`

Unofficial fan-made simulator. Not affiliated with Highlands Motorsport Park.
