/**
 * Doomsday: a timed boss event (the user, 2026-12-11). On the home from the day
 * it ships, counting down; open from 17 Dec to the end of the 22nd (India's
 * time, the server's clock: eventNow), then gone by itself. Its own city, Doom City
 * (track/layouts/doom.js), never on the home screen's city list; one racer
 * against the player, Dr. D, in his armoured auto (vehicles/drdKit.js); no
 * finish line, a clock instead: wreck him before it runs out and his auto is
 * the player's, for good (the auto stays when the event goes: liveries.js
 * `reward`).
 *
 * Three worlds (steps 2 and 3, 11 Dec): Doom City, then through Dr. D's
 * portal at a third of his health gone, Sky City (track/layouts/sky.js,
 * world/skyCity.js), then through his second at two thirds, the Collision
 * (track/layouts/rift.js, world/riftWorld.js), its road broken by two real
 * gaps (layout.voids: Track.void, Vehicle._vertical, world/voids.js,
 * Game._voidRescue). The last shot at his throne (race/ThroneCine.js): won, his
 * wreck breaks it; lost, he drops onto it. The portals are doorways that show
 * the world on the far side drawn live (race/BossGate.js, race/PortalView.js;
 * its still pictures race/doom/portal-*.jpg the fallback); the next two worlds
 * are built behind the race's loading screen and swapped in within a frame, the
 * crossing one continuous shot (World.buildParked / unpark, Game._riftSwap, 12
 * Dec). Hard only (Game.doomDiff; the user, 13 Dec: "it's Dr. D"; the race's banner says so, never the card; it was
 * Normal or Hard from 11 Dec). Won, coins and (the first time) his auto; lost, nothing.
 *
 * To take the event out once it is over: this file, race/Boss.js (and its
 * test), race/BossGate.js, race/PortalView.js, race/ThroneCine.js, race/doom/, ui/doomsday.js
 * (and .css), world/doomCity.js, world/skyCity.js, world/riftWorld.js,
 * track/layouts/doom.js, sky.js and rift.js, the event's surfaces (models/hq/
 * cracked_concrete_*, cobblestone_floor_04_*, hqAssets.js loadEventSurfaces)
 * and their hooks (grep "doomsday", "boss", "skyCity", "rift", "throneCine":
 * World.js riftThrone/riftCalm and groundRift, props.js `env.floating`,
 * signs.js chevron_r, banner_start_rift and the 'doomsday' atlas, Lightning.js
 * LOOKS.rift, looks.js HDRIS.rift, sky.js paintRift, track/index.js RIFT,
 * Game.js _riftTo, _riftSwap, _riftNow, _crossSnap, _voidRescue, the parked
 * worlds in loadTrack (and their look's prep) and World.js PARK_KEYS / buildParked / unpark /
 * warmParked / disposeParked, World._eventRoad, the live portal's hooks (Game.portalView
 * in frame and loadTrack; these may stay, they do nothing without it: Game.postLookOf,
 * World.lookOf / captureLook / applyLook / aimSun, PostFX setPortal / saveView / loadView and
 * its portal mix, SpeedRing.draw's target, Vehicle.carry, ChaseCamera.carry,
 * Particles.carry), the throne's sounds and the boss's sounds in core/audio.js
 * (bossBoltHit, bossCross, bossSiphon, bossCrackle, bossDart, bossDartBeep,
 * throneBreak, throneRise, DOOM, loadDoom) and public/sfx/doom.wav with its
 * CREDITS.txt lines, styles.css .cine-word.doom); keep the 'drd' livery and
 * vehicles/drdKit.js, and its side pipes' flame (autoModel.js exhaustPos2 and
 * pipeFlame, Particles.pipeFlame, Game's FX loop): the won auto keeps them.
 * Track.voids and world/voids.js may stay (no other track has gaps).
 * Also (12 Dec): AIDriver's `v.boss.clearLine` (Dr. D round Sky Fall), Combat._hit's
 * `boss.blocks()` / `glance`, Game._leaveEventWorld (and its calls in
 * enterMenu / openGarage), ThroneCine's `heldSpeed`. FinishCine's hero shot (HERO,
 * planHero, Game's `hero: !!fight?.won`) and solidFrom may stay: nothing calls the hero
 * shot without the fight.
 * (13 Dec) Keep autoModel's `armour` option, DRIVER_SEAT, personFrame and kitArgs.driver: the won
 * auto's driver wears Dr. D's armour (drdKit.js). The home card's place under the side menu is
 * ui/doomsday.js _place and its .home-nav rule in doomsday.css, gone with them.
 * (13 Dec) Keep the event-prize system: progress/prizes.js PRIZES (its 'drd' row), net/prizes.js
 * (Game.prizeNet, _netLivery, mp.passFor), Profile.prizes / award / setPass / passFor, the API's
 * /api/prizes and its table, and the race server's PRIZE_LIVERIES: winners keep racing his auto
 * online for good, and the next event's prize is one more row in each. Game.startDoomsday's
 * clockHeard check and fightOpen go with this file.
 * The window (opens / ends, eventNow and syncEventClock, the card's countdown) lives here and in
 * ui/doomsday.js, gone with them; Game.startDoomsday's doomWait with it. Keep Game's pipesOf and
 * Particles' shared `tongue` / `halo` dice: the won auto's two pipes flame alike with them.
 */

import { ranksBase } from '../net/ranks.js';

export const DOOMSDAY = {
  id: 'doomsday',
  name: 'DOOMSDAY',
  city: 'Doom City',
  boss: 'DR. D',
  track: 'doom',
  reward: 'drd',
  // (the user, 12 Dec: shown from that day's deploy with a countdown, open by itself on the
  // 17th, nobody in before then; a Christmas event follows it) midnight in India both ends
  opens: Date.UTC(2026, 11, 16, 18, 30), // 00:00 IST, 17 Dec
  ends: Date.UTC(2026, 11, 22, 18, 30), // 00:00 IST, 23 Dec: the 22nd its last day
  dates: { opens: '17 Dec', span: '17–22 Dec' },
  // s on the clock, by difficulty (the fight is Hard only since 13 Dec: Game.doomDiff)
  clock: { easy: 210, normal: 180, hard: 150 },
  // coins: a win (and again, smaller, for a rematch once the auto is won); a loss pays nothing
  // (the user, 13 Dec; it paid for the damage done till then)
  pay: { win: 3000, rematch: 1200 },
};

/** The game on the dev server (npm run dev, the user's localhost): the fight open whatever the date, to try it. */
const DEV = !!import.meta.env?.DEV;

// ---- the clock: the server's, where one answers (a phone's own can be set forward to open it early)
let skew = 0;
let heard = false;

/**
 * Whether a server has told the time this visit. Till one has, FIGHT stays shut on every build
 * players get (fightOpen): the Android app's own files carry no Date, and its phone's clock
 * could be set forward to the 17th (the user, 12 Dec: nobody plays it before the day).
 */
export const clockHeard = () => heard;

/** Now (ms), by the server's clock once syncEventClock has heard it, else the device's. */
export const eventNow = () => Date.now() + skew;

/**
 * Ask the server the time: any answer's Date header (version.json on our own site; a
 * portal's 404 says it as well), half the round trip allowed for; with no Date (the Android
 * app's own files), the API's clock (/api/time on autorush.autos, net/ranks.js ranksBase).
 * Offline, the device's clock stands, and FIGHT waits (clockHeard). Settles within `wait` ms.
 */
export function syncEventClock(fetcher = globalThis.fetch?.bind(globalThis), wait = 3000, timeUrl = `${ranksBase()}/api/time`) {
  if (!fetcher) return Promise.resolve(skew);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t0 = Date.now();
  let timer = 0;
  const late = new Promise((done) => (timer = setTimeout(() => (ctl?.abort(), done()), wait)));
  const ask = Promise.resolve()
    .then(() => fetcher(`version.json?clock=${t0}`, { method: 'HEAD', cache: 'no-store', signal: ctl?.signal }))
    .then((r) => {
      const at = Date.parse(r?.headers?.get?.('date') || '');
      // (the header is whole seconds: half of one on, on average)
      if (!Number.isFinite(at)) return false;
      skew = at + 500 - (t0 + Date.now()) / 2;
      return (heard = true);
    })
    .catch(() => false)
    .then((ok) => {
      if (ok || !timeUrl) return;
      const t1 = Date.now();
      return Promise.resolve(fetcher(timeUrl, { cache: 'no-store', credentials: 'omit', signal: ctl?.signal }))
        .then((r) => r.json())
        .then((d) => {
          if (!Number.isFinite(d?.now)) return;
          skew = d.now - (t1 + Date.now()) / 2;
          heard = true;
        });
    })
    .catch(() => {});
  return Promise.race([ask, late]).then(() => (clearTimeout(timer), skew));
}

/**
 * Whether FIGHT works: open (doomsdayOpen) and, on every build players get, by a server's clock
 * heard this visit (clockHeard; `sure`). The dev server: as doomsdayOpen says.
 */
export function fightOpen(now = eventNow(), params = null, dev = DEV, sure = heard) {
  return doomsdayOpen(now, params, dev) && (dev || sure);
}

/** Where the event is at `now`: 'soon' (on the home, counting down, shut), 'live', or 'over' (gone). */
export function doomsdayPhase(now = eventNow()) {
  return now < DOOMSDAY.opens ? 'soon' : now < DOOMSDAY.ends ? 'live' : 'over';
}

/**
 * Whether the fight can start: only while it's live, on every build players get (the user, 12
 * Dec: nobody plays it before the 17th). The dev server: always, unless `?event=soon` asks
 * for the countdown as players see it.
 */
export function doomsdayOpen(now = eventNow(), params = null, dev = DEV) {
  if (dev && params?.get?.('event') !== 'soon') return true;
  return doomsdayPhase(now) === 'live';
}

/** Whether the home shows its card: counting down or live (the dev server: after it too, with `?event=doomsday`). */
export function doomsdayShown(now = eventNow(), params = null, dev = DEV) {
  return doomsdayPhase(now) !== 'over' || (dev && params?.get?.('event') === 'doomsday');
}

/** Till it opens, short and rounded up to the minute: '4D 11H', '11H 20M', '20M'. */
export function doomsdayCountdown(now = eventNow()) {
  const min = Math.max(0, Math.ceil((DOOMSDAY.opens - now) / 60000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return d ? `${d}D ${h}H` : h ? `${h}H ${min % 60}M` : `${min}M`;
}

/** Days left, rounded up (the event card's "ends in"). */
export function doomsdayDaysLeft(now = eventNow()) {
  return Math.max(0, Math.ceil((DOOMSDAY.ends - now) / 86400000));
}

/** The clock for a difficulty (s). */
export const doomsdayClock = (difficulty) => DOOMSDAY.clock[difficulty] ?? DOOMSDAY.clock.hard;

/** Coins for a race: won (first time or a rematch); lost, none, however much of his health went. */
export function doomsdayPay(won, firstWin) {
  if (!won) return 0;
  return firstWin ? DOOMSDAY.pay.win : DOOMSDAY.pay.rematch;
}
