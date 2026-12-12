# Auto Rush accounts API

Google sign-in and cloud saves for the game on autorush.autos. It is a
Cloudflare Worker with a D1 (SQLite) database, deployed together with the site
by the same `wrangler deploy` (see `../wrangler.jsonc`): the Worker answers
`/api/*`, and every other address is a static file from the Vite build.

The game's side is `src/account/` (sign-in state, sync, merging) and
`src/ui/account/` (the top-right button and its dialog).

## Layout

```
api/
  src/
    index.js               Worker entry: /api/* → router; anything else → static assets
    router.js              exact path + method routing
    http.js                JSON answers, HttpError, reading request bodies
    config.js              settings from the Worker's environment; "not set up yet" (503)
    lib/base64url.js       JWT encoding
    auth/
      google.js            checks Google ID tokens (RS256 against Google's keys)
      session.js           our session tokens (HS256 JWT signed with SESSION_SECRET)
      requirePlayer.js     Authorization: Bearer → the signed-in player
      requireAdmin.js      Authorization: Bearer → the admin password (ADMIN_TOKEN)
    db/
      index.js             database(config): configured, and tables up to date
      migrate.js           applies schema migrations the database hasn't had yet
      migrations/          one file per schema change, never edited once shipped
      players.js           players table
      saves.js             saves table (revision-checked writes)
      stats.js             the admin page's numbers (India's days)
    routes/
      meta.js              GET /api/health, GET /api/config
      auth.js              POST /api/auth/google
      save.js              GET, PUT /api/save
      account.js           DELETE /api/account
      admin.js             GET /api/admin, GET /api/admin/stats
    admin/page.js          the admin page (one self-contained HTML string)
  test/
    helpers/               D1 on Node's built-in SQLite, test signing keys, in-process Worker
    *.test.js              run by `npm test`
  wrangler.local.jsonc     config for running it on this machine (npm run api, browser tests)
```

## Addresses

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/health` | | `{ ok: true }` |
| GET | `/api/config` | | `{ signIn, googleClientId, signInBonus }`: `signIn` is false until the setup below is done; `signInBonus` is the points a first sign-in brings (500, `SIGN_IN_BONUS` in `src/config.js`) |
| POST | `/api/auth/google` | `{ credential, bonus }` (Google's ID token; `bonus: true` from a game that adds the sign-in bonus) | `{ created, token, player, save, bonus }` (`created`: a new account; `bonus`: the sign-in bonus, paid once per account, 0 after that) |
| GET | `/api/save` | | `{ save, token? }` (`token`: a renewed session, when it was a week old) |
| PUT | `/api/save` | `{ rev, data, pushId }` | `{ rev }`; 409 `{ error, save }` if another device saved first; 429 if saving more than once a second |
| DELETE | `/api/account` | | 204 |
| GET | `/api/admin` | | the admin page (holds no data; asks for the password) |
| GET | `/api/admin/stats` | | `{ today, totals, daily, latest, top, reports }` with `Authorization: Bearer <ADMIN_TOKEN>` (`reports`: `{ week, list }`, the newest 100 players' reports) |
| POST | `/api/reports` | a player's report, as the race server sends it (`server/app/moderation.py`) | 201 `{ id }`, with `Authorization: Bearer <REPORTS_KEY>`; 404 while `REPORTS_KEY` isn't set. Reports older than 90 days are deleted as new ones come in |
| POST | `/api/prizes` | `{ reward, device, fight: { ms, diff } }` (an event's auto won; session token optional) | 201 `{ reward, pass, at, kept: false }` a new win, 200 `{ …, kept: true }` one this device or account had; 403 `closed` outside the event (`src/progress/prizes.js`: its days plus 3); 503 while `PRIZE_KEY` isn't set. Any page may ask (CORS `*`) |
| GET | `/api/prizes?device=…` | (session token optional) | `{ prizes: [{ reward, pass, at }] }`: this device's wins, and signed in the account's (a guest's wins on this device join the account) |
| GET | `/api/time` | | `{ now }`: the API's clock, for the event's window where the game has no other (the Android app). Any page may ask |

The save and account addresses need `Authorization: Bearer <session token>`; the admin stats the admin password instead. Errors are
`{ error: { code, message } }` with a stable `code` (`signed_out`, `conflict`,
`too_soon`, `bad_credential`, `not_configured`, `bad_request`, `too_large`…).

The game's own addresses (health, config, sign-in, save, account) also answer
the Android app, whose pages come from `https://app.autorush.autos`
(`APP_ORIGIN` in `src/config.js`; `APP_ORIGINS` overrides it): a preflight
`OPTIONS` gets 204 and every answer carries `Access-Control-Allow-Origin` for
that origin only. The admin and reports addresses never do.

## Data

The tables (`src/db/migrations/0001_players_and_saves.js`, then
`0002_signin_bonus.js`, `0003_reports.js`, `0004_laps.js` and `0005_prizes.js`), plus `schema_migrations`, which
records the migrations applied (`reports`: players' reports from the race
server, see `src/db/reports.js`; kept 90 days):

- **players**: `id` (our UUID, the only id the game sees), `google_sub` (Google's
  permanent account id), `email` (only to find an account when a player writes
  in), `token_gen`, `created_at`, `last_seen` (updated at most hourly),
  `bonus_at` (when the one-time sign-in bonus was paid; empty until then, so
  accounts from before it get theirs on their next sign-in).
  Google names and pictures are never stored.
- **saves**: one JSON document per player (`src/account/saveData.js` describes
  it: profile, challenges, race setup, online name; about 1.6 kB fully upgraded),
  its revision `rev`, and `push_ids`, the last 8 writes' ids.
- **laps** (`0004_laps.js`): the weekly leaderboards, a racer's best lap per track
  per week (four weeks kept).
- **prizes** (`0005_prizes.js`): one row per win of an event's auto (Dr. D's,
  `drd`): `id` (the win's, in its pass), `reward`, `event`, `device` (a hash of
  the device's id, never the id), `player_id` (signed in, or linked when the
  guest signs in on that device; set back to empty when the account is
  deleted), `won_at`, `country`, `fight` (the time and difficulty the game
  reported). One win per prize per device. The pass,
  `<prize>.<win id>.<HMAC-SHA256>` signed with `PRIZE_KEY`, is checked by the
  race server (`server/app/prizes.py`) before it seats anyone in that auto
  online. A win is decided in the player's own browser, so a determined
  cheater can still fake one; this stops anyone who hasn't won from simply
  picking the auto, or editing a save to get it online.

**How saving stays correct.** The game always saves on the device first and
copies up a moment later. Each write names the revision it grew from; if
another device saved in between, the API refuses (409) and returns its copy,
and the game merges the two (points gained on both kept; autos, cities and
tracks from both; the higher upgrade level) and saves again. A write sent as
a tab closed, whose answer never arrived, is recognised by its `pushId`, so it
is never counted twice. A device that lost its saves gets the account's back
and never uploads an empty one over it.

**Migrations.** The Worker applies any migration a database hasn't had yet
before its first query (`src/db/migrate.js`), so deploying a schema change
needs no manual step. To change the schema, add a new file to
`src/db/migrations/` and list it in its `index.js`; keep each change
backward-compatible with the code already running (add, don't rename).

## On this machine

```bash
npm run api     # http://127.0.0.1:8787, database in .wrangler/api-state
npm run dev     # the game; /api goes to the API above
```

The first run creates `api/.dev.vars` with a random `SESSION_SECRET` (never
committed). `GOOGLE_CLIENT_ID` comes from `../wrangler.jsonc`: with it empty,
the API runs but sign-in stays off. To try real Google sign-in locally, add
`http://localhost` and `http://localhost:5173` to the OAuth client's
authorised JavaScript origins (step 1 below).

Tests:

```bash
npm test                                   # includes api/test/*.test.js
npx playwright test tests/browser/account.spec.js
```

The browser tests start `node scripts/api.mjs --test`: Cloudflare's local
runtime with a fresh database, and a signing key standing in for Google's.
The API trusts that key only when `TEST_JWKS` is set *and* the request is to
this machine, so it can never let a made-up token in on the live site.

## Going live

The site deploys and works without this; the game just shows no sign-in
button until all three steps are done.

1. **Google OAuth client** ([Google Cloud Console](https://console.cloud.google.com/)).
   - Create a project (for example "Auto Rush").
   - *Google Auth Platform → Branding*: app name **Auto Rush**, your support
     email, home page `https://autorush.autos`, privacy policy
     `https://autorush.autos/privacy.html`, terms
     `https://autorush.autos/terms.html`, authorised domain `autorush.autos`.
   - *Audience*: External, then **Publish app** (In production). The game asks
     only for `openid`, `email` and `profile`, which need no Google review.
   - *Clients → Create client → Web application*. Authorised JavaScript
     origins: `https://autorush.autos`, plus `http://localhost` and
     `http://localhost:5173` for local testing. No redirect URIs are needed.
   - Put the client id (`….apps.googleusercontent.com`) in `wrangler.jsonc` →
     `vars.GOOGLE_CLIENT_ID`. It is public by design.
2. **D1 database** (Cloudflare dashboard → *Storage & databases → D1* →
   *Create database*): name **autorush**, location **Asia-Pacific** (most
   players are in India). Copy its *Database ID* into the `d1_databases` line
   in `wrangler.jsonc` and remove that line's comment marks. The Worker creates
   the tables itself on its first request.
3. **Push**, and let Workers Builds deploy. Cloudflare only takes secrets for a
   Worker that has code: until this deploy the live Worker only served files
   ("Variables cannot be added to a Worker that only has static assets").
   `https://autorush.autos/api/config` now answers `"signIn": false`.
4. **Session secret** (*Workers & Pages → autorush → Settings → Variables and
   Secrets → + Add*): type **Secret**, name `SESSION_SECRET`, value 64 random
   characters (`openssl rand -hex 32`), then **Deploy**. Or run
   `npx wrangler secret put SESSION_SECRET`. Changing it later signs every
   player out (their progress stays in their account).

Then `https://autorush.autos/api/config` says `"signIn": true`, and the button
appears in the game (a browser that asked in the last 5 minutes may keep the
old answer until then).

5. **Players' reports** (optional, but needed to keep them): add a secret
   `REPORTS_KEY` here, 32+ random characters (`openssl rand -hex 24`), and
   the same value as `REPORTS_KEY` in the race server's environment on Render
   (*Environment → Add Environment Variable*, then a deploy). Reports then
   reach the admin page and stay there for 90 days; without it they live only
   in the race server's memory (its own `/admin`) until it restarts.

6. **Event prizes** (needed for Dr. D's auto online): add a secret `PRIZE_KEY`
   here, 32+ random characters (`openssl rand -hex 24`), and the same value as
   `PRIZE_KEY` in the race server's environment on Render, then deploy both.
   Without it the game keeps a win on the device and asks again later, and
   nobody races an event auto online.

## Running it

- **The admin page**: **https://autorush.autos/api/admin**. It shows the number of players,
  new today and in 7 days, who played today and in 7 days, a sign-ups-per-day chart for
  the last 30 days (India time), the newest players and the top players. Its password
  is the `ADMIN_TOKEN` secret: add it like `SESSION_SECRET` (*autorush → Settings →
  Variables and secrets → Add variable*, **Secret** ticked), 48 random characters
  (`openssl rand -hex 24`). Without it (or with one under 24 characters) the page
  doesn't exist (404). "Remember on this device" keeps it in that browser; **Lock**
  forgets it. It refreshes every two minutes while open.
- **Google Analytics**: each sign-in sends `sign_up` (a new account) or `login` (method
  Google), never who. GA4 → Reports → Engagement → Events (Realtime shows them at once).
- **Look at the data**: the D1 console in the dashboard, or
  `npx wrangler d1 execute autorush --remote --command "SELECT COUNT(*) AS players FROM players"`.
- **Delete an account on request** (the privacy page promises this within 7 days
  for players who can't sign in): `DELETE FROM saves WHERE player_id = (SELECT id FROM players WHERE email = '…');`
  then `DELETE FROM players WHERE email = '…';`
- **Sign one player out everywhere**: `UPDATE players SET token_gen = token_gen + 1 WHERE email = '…';`
- **Undo a mistake**: D1 Time Travel restores the database to any minute in the
  last 7 days on the Free plan (30 on Workers Paid):
  `npx wrangler d1 time-travel restore autorush --timestamp=<ISO time>`.
- **Errors**: `npx wrangler tail autorush` shows the Worker's logs live.

## Limits and costs

On Cloudflare's Free plan (checked November 2026): 100,000 Worker requests a
day (the site's files don't count, only `/api`), and for D1 5 million rows read
and 100,000 rows written a day, 500 MB per database. A save is one row written,
and a player's whole save is about 1.6 kB, so 93,000 players would fill about
150 MB. With 1–2 thousand players a day the API uses a small part of each
limit. If a daily limit is ever reached, saving to accounts pauses until it
resets at 05:30 IST; the game keeps saving on each device and catches up
afterwards. The Workers Paid plan ($5/month) raises all of these far beyond
what the game needs.

## Security notes

- Sign-in tokens from Google are checked against Google's published keys
  (signature, issuer, audience = our client id, expiry) before anything in them
  is trusted. Our own session token lasts 180 days, is renewed when a week old,
  and stops working if the account is deleted or its `token_gen` is raised.
- No cookies: the game sends the token in a header, so other sites can't make
  requests as a player (no CSRF).
- Each player can write at most once a second, and a save may be at most 32 kB.
- The API stores the save the game sends, the same trust as the save on the
  device. That's fine for a single-player economy; anything competitive built
  on it later (leaderboards, rewards for online wins) needs server-side checks.

## Later

- **Android app**: Google blocks its sign-in page inside app WebViews, so the app
  needs a native sign-in plugin (Android's Credential Manager) that hands the
  same Google ID token to `/api/auth/google`, and CORS for the app's origin.
- **Friends**: a friend code per player, friend requests, an online status
  through a presence Durable Object, and invites into the race server's PIN rooms.
