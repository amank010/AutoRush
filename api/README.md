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
      crews.js             players' crews: members, weeks, requests, news, reports
    routes/
      meta.js              GET /api/health, GET /api/config
      auth.js              POST /api/auth/google
      save.js              GET, PUT /api/save
      account.js           DELETE /api/account, POST /api/account/notice
      admin.js             GET /api/admin, GET /api/admin/stats, POST /api/admin/reset, POST /api/admin/crew
      crews.js             GET /api/crews, GET and POST /api/crew, POST /api/crew/…
    text.js                the word filter for what players type (as server/app/chatfilter.py)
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
| GET | `/api/save` | | `{ save, token?, notice? }` (`token`: a renewed session, when it was a week old; `notice`: `{ kind: 'reset', what, at }` after an admin reset, until the player closes it) |
| PUT | `/api/save` | `{ rev, data, pushId }` | `{ rev }`; 409 `{ error, save }` if another device saved first; 429 if saving more than once a second |
| DELETE | `/api/account` | | 204 |
| POST | `/api/account/notice` | `{ at }` | 204: the player closed the notice made at `at` (a newer one stays) |
| GET | `/api/admin` | | the admin page (holds no data; asks for the password) |
| GET | `/api/admin/stats` | | `{ today, totals, daily, latest, top, reports }` with `Authorization: Bearer <ADMIN_TOKEN>` (`reports`: `{ week, list }`, the newest 100 players' reports) |
| POST | `/api/admin/reset` | `{ player, what: 'coins' \| 'all' }` | `{ ok, before, after }`: a player caught editing their progress set back (the admin page's buttons; `Authorization: Bearer <ADMIN_TOKEN>`) |
| POST | `/api/reports` | a player's report, as the race server sends it (`server/app/moderation.py`) | 201 `{ id }`, with `Authorization: Bearer <REPORTS_KEY>`; 404 while `REPORTS_KEY` isn't set. Reports older than 90 days are deleted as new ones come in |
| POST | `/api/prizes` | `{ reward, device, fight: { ms, diff } }` (an event's auto won; session token optional) | 201 `{ reward, pass, at, kept: false }` a new win, 200 `{ …, kept: true }` one this device or account had; 403 `closed` outside the event (`src/progress/prizes.js`: its days plus 3); 503 while `PRIZE_KEY` isn't set. Any page may ask (CORS `*`) |
| GET | `/api/prizes?device=…` | (session token optional) | `{ prizes: [{ reward, pass, at }] }`: this device's wins, and signed in the account's (a guest's wins on this device join the account) |
| GET | `/api/crews?q=&kind=&week=this\|last&ranked=1` | (session token optional) | `{ crews, week, resetsIn, mine, asked }`: a search, or the week's ranking. Every crews address is 404 unless `ECONOMY` is `shadow` or `on`; `/api/config` then says `crews: true` |
| GET | `/api/crew?id=…` or `?invite=…` | (session token optional) | one crew, as that player may see it; neither: the player's own (`{ crew: null }` without one) |
| POST | `/api/crew` | `{ name, tag, about, kind, joinBy, shape, c1, c2, me, anyway? }` | 201, the crew; 409 `name_taken` with `{ crews }` of that name (`anyway: true` makes it all the same) |
| POST | `/api/crew/edit`, `/join`, `/leave`, `/me`, `/member`, `/goal`, `/call`, `/report` | see the head of `src/routes/crews.js` | the crew after it |
| POST | `/api/admin/crew` | `{ id, do: 'close' \| 'rename', name? }` | a crew closed or renamed (the admin page's Crews section; `Authorization: Bearer <ADMIN_TOKEN>`) |
| GET | `/api/time` | | `{ now }`: the API's clock, for the event's window where the game has no other (the Android app). Any page may ask |
| POST | `/api/wallet/guest` | `{ profile?, challenges? }` (a device's progress) | 201 `{ token, wallet }`: a guest's wallet and its token. Only while `ECONOMY` is `shadow` or `on` (else 404), as every wallet address |
| GET | `/api/wallet` | (session or guest token) | `{ wallet: { rev, profile, challenges, box } }`; signed in, made from the cloud save the first time; 409 `merged` for a guest's that joined an account |
| POST | `/api/wallet/race` | `{ track }` | `{ ticket }`: a race starting (one at a time) |
| POST | `/api/wallet/ops` | `{ day, ops: [{ id, kind, args, expect? }] }` (up to 20) | `{ wallet, results: [{ id, ok, delta, balance, … }] }`: each op applied once by the game's rules; a known op id gets its first answer (`again`) |
| POST | `/api/wallet/join` | `{ guest }` (session token) | `{ wallet, joined }`: this device's guest wallet joins the account, once |

The save and account addresses need `Authorization: Bearer <session token>` (the wallet ones that or a guest token); the admin stats the admin password instead. Errors are
`{ error: { code, message } }` with a stable `code` (`signed_out`, `conflict`,
`too_soon`, `bad_credential`, `not_configured`, `bad_request`, `too_large`…).

The game's own addresses (health, config, sign-in, save, account, wallet) also answer
the Android app, whose pages come from `https://app.autorush.autos`
(`APP_ORIGIN` in `src/config.js`; `APP_ORIGINS` overrides it): a preflight
`OPTIONS` gets 204 and every answer carries `Access-Control-Allow-Origin` for
that origin only. The admin and reports addresses never do.

## Data

The tables (`src/db/migrations/0001_players_and_saves.js`, then
`0002_signin_bonus.js`, `0003_reports.js`, `0004_laps.js`, `0005_prizes.js`, `0006_wallets.js`,
`0007_notices.js`, `0008_crews.js`, `0009_lap_ladders.js` and `0010_ledger_index.js`), plus `schema_migrations`, which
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
- **lap_ladders** (`0009_lap_ladders.js`): for each big board, how many racers are
  on it and the time at every 50th place, so a racer's place is found without
  reading the whole board (`src/db/laps.js` `ladder`).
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
- **wallets** (`0006_wallets.js`): each player's coins and everything they own,
  as the API keeps them (`id` `p:<player>` or `g:<guest>`; `profile` and
  `challenges` as the game saves them, `meta` for the checks, `coins` and
  `flagged` for the admin page, `merged_into` for a guest's that joined an
  account). **wallet_ops** is the ledger: every op applied (its id, kind, the
  coins it changed by and left, its answer, what the limits cut, and any
  `drift` from the game's own count), kept 60 days. **race_tickets**: the race
  each wallet has under way.

- **crews**, **crew_members**, **crew_weeks**, **crew_player_weeks**,
  **crew_requests**, **crew_removed**, **crew_feed**, **crew_reports**
  (`0008_crews.js`): players' groups (`src/progress/crewRules.js` has the rules,
  `src/ui/crew/` the screen). Everything a crew counts comes from races this API
  settled itself: `routes/wallet.js` tells `db/crews.js` `raced()` after each
  one, so crews exist only while wallets are kept. The week's goal is paid into
  the wallet by the API, once per player per week (op id `crew-goal-<week>`).
  Members see the names they chose; everyone else gets the made-up ones, and
  account ids never go out (`mid`). Weeks older than `KEEP_WEEKS` go, and a
  closed crew's rows 30 days after it closed.

**Wallets (`ECONOMY`).** Coins are worth something (and may be sold), so the
device can't be the one that keeps them: anyone can edit its storage in the
browser's DevTools. With `ECONOMY` on, the API keeps them. The game asks for
every change as an op that names what the player did and never an amount
("buy track nh48", "a race finished like this", "open the free box"). The API
applies it with the game's own rules: `src/economy/apply.js` runs
`src/progress/Profile.js` on the API's copy. The game runs the same file to
show the change at once, then takes the API's copy as the truth, so prices
and payouts can't differ between them. A race runs in the browser, so its
report is the game's word. The API pays it once (by its ticket), refuses a
finish quicker than the track allows, and holds every award to what a race
that long could earn (`src/economy/limits.js`). A made-up report can earn no
more than the best real race in the same time. Turning it on:

**The game's side** (`src/account/WalletSync.js`, wherever the game has
accounts: our own site, and the Android app once it is built with this code.
The portals have no accounts and keep their own coins.) Nothing in a race or
a menu waits for the network:

- At the start of a visit the game reads `/api/config`. With wallets kept, a
  device without one makes a guest wallet from its progress
  (`POST /api/wallet/guest`); a signed-in player's comes from their cloud save.
- Every op goes into an outbox kept in the device's storage, and goes up a
  moment later (a race's at once, with its ticket). Offline, a closed tab or a
  blocked request loses nothing: it goes at the next chance or the next visit.
- `on`: each answer is the truth. The device's progress becomes the API's copy
  with the ops still on their way replayed on top (the same rules), so an
  honest player's screen never moves. Only a difference that would show (an
  edited coin count, a box opened on another device) changes it, and the game
  re-reads its progress as it does for a merge.
- Signing in: the guest wallet's ops go first, then it joins the account
  (`/api/wallet/join`), once. Signing out or deleting the account forgets it on
  the device, and a new guest wallet starts from the empty progress.
- `off` again (404s): the device forgets its wallet and plays on with its own
  progress, as before.

Turning it on (`ECONOMY` is a Worker variable in `vars` in `../wrangler.jsonc`:
change it there, commit and push, and Workers Builds deploys it. Don't set it
in the dashboard: every `wrangler deploy` replaces the dashboard's plain
variables with the file's, so the next push would quietly put it back to `off`.
Same for `ECONOMY_IMPORT_UNTIL`):

1. `ECONOMY=shadow`: the game keeps its own coins as before and also sends the
   API every op with its own count (`expect`). Watch `drift` and `flags` in
   `wallet_ops`; both should be empty for honest play. A few days of races is
   enough. To look:
   `npx wrangler d1 execute autorush --remote --command "SELECT kind, flags, COUNT(*) n FROM wallet_ops WHERE flags NOT IN ('', '[]') AND at > strftime('%s','now','-3 days')*1000 GROUP BY kind, flags ORDER BY n DESC LIMIT 50"`
2. `ECONOMY=on`: the wallet is the truth. Cloud saves stop carrying `profile`
   and `challenges` (a save without a wallet gets one from it first, so
   nothing is lost), and the sign-in bonus goes into the wallet. Back to
   `off` is the way out: saves carry everything again. Not before the Android
   app's build with this code is out: an older app keeps playing, but its
   cloud saves would stop carrying its coins (the API strips them), so a
   player's progress on the app would stop reaching their account.
3. `ECONOMY_IMPORT_UNTIL` (a time in ms), optional and only weeks after step 2:
   from then, a new guest's wallet starts empty instead of from the device's
   progress. That shuts the last door (a fresh browser with edited storage,
   held to the import's limits below), but a
   player who never visited between step 1 and that date loses what only
   their device held. Leave it unset unless edited imports show up in the
   `import` rows' flags.

**The move (import).** Each player's coins come into their wallet once, the
first time the game opens after wallets go on: from the cloud save if signed
in, else from the device. Everything bought, unlocked and upgraded comes as it
is. The coins come whole unless they are more than the player could have:
`IMPORT_BASE` + `IMPORT_PER_RACE` per race run, never more than they ever
earned (+ `IMPORT_EARNED_SLACK` for saves from before 26 Oct, when `earned`
started), and `IMPORT_MAX_COINS` at most (`src/routes/wallet.js`). On 21 Dec
2026 that kept every honest top player whole (they held 700-2,100 coins a
race) and cut the five edited saves to what their races could earn. Every cut
is in `wallet_ops` (`kind = 'import'`, flag `import:coins:<what the save
said>`), so a mistake can be put right:
`npx wrangler d1 execute autorush --remote --command "SELECT wallet_id, balance, flags FROM wallet_ops WHERE kind = 'import' AND flags LIKE '%import:coins%' ORDER BY at DESC LIMIT 100"`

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
  forgets it. It refreshes every half hour while open (each load reads every player); **Refresh** for sooner.
- **Cheaters** (the admin page's player lists): **Check** says "looks edited" when a
  player has more coins than they ever earned, or more earned than their races could
  pay (the same limits as the move to wallets). **Zero coins** sets their coins and
  earned to 0 and keeps what they unlocked; **Reset all** puts their whole progress
  back to a new player's (their online name stays). Each asks you to type RESET, and
  can't be undone. It is done to the player's wallet (made then if they have none
  yet, so the move can't bring the coins back) and to their cloud save, and the ledger
  keeps an `admin.reset` op with what there was. While the game keeps its own coins
  (ECONOMY off or shadow) the player's device can put its copy back into the save, but
  not into the wallet: the reset holds from the day ECONOMY is on. Anything they play
  between the reset and that day isn't kept. The next time the player's game starts
  (or they sign in), an **ACCOUNT RESET** box says their account was found cheating
  and what was reset, with a link to the contact page; once they press OK it never
  shows again, on any device (`players.notice`, `src/ui/account/notice.js`). Players
  on an Android app from before this see nothing until they update.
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

With `ECONOMY` shadow or on, every player on our own site (guests too) calls
the API: one or two requests a visit (the config, the wallet), about two a
race (its ticket, then its ops), and a few rows written per op (the ledger
row, its key, the wallet). 1,000 players a day racing 5 races each is about
15,000 requests and 30,000 rows written a day: well inside the Free plan
(100,000 requests, 100,000 rows written). Only a day several times busier
would reach the limit, and then the API's calls fail until 05:30 IST: the game
plays on, and the ops wait in each device's outbox until then (nothing lost,
nothing paid twice). The Workers Paid plan ($5/month) is for if that starts to
happen; the static site is never counted.

**Rows read are rows looked at, not rows returned.** On 25 December 2026 the 5
million ran out by 00:23 IST with ordinary traffic: a leaderboard counted
through its whole board for every lap sent, the prizes were searched without an
index, and the admin page read every player every two minutes, so each request
cost more as the tables filled. A query a player can cause must go through an
index and look at a bounded number of rows; `test/reads.test.js` checks the plans.

## Security notes

- Sign-in tokens from Google are checked against Google's published keys
  (signature, issuer, audience = our client id, expiry) before anything in them
  is trusted. Our own session token lasts 180 days, is renewed when a week old,
  and stops working if the account is deleted or its `token_gen` is raised.
- No cookies: the game sends the token in a header, so other sites can't make
  requests as a player (no CSRF).
- Each player can write at most once a second, and a save may be at most 32 kB.
- With `ECONOMY` off the API stores the save the game sends, which is only
  as trustworthy as the device's storage: its coins and unlocks can be edited
  in DevTools. That is why the wallets exist (`ECONOMY` above): with it on, the
  API keeps coins and everything owned, and takes from the game only what the
  player did, never an amount.

## Later

- **Android app**: Google blocks its sign-in page inside app WebViews, so the app
  needs a native sign-in plugin (Android's Credential Manager) that hands the
  same Google ID token to `/api/auth/google`, and CORS for the app's origin.
- **Friends**: a friend code per player, friend requests, an online status
  through a presence Durable Object, and invites into the race server's PIN rooms.
