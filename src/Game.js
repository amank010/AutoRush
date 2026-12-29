import * as THREE from 'three';
import { Track } from './track/Track.js';
import { TRACKS, CITIES, trackIndex, cityTracks, cityOf, cityLadder, countryOf, countryCities } from './track/layouts/index.js';
import { COUNTRIES } from './track/cities.js';

// lap records belong to one version of a track's layout: the real-map
// layouts (rev 2) start new tables rather than compare with the old ones
const recordId = (layout) => (layout.rev > 1 ? `${layout.id}@${layout.rev}` : layout.id);
import { smoothShadows } from './world/shadowFilter.js';
import { World } from './world/World.js';
import { festivalNow } from './core/festival.js';
import { PostFX, TIER } from './fx/PostFX.js';
import { Particles } from './fx/Particles.js';
import { SkidMarks } from './fx/SkidMarks.js';
import { HeadlightPool } from './fx/HeadlightPool.js';
import { SpeedRing } from './fx/SpeedRing.js';
import { lamps, TAIL } from './vehicles/lamps.js';
import { buildAuto, loadAutoModel, setAutoDetail, setLensInk, scriptFace } from './vehicles/autoModel.js';
import { loadPeople } from './people/People.js';
import { loadProps } from './world/propModels.js';
import { METALS } from './world/solids.js';
import { surfaceAt, SURF } from './world/corridor.js';
import { buildPoliceJeep, buildPoliceBike, buildPoliceCones, setPolicePlates } from './vehicles/policeModel.js';
import { LIVERIES, CPU_NAMES, COUNTRY_NAMES, COUNTRY_RIVALS, autoCountry, engineOf, liveryOffered, tagText } from './vehicles/liveries.js';
import { Vehicle, PHYS, collideVehicles, computeDrafts } from './vehicles/Vehicle.js';
import { IGNITIONS, pickIgnition, ignitionEvents, liftPops } from './vehicles/nitroIgnite.js';
import { FinishCine } from './race/FinishCine.js';
import { ThroneCine } from './race/ThroneCine.js';
import { AIDriver, RacingData, rivalHits, rivalStats } from './vehicles/AIDriver.js';
// (the Doomsday event, on until 1 Jan 2027: race/doomsday.js says what to take out after)
import { DOOMSDAY, doomsdayClock, doomsdayPay, clockHeard } from './race/doomsday.js';
import { Boss, PORTALS } from './race/Boss.js';
import { PortalView, PORTAL_ENTRY } from './race/PortalView.js';
import { DoomsdayUI, WORLD_NAMES } from './ui/doomsday.js';
import { NitroPickups, leftBehind, whoTakes, CAN } from './race/Pickups.js';
import { itemScale, REPAIR } from './weapons/arsenal.js';
import { starGoals, starsMet, starCount, goalProgress, goalMet, STAR_PAY, STARS_ON, DIFF_NAME } from './progress/stars.js';
import { StarCard } from './ui/starCard.js';
import { loadGunModels, mountGuns, weaponMesh } from './weapons/gunModels.js';
import { Combat, WRECK_VIEW } from './weapons/Combat.js';
import { GunFx } from './weapons/GunFx.js';
import { HitFeel } from './weapons/HitFeel.js';
import { Charms } from './vehicles/Charm.js';
import { WeaponPickups, pairStations } from './weapons/WeaponPickups.js';
import { RepairPickups } from './weapons/RepairPickups.js';
import { Crashes } from './race/Crashes.js';
import { Police } from './race/Police.js';
import { Wreckage } from './fx/Wreckage.js';
import { Cup, cupLength, suggestTrack } from './race/Cup.js';
import { Input } from './core/input.js';
import { AutoGas, TILT_FULL } from './core/touchDrive.js';
import { NitroEarn } from './race/NitroEarn.js';
import { CHAIN } from './race/StuntChain.js';
import { normalizeSettings, renderRatio, SETTINGS_VERSION } from './core/settingsData.js';
import { detectDeviceTier } from './core/deviceTier.js';
import { FrameGovernor, steadyMean, startRatio } from './core/frameGovernor.js';
import { FrameClock } from './core/frameClock.js';
import { FAST, FastScreen } from './core/fastScreen.js';
import { setEnvLight, envCity } from './world/envLight.js';
import { Haptics } from './core/haptics.js';
import { ChaseCamera } from './core/ChaseCamera.js';
import { AudioEngine, VOL_DEFAULT } from './core/audio.js';
import { CG } from './core/crazygames.js';
import { store } from './core/storage.js';
import { SLOTS, showAd, ownSite, localSite } from './core/ads.js';
import { conversion, track } from './core/gtag.js';
import { HUD, fmtTime, ordinal } from './ui/hud.js';
import { PointsHUD, fmtPts } from './ui/points.js';
import { PoliceHUD } from './ui/police.js';
import { GarageUI } from './ui/garage.js';
import { LobbyUI } from './ui/lobby.js';
import { SettingsUI } from './ui/settings.js';
import { RaceSetupUI } from './ui/race-setup.js';
import { CityUnlockUI } from './ui/cities.js';
import { TrackRowUI, trackLabel, trackPhoto, TRACK_BLURB } from './ui/tracks.js';
import { UpdateUI } from './ui/update.js';
import { watchVersion } from './core/updates.js';
import { PadNav } from './ui/padnav.js';
import { Multiplayer, serverUrl } from './net/Multiplayer.js';
import { ChatLog } from './net/chatlog.js';
import { VoiceChat } from './net/Voice.js';
import { CommsUI, onTap } from './ui/comms.js';
import { Blocking } from './net/blocks.js';
import { PlayerMenu } from './ui/players.js';
import { NewsCard } from './ui/news.js';
import { CoachUI, COACH_KEYS } from './ui/coach.js';
import { watchPanel, watchPanels, fitPanel } from './ui/fit.js';
import { RESULT_LEVELS, resultsLevel } from './ui/resultsFit.js';
import { offerAndroidTest } from './ui/androidTest.js';
import { departureNote, nameList } from './ui/departures.js';
import { linkMode } from './core/siteLinks.js';
import { RemoteDriver, FLAG } from './net/RemoteDriver.js';
import { personaOf, tunedStats } from './net/personas.js';
import { Profile, STATS, UPGRADES, MAX_LEVEL, GIFTS, STREAK_WINS, dayNumber, COMBAT_MAX } from './progress/Profile.js';
import { boxTime, weekTrack } from './progress/comeback.js';
import { BookUI } from './ui/book.js';
import { Guide, SLOW as TALK_SLOW } from './ui/guide.js';
import { DOOM_INTRO, DOOM_WIN_LINES } from './ui/guideLines.js';
import { Tour, TOUR_UNTIL } from './ui/tour.js';
import { Lessons, PRE_REACH, STAGE_WAIT, talkFor } from './race/Lessons.js';
import { wheelSideways } from './ui/wheelRows.js';
import { talkLang, findPlace } from './progress/talkLang.js';
import { RanksUI } from './ui/ranks.js';
import { takeCrewLink } from './core/crewLink.js';
import { TabBar } from './ui/tabBar.js';
import { Ranks, ranksBase } from './net/ranks.js';
import { PrizeClient } from './net/prizes.js';
import { deviceId } from './net/device.js';
import { makeNick } from './progress/nick.js';
import { Reminders } from './app/reminders.js';
import { RaceRewards } from './progress/RaceRewards.js';
import { Gifts } from './race/gifts.js';
import { CHRISTMAS, christmasLaps, christmasPhase, lapName, recordGift, recordRace, goalsMet } from './race/christmas.js';
import { ChristmasUI, loadGoals, saveGoals } from './ui/christmas.js';
import { RACE_KINDS } from './economy/limits.js';
import { CornerGuide, guideOn } from './fx/CornerGuide.js';
import { LightTrails } from './fx/LightTrails.js';
import { starterSetup, isStarterRace, isFullActionRace, onRoute, ROUTE, ROUTE_GOAL } from './progress/starter.js';
import { firstCity, homeCountry } from './core/homeCountry.js';
import { Challenges, resetText, SWEEP_BONUS } from './progress/Challenges.js';
import { GoalBar, chalRows, chalDots } from './ui/challenges.js';
import { ScreenHelp } from './ui/screenHelp.js';
import { goalEta, tomorrowText } from './progress/goals.js';
import { easeFor, easeAfter } from './progress/ease.js';
import { mulberry32 } from './world/textures.js';
import { wrapAngle } from './track/Track.js';
import { WORLD_FX, setPaintDetail } from './world/materials.js';

// (Indonesia's police saloon: optional, a checkout may leave Indonesia's files out: track/layouts/index.js)
const buildPoliceSedan = Object.values(import.meta.glob('./vehicles/policeSedan.js', { eager: true }))[0]?.buildPoliceSedan || null;

/** A snowflake: six arms with their side twigs (the setup's Snow, the snowfall banners). */
const SNOW_SVG = '<svg viewBox="0 0 24 24"><path d="M12 2.6v18.8M3.9 7.3l16.2 9.4M3.9 16.7l16.2-9.4M9.6 3.8 12 6l2.4-2.2M9.6 20.2 12 18l2.4 2.2M3.6 10.4l3.2-.9-.7-3.2M20.4 13.6l-3.2.9.7 3.2M3.6 13.6l3.2.9-.7 3.2M20.4 10.4l-3.2-.9.7-3.2"/></svg>';
const RAIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="cloud" d="M7 15.5h10.2a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.2A3.4 3.4 0 0 0 7 15.5z" /><path d="M8.5 18l-1 2.8M12.5 18l-1 2.8M16.5 18l-1 2.8" /></svg>';

const ICONS = {
  diya: '<svg viewBox="0 0 24 24"><path class="fill" d="M3 13h18c-.8 4.6-4.4 7-9 7s-8.2-2.4-9-7z"/><path class="fill" d="M12 2.5c2.3 3 3.3 4.7 3.3 6.3a3.3 3.3 0 0 1-6.6 0c0-1.6 1-3.3 3.3-6.3z"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path class="cloud" d="M7 15.5h10.2a4 4 0 0 0 .4-8 5.6 5.6 0 0 0-10.8 1.2A3.4 3.4 0 0 0 7 15.5z"/><path d="M8.5 18l-1 2.8M12.5 18l-1 2.8M16.5 18l-1 2.8"/></svg>',
  snow: SNOW_SVG,
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle class="fill" cx="6.5" cy="18" r="2.6"/><circle class="fill" cx="17.5" cy="16" r="2.6"/></svg>',
  road: '<svg viewBox="0 0 24 24"><path d="M9 3 6 21M15 3l3 18"/><path d="M12 5v3M12 11v3M12 17v3"/></svg>',
  unlock: '<svg viewBox="0 0 24 24"><rect class="fill" x="4.5" y="10.5" width="15" height="10.5" rx="2.4"/><path d="M8 10.5V7.8a4 4 0 0 1 7.6-1.7"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4"/><path class="fill" d="M5 4h14l-3 4.5 3 4.5H5z"/></svg>',
  friends: '<svg viewBox="0 0 24 24"><circle class="fill" cx="9" cy="8" r="3.2"/><path class="fill" d="M3 19.5c.4-3.4 2.8-5.4 6-5.4s5.6 2 6 5.4z"/><path d="M15.5 5.2a3 3 0 0 1 0 5.6M18 14.4c1.8.7 2.8 2.4 3 5"/></svg>',
  pad: '<svg viewBox="0 0 24 24"><path class="fill" d="M7 6.5h10a5 5 0 0 1 4.9 4l.9 5.2a2.6 2.6 0 0 1-4.5 2.2L16 15.5H8l-2.3 2.4a2.6 2.6 0 0 1-4.5-2.2l.9-5.2a5 5 0 0 1 4.9-4z"/></svg>',
  target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="4.4"/><circle class="fill" cx="12" cy="12" r="1.6"/></svg>',
  update: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20.5 3.5v5h-5"/></svg>',
  account: '<svg viewBox="0 0 24 24"><circle class="fill" cx="12" cy="8" r="4"/><path class="fill" d="M4.2 20.4c.7-4.1 3.9-6.6 7.8-6.6s7.1 2.5 7.8 6.6z"/></svg>',
  gift: '<svg viewBox="0 0 24 24"><rect class="fill" x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8M12 8.5v12M12 8.5c-1.2-3.6-5.6-4.6-5.6-2.1 0 1.6 2.6 2.1 5.6 2.1zM12 8.5c1.2-3.6 5.6-4.6 5.6-2.1 0 1.6-2.6 2.1-5.6 2.1z"/></svg>',
  auto: '<svg viewBox="0 0 24 24"><use href="#i-auto"/></svg>', // (index.html's own drawing)
  siren: '<svg viewBox="0 0 24 24"><path class="fill" d="M7 17v-5a5 5 0 0 1 10 0v5z"/><path d="M4 20.5h16M12 3v1.6M4.6 6.2l1.2 1.2M19.4 6.2l-1.2 1.2"/></svg>',
};
const RAIN_CHANCE = 0.35;
const ICON = { topSpeed: 'i-speed', accel: 'i-accel', handling: 'i-grip', gun: 'i-aim', armour: 'i-shield' };
/** Points on the auto the garage's cards point at (model space, metres). */
const PART_ANCHORS = {
  handling: new THREE.Vector3(0, 0.3, 1.02), // front tyre (refined from the model below)
  topSpeed: new THREE.Vector3(0, 0.62, -1.12), // engine, under the rear seat
  accel: new THREE.Vector3(0.2, 0.26, -1.46), // exhaust
  gun: new THREE.Vector3(0.84, 1.06, 0.3), // the left gun's receiver (the one facing the garage's camera)
  armour: new THREE.Vector3(0.66, 1.0, -0.55), // the cab's side
};
/**
 * A livery colour the comic shout can be read in (it is outlined in ink):
 * the trim, unless it is too dark (Chennai Sunshine's black), then the body,
 * then yellow.
 */
function readableColor(lv) {
  const lum = (hex) => {
    const c = new THREE.Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  };
  if (lum(lv.trim) > 0.18) return lv.trim;
  return lum(lv.body) > 0.18 ? lv.body : '#ffd23f';
}
const HORN_RANGE = 45; // metres: rivals further away than this are never heard honking
const POSE_EVERY = 0.05; // s: online, each browser streams its auto's pose 20 times a second
const POSE_EVERY_IDLE = 0.25; // … and 4 times a second while parked on the grid
// Play Online: what a bot this browser drives may say, and when (botSay): quick chat by
// number (net/chatlog.js: q = PHRASES, e = EMOJI), the chance at each (x its character's
// chattiness), at most BOT_CHAT_MAX a race, BOT_CHAT_GAP ms apart
const BOT_LINES = {
  takedown: [['e', 0], ['e', 4], ['q', 7]], // 😂 😎 Catch me!
  bumped: [['e', 0], ['q', 2], ['e', 3]], // 😂 Wait for me! 😮
  passed: [['q', 7], ['e', 4], ['e', 1]], // Catch me! 😎 🔥
  wrecked: [['e', 3], ['e', 5], ['q', 2]], // 😮 🙏 Wait for me!
  busted: [['e', 5], ['e', 0]], // 🙏 😂
};
const BOT_SAY = { takedown: 0.6, bumped: 0.2, passed: 0.15, wrecked: 0.35, busted: 0.5 };
const BOT_CHAT_GAP = 12000;
const BOT_CHAT_MAX = 4;
const BUST_VIEW_NET = 3; // s: online, the arrest on screen before the auto is back on the start line (no skipping it)
// Play Online, over the line while others race on: a look at the results this long (held
// while an upgrade is offered), then on to the next race by itself (sooner: NEXT RACE)
const NEXT_LOOK = 8;
// racers who leave within this long of each other share one banner (_racerOut)
const OUT_BATCH_MS = 700;
// online, on the grid: a wait for the lights longer than this shows GET READY and who for (_gridText)
const GRID_WAIT_SHOW = 0.6;

const $ = (id) => document.getElementById(id);
/** The room an invite points at ("roomName" too: the CrazyGames QA tool's example uses it). */
const inviteRoom = (params) => String(params?.room ?? params?.roomName ?? '').trim();
const isPin = (pin) => /^\d{4}$/.test(pin);
const STEP = 1 / 120;
// m: how far off the lens the picture starts, and in a race with nothing near it (_nearPlane)
const NEAR = 0.3;
const NEAR_CLEAR = 1;
/**
 * localStorage: the render resolution a phone settled on (Game._setRatio), { q: 'lite'|'full', r }.
 * (A new name on 2026-12-05: what the first governor saved, as low as 1x, is left behind.)
 */
const RENDER_KEY = 'autorush.renderScale2';
// a hard landing's frame on the road (Game._bottomOut): from this fast (m/s),
// at the front or the back of the auto's floor (model frame)
const BOTTOM_OUT = 3;
const FRAME_FRONT = new THREE.Vector3(0, 0.1, 0.85);
const FRAME_REAR = new THREE.Vector3(0, 0.1, -1.15);
const SLIP_EVERY = 8; // s at least between two SLIPSTREAM! calls
const SLIP_QUIET = 4; // s off the grid with no SLIPSTREAM! call (the whole pack is nose to tail there: noise, and it held up the red light's)
const LEFTOVER_HOT = 6; // s the rivals go for what the player left at a station, or drove past
const RESULT_KEEP = new Set(['place', 'week', 'firstRace', 'cup', 'streak', 'challenge', 'fine', 'lost', 'sack']); // (reward lines never folded away: ui/resultsFit.js)
const RACING = new Set(['countdown', 'race', 'finished', 'busted', 'wrecked']); // (a race on screen)
// Sliding sideways (Game._slide): past SIDESLIP.from of the speed going sideways (the sine of
// the angle between the nose and the way it's going), the tyres scrub, all of it SIDESLIP.span
// further on; never below SIDESLIP.speed m/s.
const SIDESLIP = { from: 0.24, span: 0.4, speed: 7 };
// A pass (Game._passBys): within PASS.lat m to the side, closing at PASS.rel m/s or more.
const PASS = { lat: 3.4, rel: 7 };
const OTHERS_BANG = 0.6; // others' nitro bangs and backfires, against ours at the same distance
// test and dev builds: ?track= races any track of an owned city (in a real
// build only an owned one: tracks are bought one by one)
const DEBUG = !!(import.meta.env.DEV || import.meta.env.VITE_DEBUG);
/** What a rival behind you means by its horn, in the language of the street ("move over", "watch out", "hurry", the horn itself). */
const HORN_WORDS = {
  in: ['HATO!', 'SIDE DO!', 'POM POM!', 'PAA PAA!', 'OYE!'],
  id: ['MINGGIR!', 'AWAS!', 'TIN TIN!', 'PERMISI!', 'WOI!'],
  th: ['LOP NOI!', 'REO REO!', 'PRIN PRIN!', 'PAI PAI!', 'OI!'],
};

/** An auto's exhaust tips, in its own space: one, or a pipe each side (Dr. D's: drdKit.js), every effect out of all of them alike. */
const pipesOf = (v) => (v.model.exhaustPos2 ? [v.model.exhaustPos, v.model.exhaustPos2] : [v.model.exhaustPos]);
const NOTE_QUICK = 2.3; // s: in a race, a banner with others queued behind it gives way after this
const GRID_SLOT_PLAYER = 5; // start 6th: plenty to overtake
// (Game._jumpShot: s in the air or m dropped for the shot, and for its slow motion; s still to fall; s between.
// The mockup said 0.7 s, but the biggest jumps on these roads are about half a second: measured 9 Dec 2026)
/** A gift calendar tile's face (Profile.giftOn): coins, an N₂O start, an auto. */
function giftFace(g) {
  if (g.kind === 'n2o') return '<b class="gc-n2o">N₂O</b><small>START</small>';
  if (g.kind === 'auto') return '<svg class="gc-auto"><use href="#i-auto"/></svg><small>AUTO</small>';
  return `<i class="coin-i"></i><b>${g.points >= 1000 ? `${(g.points / 1000).toFixed(g.points % 1000 ? 1 : 0)}K` : g.points}</b>`;
}

const JUMP_SHOT = { air: 0.4, drop: 2, slowAir: 0.5, slowDrop: 3, left: 0.25, every: 20 };
const JUMP_SLOW = 0.7; // over a big drop, single player: the action slows a little while it flies
// The landing shot (ChaseCamera.landShot): down on the road after a real drop, m/s into it and s
// in the air at least (out of the Cyber City underpass lands at ~3.7, NH-48's loops 3-5, the
// New Delhi Station deck end 11.6), depth 0.6 of the way down at `imp`, all of it at `full`.
const LAND_SHOT = { imp: 5.5, air: 0.4, full: 11, every: 5 };
const COACH_LEAD = 1.6; // s more on the grid before a new player's first race: the controls card first (ui/coach.js; 2.6 until the user found it long, 10 Dec)
// The action dips as the player's blow lands (hitStop): quickly down to `low` of its speed and
// eased back over `time` s (real). It all but stopped until 29 Dec (12% speed for 0.09 s, switched
// on and off): 7 to 11 frames with nothing moving on a 120 Hz screen, which the user felt as lag
// ("i felt lag when i wreck any auto").
const HIT_STOP = { time: 0.17, low: 0.5 };
const HIT_STOP_IN = 0.22; // … of that time: on the way down
const QUALITY_HOLD = 2.5; // s after a city is up before its frames count (_adaptQuality)

async function loadFonts() {
  // Hindi is only ever lettered in Baloo 2 (signs.js), so only Baloo 2's
  // Devanagari files hold up the loading screen
  const specs = [['700 40px "Teko"'], ['600 40px "Teko"'], ['400 40px "Bangers"'], ['700 40px "Baloo 2"', true], ['800 40px "Baloo 2"', true]];
  const timeout = new Promise((r) => setTimeout(r, 4000));
  await Promise.race([Promise.all(specs.map(([s, hindi]) => document.fonts.load(s, hindi ? 'AaZz09 हिन्दी' : 'AaZz09').catch(() => null))), timeout]);
}

/** Escape text for innerHTML (online, racers name themselves). */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export class Game {
  /**
   * sdkReady: the CrazyGames SDK's init promise (saves wait for it).
   * accounts: account/'s start-up promise, or null (no sign-in on this copy
   * of the game): a signed-in player's progress comes down from their
   * account before the saves are read.
   */
  constructor(canvas, sdkReady = Promise.resolve(), { accounts = null } = {}) {
    this.canvas = canvas;
    this.sdkReady = sdkReady;
    this.accountsReady = accounts;
    this.params = new URLSearchParams(location.search);
    this.state = 'loading';
    this.paused = false;
    this.acc = 0;
    this.time = 0;
    this.autopilot = null;
    // weather is rolled once per visit: sometimes Gurugram gets a monsoon shower
    const w = this.params.get('weather');
    this.startRain = w ? w === 'rain' : Math.random() < RAIN_CHANCE;
    this.notes = [];
    // The first click/key anywhere (even on the loading screen) switches
    // sound on. The audio context itself is only created then, or once
    // loading is over: creating one can stall the page (see AudioEngine).
    this.audio = new AudioEngine();
    this.audio.onUnlock = () => this._onSoundOn();
    // a song ended mid-race and the next one came on
    this.audio.onSong = (song) => this.state === 'race' && !this.paused && this._nowPlaying(song);
    this.audio.unlock();
  }

  _onSoundOn() {
    $('soundHint').classList.add('hidden');
    // (a race on its way: its own song at the countdown. A first visit goes from the home straight
    // into race 1, and the menu song, fetched for the moment the track built, was 2.7 MB for nothing)
    if (this.state === 'menu' && !this.raceLoading) this.audio.startMusic('menu');
    else if ((this.state === 'race' || this.state === 'countdown') && !this.paused) this.audio.startMusic('race', false);
    this._weatherAudio();
  }

  /** The weather's sound: rain on the canopy, or on a snowy track the wind (World.setRain). */
  _weatherAudio() {
    const w = this.world;
    this.audio.setRain(w?.raining && !w.snowing ? 1 : 0);
    this.audio.setSnow(w?.snowing ? 1 : 0);
  }

  async init() {
    // everything that only waits on the network runs side by side
    const sdk = this.sdkReady.then(() => CG.loadingStart());
    // (asked for here, before the renderer: phones get the smaller face atlas)
    const quality0 = this.params.get('quality');
    const peopleModel = loadPeople({ lite: quality0 ? quality0 === 'lite' : matchMedia('(pointer: coarse)').matches });
    const autoModel = loadAutoModel(); // downloads while the city is built
    const gunModels = loadGunModels(); // (the guns on every auto and police vehicle, the pickups)
    const propsModel = loadProps();
    const fonts = loadFonts();
    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    }));
    // (asking the driver whether each shader came out right waits for it to finish: 16 ms at the first
    // hit in Safari. Ours are checked in development and by the tests)
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Phones and tablets get the light renderer (?quality=lite|full to
    // override): no MSAA, a smaller shadow map, cheaper rain reflections and
    // low-poly trees from closer in. Their GPUs have a fraction of a laptop's
    // memory bandwidth, and the frame had been sized for a laptop.
    const coarse = matchMedia('(pointer: coarse)').matches;
    const quality = this.params.get('quality');
    this.lite = quality ? quality === 'lite' : coarse;
    smoothShadows(this.lite); // (before any shader is compiled)
    // what this device is (its GPU, memory, cores): graphics that are on by default only on a fast one
    this.deviceTier = detectDeviceTier(renderer.getContext(), navigator, coarse);
    // phones and tablets have 2-3x screens held close to the eye: at 1.5x the
    // 3D looks soft next to the HTML HUD, which the browser draws at full density
    const dprCap = coarse ? 2 : 1.5;
    this.maxPixelRatio = renderRatio(this.params.get('dpr'), window.devicePixelRatio, dprCap);
    this.pixelRatio = this.maxPixelRatio;
    this.clock = new FrameClock();
    // Phones and tablets: an even frame rate and a resolution that follows the GPU
    // (core/frameGovernor.js), starting where this phone settled last time. Not with ?dpr=
    // (tests and tools want the resolution they asked for).
    if (coarse && !this.params.get('dpr')) {
      this.gov = new FrameGovernor();
      // (sharp first: never under 1.5x; at 1.13x a phone's race looked blurred next to the live 2x, 2026-12-05)
      this.minPixelRatio = Math.min(this.maxPixelRatio, 1.5);
      this.pixelRatio = startRatio({ max: this.maxPixelRatio, floor: this.minPixelRatio, saved: this._savedRatio() });
    }
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, NEAR, 2000);
    this.post = new PostFX(renderer, { lite: this.lite });

    this.festival = festivalNow(this.params);
    if (this.festival) document.body.classList.add('festive-' + this.festival);
    this.world = new World(this.scene, { lite: this.lite, renderer, festival: this.festival });
    this.world.sightOn = this.params.get('sight') !== 'off'; // (?sight=off draws all of the city, seen or not: world/sight.js)
    // each time of day grades the picture its own way (palette `post`)
    const postBase = { ...this.post.params };
    const HEAD = { intensity: 60, distance: 45, angle: 0.55, penumbra: 0.6, decay: 1.2 };
    /**
     * A preset's grading and air for PostFX, its headlight and the autos' own light, as this
     * world's look sets them (onPreset; and a Doomsday world seen through a portal before it's
     * up: race/PortalView.js). env: its world's (dofScale, fogScale).
     */
    this.postLookOf = (p, env = this.world.env) => {
      const o = { head: { ...HEAD, ...(p.headlight || {}) }, selfLight: p.autoSelfLight ?? 0.06 };
      for (const k of ['bloomStrength', 'threshold', 'exposure', 'outlineStrength', 'vignette', 'saturation', 'contrast', 'warm', 'dof', 'ao', 'shafts']) o[k] = p.post?.[k] ?? postBase[k];
      // (a track whose far distance is mountains, not a city's haze: less of the far blur, env.dofScale)
      o.dof *= env?.dofScale ?? 1;
      // the air and the sun, for the camera passes
      o.sunDir = new THREE.Vector3(...p.sunDir).normalize();
      o.sunColor = new THREE.Color(p.sunColor);
      o.hazeColor = new THREE.Color(p.hazeColor || p.fogColor);
      o.hazeSun = new THREE.Color(p.hazeSun || p.sunColor);
      o.hazeDensity = (p.hazeDensity ?? 0) * (env?.fogScale ?? 1);
      // the air by the ground: the glow round the street lamps, the mist on the road (thicker in the rain)
      const damp = this.world.raining ? 1.7 : 1;
      o.lampAir = (p.lampAir ?? 0) * damp;
      o.lampHue = p.lampHue || null;
      o.mist = (p.mist ?? 0) * (env?.mistScale ?? 1) * damp;
      o.mistTop = p.mistTop ?? 6;
      o.mistColor = new THREE.Color(p.mistColor || p.hazeColor || p.fogColor);
      o.sharpen = this.lite ? 0 : p.sharpen ?? 0.3;
      o.gradeShadow = new THREE.Vector3(...(p.shadeTint || [0, 0, 0]));
      o.gradeLight = new THREE.Vector3(...(p.lightTint || [0, 0, 0]));
      return o;
    };
    this.world.onPreset = (p) => {
      const o = this.postLookOf(p);
      const pp = this.post.params;
      for (const k of ['bloomStrength', 'threshold', 'exposure', 'outlineStrength', 'vignette', 'saturation', 'contrast', 'warm', 'dof', 'ao', 'shafts', 'hazeDensity', 'lampAir', 'lampHue', 'mist', 'mistTop', 'sharpen']) pp[k] = o[k];
      for (const k of ['sunDir', 'sunColor', 'hazeColor', 'hazeSun', 'mistColor', 'gradeShadow', 'gradeLight']) pp[k].copy(o[k]);
      // the player's headlight: a broad soft beam at night, off by day
      if (this.headlight) Object.assign(this.headlight, o.head);
      // (what an underpass's gloom eases away from, see frame())
      this.exposureBase = this.post.params.exposure;
      this.bloomBase = this.post.params.bloomStrength;
      this.headBase = this.headlight?.intensity ?? 0;
      // smoke and dust are unlit sprites: dim them with the light
      this.particleLight = p.particleLight ?? 1;
      this.particles?.setLight(this.particleLight);
    };
    const loadFill = $('loadFill');
    const loadText = $('loadText');
    // the bar crept forward by itself while the game downloaded (see
    // index.html): the rest of the loading fills what's left from there
    let barStart = null;
    const bar = (f) => {
      if (barStart === null) {
        barStart = Math.min(0.3, loadFill.getBoundingClientRect().width / (loadFill.parentElement.clientWidth || 1));
        loadFill.classList.remove('boot');
      }
      loadFill.style.width = `${(100 * (barStart + f * (1 - barStart))).toFixed(1)}%`;
    };
    const progress = (from, to) => (p, label) => {
      bar(from + p * (to - from));
      loadText.textContent = label + '…';
    };
    await fonts; // signboards are lettered in the game fonts
    await this.world.init(progress(0, 0.2));
    await peopleModel; // (the crowds in the city)
    await propsModel;

    // ---- the autos: one per livery (the showroom line-up and the
    // single-player grid). Built while the SDK is still starting up, so
    // they're given their track once it's known.
    loadText.textContent = 'Starting the autos…';
    await autoModel;
    await gunModels;
    await new Promise((r) => requestAnimationFrame(r));
    // an online race can need a second of the same livery, and those are
    // built when first needed (see _raceAuto)
    this.fleet = [];
    this.extraAutos = [];
    for (const [i, lv] of LIVERIES.entries()) {
      this.fleet.push(this._buildVehicle(lv, i));
      bar(0.2 + (0.12 * (i + 1)) / LIVERIES.length);
      if (i % 2) await new Promise((r) => setTimeout(r)); // let the loading screen paint
    }
    loadText.textContent = 'Loading your progress…'; // (only seen while the SDK is slow)
    await sdk; // saves live in the SDK's data module
    // a signed-in player's progress comes from their account first (account/)
    this.accounts = await this.accountsReady;
    // the portal can ask for silence (its own mute button / settings)
    CG.onSettings((st) => this._platformSettings(st));
    // (on CrazyGames the platform says what the device is, and so whether it gets the touch controls)
    const device = CG.deviceType;
    if (device) document.body.classList.toggle('touch', device !== 'desktop');
    // the garage shows the track raced last (a race then picks one at random),
    // in the city picked last; ?track= / ?city= pin them (testing)
    const kept = store('settings');
    const saved = normalizeSettings(kept, this.params);
    // (a phone's High detail, before its first city is built: Settings, _applyDetail)
    this._detailFlags(saved.hiDetail);
    this.profile = new Profile(store);
    // event autos won (Dr. D's): each recorded by the API, its pass kept for online (net/prizes.js)
    this.prizeNet = new PrizeClient({ profile: this.profile, who: () => ({ device: deviceId(), token: this.accounts?.signedIn ? this.accounts.session.token : null }) });
    setTimeout(() => this.prizeNet.sync(), 4000);
    const forced = this.params.get('track');
    // a first visit: the player's own country's first city (core/homeCountry.js: Bandung for
    // someone in Indonesia, the user's call 9 Dec 2026), so race 1 is on a road they know
    this.homeCountryId = homeCountry();
    const homeCity = !forced && !this.params.get('city') ? firstCity(this.homeCountryId, { kept, races: this.profile.races }) : null;
    const asked = forced ? TRACKS[trackIndex(forced)].city : this.params.get('city') || homeCity || saved.city;
    const requestedCity = cityOf(asked).id;
    const city = this.profile.ownsCity(requestedCity) ? requestedCity : 'gurugram';
    // the track picked last (START races it), if it is still the player's;
    // else the city's first, which comes with it
    const last = TRACKS[trackIndex(saved.track)];
    const pinned = forced && TRACKS[trackIndex(forced)].city === city && (DEBUG || this.profile.ownsTrack(TRACKS[trackIndex(forced)].id));
    this.trackIdx = pinned ? trackIndex(forced) : saved.track && last.city === city && this.profile.ownsTrack(last.id) ? trackIndex(saved.track) : cityTracks(city)[0];
    this.track = new Track(TRACKS[this.trackIdx]);
    await this.world.buildTrack(this.track, progress(0.32, 0.94));
    this._sayGo();
    for (const v of this.fleet) v.track = this.track;

    // ---- progress: points, owned autos, upgrades, streaks, daily challenges
    this.challenges = new Challenges(store);
    // Rani and Ustaad: a comic panel at each of a new player's firsts, the race in slow motion
    // under it, and Rani's notes on the home (ui/guide.js), in the player's language
    this.lessons = new Lessons(this, { seen: (v) => !!this._screenRect(v) }); // (the rivals playing along with the talks)
    this.guide = new Guide({
      store,
      races: () => this.profile.races,
      lang: () => this._talkLang(),
      host: () => this.settings?.host || 'rani',
      input: (focus) => this._guideKey(focus === 'fire' ? 'Fire' : 'Nitro'),
      // (from a new player's very first race, the user's call of 10 Dec; not while a rival plays
      // along with another talk, nor over Rani's tour or the controls card, nor while an
      // autopilot drives the player's auto; ?guide=off: the browser tests' races)
      enabled: (key) => !this.autopilot && this.params.get('guide') !== 'off' && !this.lessons.holds(key) && !this.tour?.showing && !this._coachUp(),
      onEnd: (key) => this.lessons.go(key),
      rect: (focus) => (focus === 'prey' ? this._screenRect(this.lessons.now?.v) : null),
    });
    // Rani's tour, once a new player's first race is over, and for a player back for another
    // visit on the home as the game loads (ui/tour.js): the screens it goes round, each "up"
    // only with nothing over it
    const shown = (id) => !!$(id) && !$(id).classList.contains('hidden');
    if (this.params.get('tour') === '1') store('tour', null); // (?tour=1: once more, to see it again)
    this.tour = new Tour({
      store,
      lang: () => this._talkLang(),
      host: () => this.settings?.host || 'rani',
      tap: () => this._guideKey('Fire').tap,
      screens: {
        results: () => this.state === 'results' && !this.net && shown('results') && this._resultsQuiet(),
        home: () => this.state === 'menu' && shown('menu') && this._quiet(),
        lobby: () => this.state === 'lobby' && shown('lobby') && !this.mp?.inRoom && !this.mp?.isPublic && this._quiet(),
        garage: () => this.state === 'garage' && shown('garage') && this._quiet(),
        missions: () => shown('chalPop'),
        ranks: () => shown('ranksPop'),
        crew: () => shown('crewPop'),
        settings: () => this.settingsUI.isOpen,
        setup: () => shown('setup'),
      },
      gone: () => RACING.has(this.state),
      big: (page, onEnd) => this.guide.show(page, onEnd),
      load: (art, lang) => this.guide.load(art, lang),
      name: () => this._ownName(),
      // (signed in already: what that keeps; the newest country in the game the player isn't from
      // nor racing in already: that)
      lineFor: (st) => {
        if (st.id === 'signin' && this.accounts?.signedIn) return 'signedIn';
        if (st.id === 'country') {
          for (const [k, line] of [['th', 'countryTh'], ['id', 'countryId']]) {
            if (COUNTRIES.some((c) => c.id === k) && countryOf(this.settings.city) !== k && this.homeCountryId !== k) return line;
          }
        }
        return null;
      },
      onEnd: (how) => {
        track('tour_end', { how, back: this.tour.back ? 1 : 0 });
        // (over on the home, skipped: what waited for it, the day's gift, then the update card.
        // Its last step is START itself: that tap ends the tour before the race's own click
        // handler runs, so look a moment later, once startRace has begun (adPending): the gift
        // then waits for the home after the race, never over the race, 11 Dec bug)
        setTimeout(() => {
          if (this.state !== 'menu' || this.adPending) return;
          this._maybeDaily();
          if ($('daily').classList.contains('hidden') && this.newsLater) this._maybeNews();
        }, 0);
      },
    });
    // (a mouse wheel over the home's rows of countries, cities and tracks scrolls them along)
    for (const row of [$('countryTabs'), document.querySelector('#menu .city-stops'), $('trackTabs')]) wheelSideways(row);
    setTimeout(
      () =>
        findPlace({ store, base: ranksBase(), override: this.params.get('where') }).then((p) => {
          this.talkPlace = p;
          this._applyTags(); // (where they are known: the Christmas autos' tags in their state's language)
        }),
      this.params.get('where') ? 0 : 2500
    );
    this.reminders = new Reminders({ store, boxReadyAt: () => Date.now() + this.profile.boxLeft() }); // (the app's: app/reminders.js)
    this.reminders.plan();
    const savedLivery = Math.min(LIVERIES.length - 1, saved.livery ?? 0);

    // ---- settings
    this.settings = {
      // an auto browsed in the garage but never unlocked can't be raced
      livery: this.profile.owns(LIVERIES[savedLivery].id) ? savedLivery : 0,
      city,
      track: TRACKS[this.trackIdx].id, // (picked on the home screen's track row: the next race's)
      laps: saved.laps ?? 3,
      difficulty: saved.difficulty ?? 'normal',
      // (the player chose them in the race setup: a new player's starter races leave them be)
      lapsPicked: saved.lapsPicked,
      diffPicked: saved.diffPicked,
      fullActionSeen: saved.fullActionSeen, // (the starter route is over: progress/starter.js)
      time: saved.time,
      hours: saved.hours, // (a night street's own hour, once picked: _hour)
      weather: this.startRain ? 'rain' : 'clear',
      musicVol: saved.musicVol ?? VOL_DEFAULT,
      musicVolMp: saved.musicVolMp, // (in a multiplayer room: its own level, low to start with)
      sfxVol: saved.sfxVol ?? VOL_DEFAULT,
      rumble: saved.rumble ?? 1, // controller vibration: 0 off, 0.5 light, 1 full
      camera: saved.camera, // the view behind the auto (CAMERA_MODES)
      sky: saved.sky, // sky reflections: true / false, or null for this device's default
      fps: saved.fps, // Settings → Show frame rate
      blur: saved.blur, // Settings → Motion blur
      hiDetail: saved.hiDetail, // Settings → High detail (phones and tablets: off unless turned on)
      // Settings → Touch (core/touchDrive.js, ui/touch.css)
      drive: saved.drive,
      drivePicked: saved.drivePicked,
      touchAlpha: saved.touchAlpha,
      touchSize: saved.touchSize,
      lefty: saved.lefty,
      tiltSens: saved.tiltSens,
      tiltZero: saved.tiltZero,
      talk: saved.talk, // Settings → Language: what Rani and Ustaad talk in ('auto': the player's state's)
      host: saved.host, // Settings → Guide: 'rani', or 'ustaad' in all her places too
    };
    this._applyTags();
    this._applyEnv();
    this._applyFps();
    this._applyBlur();
    this._starterSetup(); // (a new player's first races: progress/starter.js)
    if (requestedCity !== city) this._saveSettings();
    this.audio.setVolume('music', this.settings.musicVol, { unmute: false });
    this.audio.setVolume('sfx', this.settings.sfxVol, { unmute: false });
    this.post.noiseTexture = WORLD_FX.uBrush.value;
    this.post.params.lamps = WORLD_FX.uEnvLamps.value; // (their glow in the air: the same few the road is lit by)
    this.world.applyPreset(this._hour(TRACKS[this.trackIdx].id));
    this.world.setRain(this.settings.weather === 'rain', true);
    PHYS.surfaceGrip = this.world.raining ? PHYS.wetGrip : 1;
    this.world.onThunder = (delay, strength, o) => this.audio.thunder(delay, strength, o);
    // (where the next frame shows open sky: lightning aims its random bolts there. frame() takes it)
    this.world.skyProbe = () => new Promise((done) => (this._skyProbe = done));
    this._weatherAudio();

    // ---- race systems
    this.racing = new RacingData(this.track);
    this.vehicles = this.fleet; // the autos taking part in whatever is on screen
    this.particles = new Particles(this.scene);
    this.skids = new SkidMarks(this.scene);
    this.beam = new HeadlightPool(this.scene, this.world.mats.lightPool);
    this.cornerGuide = new CornerGuide(this.scene); // (arrows into a bend, for players learning the road)
    this.trails = new LightTrails(this.scene); // (the tail lamps' red lines at speed)
    this.crashes = new Crashes(this); // takedowns: flips, debris, the slow-motion cut scene
    this.finishCine = new FinishCine(this); // over the line: the auto drifts to a stop by itself, a camera by the road
    this.throneCine = new ThroneCine(this); // (the Doomsday fight's last shot: his wreck onto the throne, race/ThroneCine.js)
    // lamp posts, signs, bins… knocked flat (world/solids.js decides what breaks);
    // a lamp's lit glass falls as plain painted glass: it has gone out
    this.wreckage = new Wreckage(this.scene, { lite: this.lite, lampOff: this.world.mats.plain });
    this.pickups = new NitroPickups(this.scene, this.track, this.world.mats.tex.glow);
    // chases: heat, the jeeps and bikes, roadblocks, getting caught
    const mats = this.world.mats;
    setPolicePlates(TRACKS[this.trackIdx].city); // (Gurugram's are HR, Delhi's DL)
    // (the police of the country the race is in: India's jeeps and bikes, Indonesia's or
    // Thailand's saloons and traffic bikes: Police.restyle swaps them when the city changes)
    const policeStyle = () => countryOf(TRACKS[this.trackIdx].city);
    this.police = new Police(this, {
      style: policeStyle(),
      build: (kind, seed, style = policeStyle()) => {
        const o = { glowTexture: mats.tex.glow, shadowMaterial: mats.shadowBlob, poolMaterial: mats.lightPool, lite: this.lite, seed, style };
        const model = kind === 'jeep' ? (style !== 'in' && buildPoliceSedan ? buildPoliceSedan(o) : buildPoliceJeep(o)) : buildPoliceBike(o);
        // (a jeep's mounted guns; a bike has none: its rider raises a pistol, policeModel.js)
        if (kind === 'jeep') model.guns = mountGuns(model, kind, { lite: this.lite, parent: model.shell || model.body });
        return model;
      },
      cones: buildPoliceCones(),
      report: track,
    });
    // guns: who shoots whom, health, wrecks (weapons/Combat.js), and the weapons lying in the road
    const meshes = (name, o = {}) => weaponMesh(name, { lite: this.lite, ...o });
    // (on the Christmas event's Park Street a laid mine is a fake gift, its lamp in the bow: race/gifts.js)
    this.combat = new Combat(this, { fx: new GunFx(this.scene), meshes: (name, o = {}) => (name === 'mine' && this.gifts?.on ? this.gifts.fakeMesh() : meshes(name, o)) });
    this.combat.feel = new HitFeel(this);
    this.charms = new Charms(this.scene);
    this.weaponPickups = new WeaponPickups(this.scene, this.track, meshes, mats.tex.glow);
    pairStations(this.pickups.items, this.weaponPickups.items); // (a can and the weapon beside it)
    this.repairs = new RepairPickups(this.scene, this.track, meshes, mats.tex.glow); // (repair kits, between stations)
    // (the Christmas event's Park Street: all of them gift-wrapped, gold gifts and Santa's sack: race/gifts.js)
    this.gifts = new Gifts(this.scene, mats.tex.glow);
    this.speedRing = new SpeedRing();
    this.chase = new ChaseCamera(this.camera);
    this.chase.setMode(this.settings.camera);
    this.chase.setScreen(window.innerWidth, window.innerHeight);
    this.input = new Input();
    this.autoGas = new AutoGas();
    // nitro earned by driving: near misses, drifts, air, overtakes, slipstreams, takedowns
    this.nitroEarn = new NitroEarn({ onGain: (kind, label, amount) => this._nitroGain(kind, label, amount) });
    this._applyTouch();
    this.input.onAction = (a) => this.onAction(a);
    this.input.onPadMenu = (cmd) => this._onPadMenu(cmd);
    this.input.onPadScroll = (amount) => this.padNav.scroll(amount * 1.5);
    this.input.pads.onChange = (pad, on) => this._padConnected(pad, on);
    this.padNav = new PadNav();
    this.haptics = new Haptics(this.input.pads);
    this.haptics.scale = this.settings.rumble;
    this.hud = new HUD(this.track);
    this.starCard = new StarCard(this.hud.root); // (the track's star goals in a race: ui/starCard.js)
    this.hud.police = this.police; // (its units on the minimap)
    this.policeHud = new PoliceHUD(this.hud);
    this.pointsHud = new PointsHUD();
    this.coach = new CoachUI({ onGone: () => this._coachGone() }); // (the controls card over a new player's first race)
    this.pointsHud.onChange = () => this.hud?.restackSoon();
    this.garage = new GarageUI(this.profile, {
      onUpgrade: (key) => this._onUpgraded(key),
      onDenied: () => this.audio.denied(),
    });
    this.ai = new Map();

    // player's headlight beam. Not a child of the auto it shines from: hiding that auto (a
    // cut scene's camera passing through it) would take the light out of the frame, and a
    // frame with a light fewer recompiles every lit material at once (2026-12-04: 21
    // shaders, a freeze of seconds at the end of the takedown shot). headRig follows the
    // auto instead (_followHeadlight).
    this.headlight = new THREE.SpotLight(0xfff0d0, 60, 45, 0.55, 0.6, 1.2);
    this.headTarget = new THREE.Object3D();
    this.headRig = new THREE.Group();
    this.headRig.name = 'headlight';
    this.headRig.matrixAutoUpdate = false;
    this.headRig.add(this.headlight, this.headTarget);
    this.scene.add(this.headRig);
    if (this.world.preset) this.world.onPreset(this.world.preset); // (set up for the current time of day)

    this._bindUI();
    // online races: only offered when this build knows a race server
    const mpUrl = serverUrl();
    if (mpUrl) this._initMultiplayer(mpUrl);
    // an invite link (?room=1234, or the CrazyGames invite parameter)
    const invite = this.params.get('room') || CG.inviteParam('room') || CG.inviteParam('roomName');
    this.pendingRoom = this.mp && invite ? invite.trim() : null;
    // a crew's invite link (?crew=CODE): its page first, before race 1, gifts and Rani's tour (ui/crew/)
    this.crewLink = !!this.accountsReady && takeCrewLink(this.params);
    // CrazyGames "play with friends": open straight into a new room
    this.instantRoom = !!this.mp && !this.pendingRoom && CG.isInstantMultiplayer;
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.haptics.stop();
      if (document.hidden && (this.state === 'race' || this.state === 'countdown')) this.togglePause(true);
      this.audio.setHidden(document.hidden);
    });
    this.resize();
    this.enterMenu();
    // every panel whole on the screen, at any window size (ui/fit.js); the results have shorter versions
    this.resultsPanel = $('results').querySelector('.results-panel');
    watchPanel(this.resultsPanel, { levels: RESULT_LEVELS, onLevel: (n) => resultsLevel(this.resultsPanel, n) });
    // (the Online screen: its banner big, else small, only where everything fits at full size; else none)
    const lobbyPanel = $('lobby').querySelector('.lobby-panel');
    watchPanel(lobbyPanel, { levels: 2, roomy: 1, onLevel: (n) => (lobbyPanel.dataset.foot = ['big', 'small', 'off'][n]) }); // (never an ad word on game UI: blockers hide [data-ad] on some sites already)
    watchPanels();
    if (this.params.get('view')) $('menu').classList.add('hidden'); // clean debug shots
    loadText.textContent = 'Warming up the engine…';
    bar(0.96);
    await this._warmUp();
    bar(1);
    $('loading').classList.add('hidden');
    CG.loadingStop();
    // (analytics: the menu is up, this long after the page was asked for: where a visitor who
    // never races gives up, the loading or the menu)
    track('game_ready', { load_s: Math.round(performance.now() / 100) / 10, new_player: this.profile.races ? 0 : 1 });
    this.last = performance.now();
    this.renderer.setAnimationLoop((t) => this.frame(t));
    this.booted = true;
    // a first visit: straight into race 1, no home screen to read first (the user's pick,
    // 9 Dec 2026). Once per device; never on the way into a friend's room. (?home=1: the
    // browser tests, which start from the home)
    if (!this.profile.races && !store('firstGo') && !this.params.get('home') && !this.params.get('view') && !this.pendingRoom && !this.instantRoom && !this.crewLink && this._starterRace()) {
      store('firstGo', 1);
      track('first_auto_start');
      this.startRace();
      return;
    }
    this._maybeDaily();
    // the weather banner waits until the daily bonus (if any) is claimed
    this.bootRainNote = this.world.raining;
    if ($('daily').classList.contains('hidden')) {
      this._bootNotes();
      this._joinPendingRoom();
    }
  }

  _buildVehicle(lv, seed, extra = {}) {
    const opts = {
      ...extra,
      glowTexture: this.world.mats.tex.glow,
      shadowMaterial: this.world.mats.shadowBlob,
      // (Dr. D rides alone; Christmas Baba's and Taara's back seats hold the sack, the presents, the tree)
      passengers: lv.kit === 'drd' || lv.xmas === 'santa' || lv.xmas === 'star' ? 0 : [0, 1, 2, 0, 1, 2, 1, 0][seed % 8],
      seed,
      cap: seed % 3 === 1,
      lite: this.lite,
      garland: this.festival === 'diwali',
      // (a Christmas auto's rear panel in the player's language: _applyTags)
      tag: lv.tags ? tagText(lv, this._talkLang()) : undefined,
    };
    const model = buildAuto(lv, opts);
    this.scene.add(model.root);
    const v = new Vehicle({ track: this.track, model, livery: lv, name: lv.name });
    v.guns = mountGuns(model, 'auto', { lite: this.lite }); // (one each side of the cab, pointing forward)
    return v;
  }

  /**
   * The Christmas autos' rear panels in the player's language (liveries.js tagText): Settings →
   * Language, else where they are (Hindi in the Hindi belt, Tamil in Tamil Nadu… English outside
   * India). The script's font first: a canvas letters with whatever is loaded when it paints.
   */
  async _applyTags() {
    const autos = this._allAutos().filter((v) => v.livery.tags && v.model?.setTag);
    if (!autos.length) return;
    const lang = this._talkLang();
    const words = autos.map((v) => tagText(v.livery, lang));
    if (document.fonts?.load) {
      const load = Promise.all(words.map((t) => document.fonts.load(`700 78px ${scriptFace(t).face.split(',')[0]}`, t).catch(() => null)));
      await Promise.race([load, new Promise((r) => setTimeout(r, 4000))]);
    }
    if (lang !== this._talkLang()) return; // (changed again while the font came: that call paints)
    autos.forEach((v, i) => v.model.setTag(words[i]));
  }

  /** The race buttons' "let's go" in the city's language: Hindi's चलो!, Indonesia's AYO!, Thailand's ไป! */
  _goWord() {
    return { id: 'AYO!', th: 'ไป!' }[countryOf(this.track?.layout.city)] || 'चलो!';
  }

  _sayGo() {
    const go = this._goWord();
    if (this.hud) this.hud.goWord = go; // (the countdown's measure of the word it ends on)
    for (const el of document.querySelectorAll('.big-btn .hi')) el.textContent = go;
  }

  /** Every auto built so far, whether or not it is in use. */
  _allAutos() {
    return [...this.fleet, ...this.extraAutos, ...Object.values(this.localAutos || {}).flat()];
  }

  /**
   * The single-player grid: the player and seven rivals. In a country with an
   * auto of its own (Indonesia's, Thailand's tuk-tuk) the rivals drive that, in
   * its cities' colours (built the first time); elsewhere the Indian autos (a kit auto races there only as
   * the player's own). The crews dress for the country. An event's own prize
   * autos race on its track, first on the grid's list (Park Street's three
   * Christmas autos: seen out on the road, the card's prizes; the user, 22 Dec),
   * and nowhere else.
   */
  _gridAutos(player) {
    const country = countryOf(this.track.layout.city);
    const event = this.track.layout.event;
    let rivals;
    if (COUNTRY_RIVALS[country]) {
      this.localAutos ||= {};
      this.localAutos[country] ||= COUNTRY_RIVALS[country].map((lv, i) => {
        const v = this._buildVehicle(lv, (country === 'th' ? 200 : 100) + i, { crew: country });
        v.track = this.track;
        return v;
      });
      rivals = this.localAutos[country];
    } else {
      // (an event's prize only on that event's track: the Christmas autos have no kit; Dr. D's has, the boss's)
      const prize = this.fleet.filter((v) => v !== player && !v.livery.kit && event && v.livery.reward === event);
      rivals = [...prize, ...this.fleet.filter((v) => v !== player && !v.livery.kit && !v.livery.reward)];
    }
    const grid = [player, ...rivals.filter((v) => v !== player).slice(0, 7)];
    for (const v of grid) v.model.setCrew?.(country);
    return grid;
  }

  _bootNotes() {
    UpdateUI.welcomeBack((note) => this.notify(note));
    this.stopVersionWatch ||= watchVersion(() => this.updates.site(), { force: this.params.get('updates') === '1' });
    this._maybeNews();
    // a player from before tracks were sold one by one: once, why some are locked now
    if (this.profile.olderSave && !this.params.get('nodaily')) {
      this.profile.olderSave = false;
      const can = this.profile.affordableTrack(this.settings.city) || CITIES.map((c) => this.profile.affordableTrack(c.id)).find(Boolean);
      this.notify({
        icon: 'unlock',
        title: 'TRACKS UNLOCK ONE BY ONE',
        text: can ? `Your coins can buy ${can.name} now — tap it on the track row` : 'Tap a locked track to see its price — your coins buy it',
        duration: 5,
      });
    }
    // a greeting, once a visit (tests that ask for no pop-ups get none of it)
    if (this.festival === 'diwali' && !this.greeted && !this.params.get('nodaily')) {
      this.greeted = true;
      this.notify({ icon: 'diya', cls: 'festive', title: 'HAPPY DIWALI!', text: 'शुभ दीपावली — the whole city is lit up for you', duration: 4.5 });
    }
    if (!this.bootRainNote) return;
    this.bootRainNote = false;
    // the "new update" card goes first: the rain's banner waits until it has
    // gone (and is dropped if the player has left the home screen by then: a
    // race in the rain says so itself)
    this._afterNews(() => this.state === 'menu' && (this.world.snowing ? this._rainNote('FRESH SNOW!', `It’s snowing in ${cityOf(this.settings.city).name} — roads are slippery`) : this._rainNote('MONSOON SHOWER!', `It’s raining in ${cityOf(this.settings.city).name} — roads are slippery`)));
  }

  /**
   * Compile every shader without blocking the page (the GPU driver links them
   * in the background), then draw one frame behind the loading screen so the
   * shadow and post-processing programs exist too. Without this the first
   * visible frames stall for several hundred milliseconds.
   */
  async _warmUp() {
    this.update(1 / 60); // pose the camera for the current screen
    await this._withAll(() => this.post.compileAsync(this.scene, this.camera));
    for (const c of this.world.crowds) c.warm(); // (the crowds' buffers too)
    // one frame with all of it drawn builds the shadows' shaders too
    this._withAll(() => this.post.render(this.scene, this.camera, 1 / 60));
    this.post.skyMask(this.camera)?.catch(() => {}); // (the lightning's look at the sky)
    await new Promise((r) => requestAnimationFrame(() => r()));
  }

  /** fn() with everything that comes and goes in a race in the scene (lightning, debris, the police, a hit's white): what compiles then never does mid-race. */
  _withAll(fn) {
    return this.world.precompile(() => this.crashes.debris.precompile(() => this.police.precompile(() => (this.combat?.feel ? this.combat.feel.precompile(this.scene, fn) : fn()))));
  }

  /** Sound prompts are overlays: desktop top center, mobile below the logo. */
  _soundHint() {
    $('soundHint').classList.toggle('hidden', this.audio.live || (this.state !== 'menu' && this.state !== 'lobby'));
  }

  // ------------------------------------------------------------------ UI
  _bindUI() {
    const s = this.settings;
    this.cityUnlockUI = new CityUnlockUI({
      profile: this.profile,
      audio: this.audio,
      onUnlock: (id) => this._cityUnlocked(id),
      onTrackUnlock: (id) => this._trackUnlocked(id),
    });
    // the city's tracks under the city switch: pick one, or see what a locked one costs
    this.trackRow = new TrackRowUI({
      profile: this.profile,
      root: $('trackTabs'),
      onPick: (id) => (this.profile.ownsTrack(id) ? this.selectTrack(id) : this._pickBuy(id)),
      onLocked: (id, button) => {
        this.audio.init();
        this.cityUnlockUI.openTrack(id, button);
      },
      // (the stars and best place each card shows: the race setup's difficulty's)
      diff: () => this.settings.difficulty,
    });
    const refreshSeg = () => {
      document.querySelectorAll('.seg[data-opt]').forEach((seg) => {
        const key = seg.dataset.opt;
        const now = String(key === 'time' ? this._hour() : s[key]);
        seg.querySelectorAll('button').forEach((b) => {
          const selected = now === b.dataset.v;
          b.classList.toggle('on', selected);
          b.setAttribute('aria-pressed', String(selected));
        });
      });
    };
    document.querySelectorAll('.seg[data-opt]').forEach((seg) => {
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const key = seg.dataset.opt;
        if (key === 'city') {
          this.audio.init();
          this.setCity(b.dataset.v);
          return;
        }
        if (key === 'time') this._setHour(b.dataset.v);
        else s[key] = key === 'laps' ? +b.dataset.v : b.dataset.v;
        // (the player's own choice: a new player's starter races leave it be from now on)
        if (key === 'laps') s.lapsPicked = true;
        if (key === 'difficulty') s.diffPicked = true;
        if (key === 'weather') this.setWeather(s.weather === 'rain');
        refreshSeg();
        this._saveSettings();
        if (key === 'difficulty') this.trackRow?.refresh(); // (the cards' stars: this difficulty's)
        this._bestText();
        this._raceLine();
        this.audio.init();
        this.audio.click();
      });
    });
    refreshSeg();
    this._refreshSeg = refreshSeg;
    this.raceSetupUI = new RaceSetupUI({ audio: this.audio, onClose: () => this._raceLine() });
    // a new version going up while this game is open: say so, then restart into it
    this.updates = new UpdateUI({
      racing: () => RACING.has(this.state),
      notify: (note) => {
        this.clearNotes(); // (in front of whatever else was queued)
        this.notify(note);
      },
      hold: (note) => this.holdNote(note),
      holdText: (text) => this.holdNoteText(text),
      release: () => this.releaseNote(),
      leaveRoom: () => this.mp?.inRoom && this.mp.leave(),
    });
    this._showCity();
    // settings: the gear on the home screen, and the pause menu
    this.settingsUI = new SettingsUI({
      audio: this.audio,
      reminders: this.reminders,
      pads: this.input.pads,
      haptics: this.haptics,
      onVolume: (kind, step) => {
        // (the music's level in a room is the multiplayer one: single-player keeps its own)
        s[kind === 'music' ? (this.mp?.inRoom ? 'musicVolMp' : 'musicVol') : 'sfxVol'] = step;
        this._saveSettings();
      },
      onRumble: (scale) => {
        s.rumble = scale;
        this._saveSettings();
      },
      camera: this.chase,
      onCamera: (mode) => this._setCamera(mode),
      // (available: a city in this build has it; the app without Bandung has none)
      env: () => ({ on: this.skyOn, device: this.deviceTier, here: envCity(this.track?.layout.city), available: CITIES.some((c) => envCity(c.id)), phone: this.lite }),
      onEnv: (on) => {
        s.sky = on;
        this._saveSettings();
        this._applyEnv();
        this._resetSharpness();
      },
      fps: () => s.fps,
      onFps: (on) => {
        s.fps = on;
        this._saveSettings();
        this._applyFps();
      },
      // Settings → Language: what Rani and Ustaad talk in ('auto': the player's state's)
      talk: () => ({ setting: s.talk, lang: this._talkLang() }),
      onTalk: (v) => {
        s.talk = v;
        this._saveSettings();
        this._applyTags(); // (the Christmas autos' tags too)
      },
      // Settings → Guide: Rani (with Ustaad on his own lines), or Ustaad everywhere
      host: () => s.host,
      onHost: (v) => {
        s.host = v;
        this._saveSettings();
      },
      blur: () => s.blur,
      onBlur: (on) => {
        s.blur = on;
        this._saveSettings();
        this._applyBlur();
        this._resetSharpness();
      },
      // (phones and tablets: a computer always has it)
      // Settings → Touch (core/touchDrive.js, ui/touch.css)
      touch: () => ({ drive: s.drive, alpha: s.touchAlpha, size: s.touchSize, lefty: s.lefty, sens: s.tiltSens, tilt: this.input.tilt.state }),
      onTouch: (patch) => {
        Object.assign(s, patch);
        this._saveSettings();
        this._applyTouch();
      },
      askTilt: () => this._askTilt(),
      onCalibrate: () => {
        s.tiltZero = Math.round(this.input.tilt.calibrate() * 10) / 10;
        this._saveSettings();
      },
      detail: () => ({ on: s.hiDetail === true, available: this.lite }),
      onDetail: (on) => {
        s.hiDetail = on;
        this._saveSettings();
        this._resetSharpness();
        this._applyDetail();
      },
    });
    $('settingsBtn').addEventListener('click', (e) => {
      this.audio.init();
      this.audio.click();
      this.settingsUI.open(e.currentTarget);
    });
    $('pauseSettingsBtn').addEventListener('click', (e) => this.settingsUI.open(e.currentTarget));
    // the side menu (the home's tab bar on an upright phone)
    $('navRace').addEventListener('click', () => this.audio.click());
    $('navGarage').addEventListener('click', () => this.openGarage());
    this.ranks = new Ranks({ store, who: () => ({ nick: this._nick(), device: deviceId(), token: this.accounts?.signedIn ? this.accounts.session.token : null }) });
    this.ranksUI = new RanksUI({
      ranks: this.ranks,
      store,
      audio: this.audio,
      nick: () => this._nick(),
      tracks: () => TRACKS.filter((t) => this.profile.ownsTrack(t.id)).map((t) => t.id),
      pick: () => this.settings.track,
      onRace: (id) => this._raceTrack(id),
    });
    $('navRanks').addEventListener('click', () => this.ranksUI.open());
    // (an upright phone: the menu stays along the bottom in every section, ui/tabBar.js)
    this.tabBar = new TabBar({ onLeave: () => this._tabLeave() });
    $('prevAuto').addEventListener('click', () => this.cycleLivery(-1));
    $('nextAuto').addEventListener('click', () => this.cycleLivery(1));
    $('startBtn').addEventListener('click', () => this.startRace());
    $('pauseBtn').addEventListener('click', () => this.togglePause());
    // ♪: the next song (on the finger's lift, so it works while another finger holds GAS)
    // (it never keeps the focus: a focused button would take Space, the nitro;
    // a tap's late mousedown would focus it after the blur)
    $('hudMusic').addEventListener('mousedown', (e) => e.preventDefault());
    onTap($('hudMusic'), null, (b) => {
      b.blur();
      this.nextSong();
    });
    $('resumeBtn').addEventListener('click', () => this.togglePause(false));
    $('restartBtn').addEventListener('click', () => {
      this._raceLeft('restart');
      this.startRace();
    });
    $('quitBtn').addEventListener('click', () => {
      this._raceLeft('quit');
      this.enterMenu();
    });
    // (the tab closed, or the page left, in the middle of a race: where newcomers give up)
    window.addEventListener('pagehide', () => this._raceLeft('closed'));
    $('againBtn').addEventListener('click', () => (this.boss ? this.startDoomsday() : this.startRace()));
    // the Doomsday event: its card on the home, its sheet, the fight's HUD (ui/doomsday.js)
    this.doomUI = new DoomsdayUI(this);
    // the Christmas event, Jingle Rush: its card and sheet, Park Street's race (ui/christmas.js)
    this.xmasUI = new ChristmasUI(this);
    $('rrBuy').addEventListener('click', () => this._routeBuy());
    $('menuBtn').addEventListener('click', () => this.enterMenu());
    // garage, unlocks and rewards
    $('upgradeBtn').addEventListener('click', () => this.openGarage());
    $('unlockBtn').addEventListener('click', () => this.unlockSelected());
    $('garageBtn').addEventListener('click', () => this.openGarage());
    $('garBack').addEventListener('click', () => (this.mp?.inRoom ? this.enterLobby() : this.enterMenu()));
    $('garRace').addEventListener('click', () => this.startRace());
    $('upPopLater').addEventListener('click', () => {
      this.audio.click();
      $('upPop').classList.add('hidden');
    });
    $('upPopGo').addEventListener('click', async () => {
      const { unlock, track, tab } = $('upPopGo').dataset;
      if (track) {
        // the home screen, with the track's unlock box open over it
        await this.enterMenu();
        this.cityUnlockUI.openTrack(track, this.trackRow.buttons.get(track));
      } else if (unlock) {
        this.settings.livery = LIVERIES.findIndex((lv) => lv.id === unlock);
        this.enterMenu();
      } else this.openGarage(tab);
    });
    $('dailyClaim').addEventListener('click', () => this._claimDaily());
    $('walletBox').addEventListener('click', () => this._openBox());
    this.book = new BookUI({
      profile: this.profile,
      audio: this.audio,
      onClaim: (step, from) => {
        track('book_claim', { autos: step.autos, points: step.coins });
        this.audio.coins(9);
        this._flyCoins(from, $('walletPts').parentElement, () => this._refreshWallet(true));
      },
      onPick: (i) => this.pickLivery(i), // (the auto picked in the book, out on the home)
    });
    setInterval(() => { if (this.state === 'menu') this._boxTick(); }, 1000);
    // daily challenges and the next goal (menu card, phone pop-up, results)
    this.goals = { menu: new GoalBar($('menuGoal'), { onGo: (g) => this._goalGo(g) }), pop: new GoalBar($('popGoal')), results: new GoalBar($('rwGoal'), { eta: true }) };
    $('chalChip').addEventListener('click', () => this._openChallenges());
    $('chalPopClose').addEventListener('click', () => this._closeChallenges());
    // a mission's GO: straight into a race on the home screen's track
    $('chalPopList').addEventListener('click', (e) => {
      if (!e.target.closest('.chal-go[data-go]')) return;
      $('chalPop').classList.add('hidden');
      if (this.state === 'menu') this.startRace();
    });
    $('rwDouble').addEventListener('click', () => this._doubleRewards());
    setInterval(() => this.state === 'menu' && this._renderChallenges(), 30000); // the countdown, and midnight
    // online
    $('mpBtn').addEventListener('click', () => this.openLobby());
    $('mpRoomBtn').addEventListener('click', () => this._toNextRace());
    $('mpQuitBtn').addEventListener('click', () => (this.mp?.isPublic ? this._quitPlayOnline() : this.enterMenu()));
    $('mpRetireBtn').addEventListener('click', () => {
      if (this.mp?.isPublic) return this._quitPlayOnline();
      this.mp?.retire();
      this.enterLobby();
    });
    // after the finish line (or the arrest) a tap (or Enter) jumps straight to the leaderboard
    window.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      if (this.state === 'finished') this._showResults();
      else if (this.state === 'busted' && this.bustT > 1 && !this.net) this._showResults(); // (online the arrest always plays out: see _backToStart)
      else if (this.state === 'wrecked' && this.wreckT > 1.2 && !this.net) this._showResults();
    });
  }

  /** A camera view picked (Settings, or C / Y in a race): kept for next time. */
  _setCamera(mode) {
    this.chase.setMode(mode);
    this.settings.camera = this.chase.mode;
    this._saveSettings();
    this.settingsUI?.refresh();
  }

  /**
   * Sky reflections: the player's choice, else this device's default: on a computer known to be
   * fast; on a phone or a tablet off whatever its chip (the user, 2026-12-05: nothing extra loads
   * or is drawn there unless the player turns it on).
   */
  get skyOn() {
    return this.settings?.sky ?? (!this.lite && this.deviceTier?.tier === 'high');
  }

  /** Switch the sky lighting for the city raced in (world/envLight.js: every city), and its panorama (a phone fetches it only now). */
  _applyEnv() {
    const on = !!(this.skyOn && envCity(this.track?.layout.city));
    setEnvLight(on);
    this.world?.setEnvOn(on);
  }

  /** A phone's High detail as the world and the paint have it (no rebuild): before the first city, and on a change. */
  _detailFlags(on) {
    const want = this.lite && on === true;
    this.world.hiDetail = want;
    return setPaintDetail(want);
  }

  /**
   * Settings → High detail on a phone or a tablet: the computer's city (its real
   * surfaces, models and trees: world/hqAssets.js), fetched and built at once on
   * the home screen; from the pause menu or the garage, with the next race (loadTrack
   * sees the city was built the other way).
   */
  async _applyDetail() {
    if (!this._detailFlags(this.settings.hiDetail)) return;
    if (this.state !== 'menu' || this.detailBusy) return;
    this.detailBusy = true;
    try {
      this.settingsUI?.close();
      await this.loadTrack(this.trackIdx);
      await this.enterMenu();
    } finally {
      this.detailBusy = false;
    }
  }

  _saveSettings() {
    // weather is not remembered: it is rolled fresh on every visit (the track
    // kept is the one picked for the next race, not wherever an online race was)
    const { weather, ...keep } = this.settings;
    store('settings', { ...keep, sv: SETTINGS_VERSION });
  }

  /**
   * The hour a track is raced at (the one picked for the next race, unless another's named): the
   * player's pick; on a track with an hour of its own to start with (its layout's env.firstTime:
   * Yaowarat is a night street), that until they pick another there, which is that track's alone.
   */
  _hour(id = this._selectedTrack()) {
    const first = TRACKS[trackIndex(id)]?.env?.firstTime;
    if (!first || this.params.get('time')) return this.settings.time;
    return this.settings.hours?.[id] || first;
  }

  /** The race setup's morning, sunset or night (_hour), and the city on the screen lit for it. */
  _setHour(time) {
    const id = this._selectedTrack();
    if (TRACKS[trackIndex(id)]?.env?.firstTime) this.settings.hours = { ...this.settings.hours, [id]: time };
    else this.settings.time = time;
    this._applyLook(time, this.world.raining);
  }

  // --------------------------------------------------------- starter races
  /**
   * A new player's first races (progress/starter.js): the laps and the rivals
   * the next single-player race uses, unless the player chose them in the race
   * setup. At boot, after every race, and when an account's progress loads.
   */
  _starterSetup() {
    if (!this.settings || !this.profile || this.params.get('starter') === 'off') return;
    const s = this.settings;
    const next = starterSetup(s, this.profile.races, { track: this._homeTrack(), ownsGoal: this.profile.ownsTrack(ROUTE_GOAL) });
    if (next.laps === s.laps && next.difficulty === s.difficulty) return;
    Object.assign(s, next);
    if (this.raceSetupUI) {
      this._refreshSeg?.();
      this._raceLine();
    }
    this._saveSettings();
  }

  /** Whether the race about to start is a starter race: rivals that hold their fire, no fine, full points. */
  _starterRace() {
    return !this.net && this.params.get('starter') !== 'off' && isStarterRace(this.settings, this.profile.races, this.profile.ownsTrack(ROUTE_GOAL));
  }

  /**
   * Analytics (core/gtag.js): a single-player race left before its finish,
   * once a race. reason: busted, wrecked, quit (to the menu), restart, closed
   * (the tab or the page). With how far it got, and whether it was the
   * player's first race / a starter race: where newcomers give up.
   */
  _raceLeft(reason) {
    const race = this.race;
    const p = this.player;
    if (!race || this.net || race.left || !p || p.finished || !['countdown', 'race'].includes(this.state)) return;
    race.left = reason;
    const pos = race.standings.indexOf(p) + 1;
    track('race_left', { reason, secs: Math.round(race.time), lap: Math.min(this.laps, (p.lapsDone ?? 0) + 1), first_race: race.first ? 1 : 0, starter: race.starter ? 1 : 0, difficulty: this.settings.difficulty, ease: race.ease || 0, position: pos });
    this._easeRace(reason, pos);
  }

  /** The help the next single-player race gets (progress/ease.js): this player's level, on Easy and Normal. */
  _easeLevel() {
    return easeFor(this.settings.ease, this.settings.difficulty, { off: this.params.get('ease') === 'off' });
  }

  /**
   * After a single-player race on Easy or Normal, the help the next one gets
   * (progress/ease.js): outcome as easeAfter's, pos the player's place then.
   */
  _easeRace(outcome, pos) {
    const race = this.race;
    const s = this.settings;
    if (this.net || !race || race.boss || this.track?.layout?.event === 'doomsday' || s.difficulty === 'hard' || this.params.get('ease') === 'off') return;
    const next = easeAfter(s.ease, { outcome, pos, field: race.standings.length, secs: race.time });
    if (next === s.ease) return;
    s.ease = next;
    this._saveSettings();
  }

  /** What the player drives with, for the controls card: a controller that has spoken up, a touch screen, or keys. */
  _inputKind() {
    if (this.input?.pads?.count) return 'pad';
    return document.body.classList.contains('touch') ? 'touch' : 'keys';
  }

  /** The controls card's set: a touch screen's by the way it drives (Settings → Touch). */
  _coachKind() {
    const k = this._inputKind();
    return k === 'touch' && this.input.drive !== 'arrows' ? this.input.drive : k;
  }

  /** The first race asks arrows or tilt: a phone (no controller), a tilt sensor, never asked. */
  _askDrive() {
    const s = this.settings;
    return this._inputKind() === 'touch' && !s.drivePicked && this.input.tilt.possible && this.params.get('drive') == null;
  }

  /** The answer (a tap: an iPhone asks for the sensor now); the countdown goes on, with the card for it. */
  _pickDrive(v) {
    const s = this.settings;
    s.drive = v;
    s.drivePicked = true;
    this._saveSettings();
    this._applyTouch();
    const go = () => {
      if (!this.race?.hold) return;
      this.race.hold = false;
      if (this.state === 'countdown') this.coach.show(this._coachKind());
    };
    if (v === 'tilt') this._askTilt().then(go);
    else go();
    track('drive_pick', { drive: v });
  }

  // --------------------------------------------------------------- tracks
  /**
   * Which track the next race uses: the one picked on the home screen's
   * track row (after each race the row moves on to the track the cup
   * suggests next). ?track=<id> pins one (testing) until the player picks or buys one.
   */
  pickTrack() {
    const forced = this.params.get('track');
    const idx = trackIndex(forced);
    const t = TRACKS[idx];
    if (forced && t.city === this.settings.city && this.profile.ownsCity(t.city) && (DEBUG || this.profile.ownsTrack(t.id))) return idx;
    return trackIndex(this._selectedTrack());
  }

  /** The track picked for the next single-player race: the player's pick if it is theirs and in this city, else the suggestion. */
  _selectedTrack() {
    const id = this.settings.track;
    const t = TRACKS.find((t) => t.id === id);
    if (t && t.city === this.settings.city && this.profile.ownsTrack(id)) return id;
    return this._suggestTrack();
  }

  /**
   * The track to offer next: one of the player's tracks in this city that
   * the cup going on hasn't raced yet, after the one raced last (Cup.js).
   * No side effects: a cup that has just ended stays on the results screen.
   */
  _suggestTrack() {
    const city = this.settings.city;
    const owned = this.profile.ownedTracks(city);
    const cup = this.cup && !this.cup.over && this.cup.city === city ? this.cup : null;
    const lastRace = TRACKS[this.lastRaceTrack];
    const after = cup?.raced.at(-1) ?? (lastRace?.city === city ? lastRace.id : null);
    return suggestTrack(owned, cup ? cup.raced : [], after) || cityLadder(city)[0];
  }

  /** Home screen: an owned track tapped on the track row is the next race's. */
  selectTrack(id) {
    if (this.state !== 'menu' || !this.profile.ownsTrack(id) || TRACKS[trackIndex(id)].city !== this.settings.city) return;
    this.audio.init();
    this.audio.click();
    if (this.buyPick) {
      this.buyDeclined = this.buyPick; // (not offered again by itself: the player chose to race what they have)
      this.buyPick = null;
      this._showCity();
    }
    this.params.delete('track'); // (the player's own pick ends a ?track= pin)
    this._suggestAuto(this.settings.city, { tapped: true });
    if (this.settings.track === id) return;
    this.settings.track = id;
    this._saveSettings();
    this._starterSetup(); // (on the starter route Cyber City is one lap, NH-48 three)
    this.trackRow.render(this.settings.city, id);
    this._refreshSeg?.(); // (its own hour, maybe)
    this._raceLine();
  }

  /**
   * The cup the next single-player race belongs to (a new one once the last
   * is over, or when the player picks another city): a race for each track
   * the player owns in the city, at least three.
   */
  _cup() {
    const city = cityOf(this.settings.city);
    if (!this.cup || this.cup.over || this.cup.city !== city.id) {
      const names = [...(COUNTRY_NAMES[countryOf(city.id)] || CPU_NAMES)];
      for (let i = names.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [names[i], names[j]] = [names[j], names[i]];
      }
      this.cup = new Cup(cupLength(this.profile.ownedTracks(city.id).length), names.slice(0, LIVERIES.length - 1), city.id);
    }
    return this.cup;
  }

  /** Rebuild the city around another track (no-op if it is already built). */
  async loadTrack(idx, { quiet = false, hour = null } = {}) {
    // (the same city, built as it should be: a phone's High detail unchanged since)
    if (idx === this.trackIdx && this.track && this.world.builtDetail === this.world.hiDetail) return;
    const layout = TRACKS[idx];
    const el = $('loading');
    const loadFill = $('loadFill');
    const loadText = $('loadText');
    // (quiet: built behind something else on the screen, the Doomsday portal's held frame: Game._riftTo)
    if (!quiet) el.classList.remove('hidden');
    this.state = 'loading'; // nothing simulates while the city is rebuilt
    loadFill.style.width = '0%';
    loadText.textContent = `Heading to ${layout.short}…`;
    el.querySelector('.logo-sub').textContent = layout.event === 'christmas' ? CHRISTMAS.name : layout.event ? DOOMSDAY.name : cityOf(layout.city).grandPrix;
    await new Promise((r) => requestAnimationFrame(() => r()));
    this.trackIdx = idx;
    // (the Doomsday event's next worlds, built first and put by: a portal swaps one in within a
    // frame, _riftSwap; the user, 11 Dec: "there is some pause or few seconds of stop from one
    // city to another. make this smooth". Out of the event, let go)
    const ahead = layout.id === 'doom' ? Object.values(PORTALS).map((pt) => pt.to).filter((id) => !this.world.parkedFor(id)) : [];
    if (layout.event !== 'doomsday') this.world.disposeParked();
    const parts = ahead.length + 1;
    const bar = (k) => (p) => (loadFill.style.width = `${Math.round(((k + p) / parts) * 100)}%`);
    for (let k = 0; k < ahead.length; k++) await this.world.buildParked(new Track(TRACKS[trackIndex(ahead[k])]), bar(k), () => {
        // (as _riftSwap will light it: dry, the player's time of day, its preset on its own road (World.unpark))
        this._applyLook(this.settings.time, false);
        this.world.applyPreset(this.settings.time);
      });
    this.track = new Track(layout);
    // (hour: the time of day it's raced at, set first: it's built and its shaders warmed for that)
    if (hour) this._applyLook(hour, this.settings.weather === 'rain');
    await this.world.buildTrack(this.track, bar(ahead.length));
    this._trackReady(layout);
    this._saveSettings();
    loadText.textContent = 'Warming up the engine…';
    await this._withAll(() => this.post.compileAsync(this.scene, this.camera));
    // (and the worlds put by: their shaders, their buffers up to the GPU; and drawn once as a
    // portal's window will show them, race/PortalView.js)
    this.world.warmParked(this.renderer, this.camera);
    if (this.world.parked?.size) (this.portalView ||= new PortalView(this)).warm();
    // (a new city's crowds: their buffers up to the GPU before anyone is seen)
    for (const c of this.world.crowds) c.warm();
    this._withAll(() => this.post.render(this.scene, this.camera, 1 / 60));
    el.classList.add('hidden');
  }

  /** A city just up (loadTrack; or a Doomsday world swapped in, _riftSwap): the race's data and everything on its road. */
  _trackReady(layout) {
    this._sayGo();
    // (a race set to rain is snow on a snowy track: its sound goes with it)
    this._weatherAudio();
    this.racing = new RacingData(this.track);
    // (every auto, not just this race's: one sitting it out kept the old city's track, and the
    // showroom then placed it by that one, off this city's roads: the user, 12 Dec, a sandy lot
    // on the home after picking another auto)
    for (const v of new Set([...this.vehicles, ...this._allAutos()])) {
      v.track = this.track;
      // a sample index on the old track can be past the end of this one
      v.proj.index = Math.min(v.proj.index, this.track.N - 1);
    }
    this.pickups.setTrack(this.track);
    this.weaponPickups.setTrack(this.track);
    this.weaponPickups.setOnline(!!this.net); // (online, no mines: what isn't sent round the room)
    pairStations(this.pickups.items, this.weaponPickups.items);
    this.repairs.setTrack(this.track);
    this.repairs.setOnline(false); // (online too since 10 Dec: each browser mends its own auto and its bots, and tells the room their health)
    // (gifts where the layout has them, the Christmas event's: else the paper comes off)
    this.gifts.setTrack(this.track);
    this.gifts.dress(this.pickups, this.weaponPickups, this.repairs);
    // (a mine laid before, pooled, is a fake gift on one track and a mine on the next: none kept across)
    for (const m of this.combat.pool?.mine || []) m.parent?.remove(m);
    if (this.combat.pool?.mine) this.combat.pool.mine.length = 0;
    this.hud.setTrack(this.track);
    setPolicePlates(layout.city); // (the police's number plates: HR in Gurugram, DL in Delhi)
    // (and their cars, bikes and uniforms: India's, Indonesia's or Thailand's)
    this.police?.restyle(countryOf(layout.city));
    this._applyEnv();
  }

  /**
   * Menu: race in another city. Only the route panel changes (the user, 9 Dec 2026: "why
   * whole page reloads when i choose other city"): the city itself is built when START
   * is pressed (startRace: loadTrack), behind its loading screen.
   */
  async setCity(id) {
    const city = CITIES.find((city) => city.id === id);
    if (!city || this.state !== 'menu') return;
    if (!this.profile.ownsCity(id)) return this.cityUnlockUI.open(id);
    if (city.id === this.settings.city) return;
    this.audio.click();
    (this.lastCity ||= {})[countryOf(this.settings.city)] = this.settings.city;
    this.buyPick = null;
    this.settings.city = city.id;
    this.settings.track = this._selectedTrack(); // (that city's: its first, or the one after the last raced there)
    this._saveSettings();
    this._starterSetup();
    this._showCity();
    this.clearNotes();
    this.notify({ icon: 'road', title: city.grandPrix, text: city.intro, duration: 3.6 });
    this._suggestAuto(city.id);
  }

  /**
   * Into a country with an auto of its own (Indonesia's, Thailand's tuk-tuk): the home
   * turns to it if it's the player's, or if they have the coins for it, UNLOCK and its
   * price under it (the user, 27 Dec 2026); any other is a tap on the arrows away. Short
   * of the coins, their own auto stays, ready to START, and a line says how far off it
   * is. Back out of the country, the auto they had before, if they haven't picked another.
   * tapped: a tap on the country's track, not on the way in: offered once a visit.
   */
  _suggestAuto(cityId, { tapped = false } = {}) {
    const country = countryOf(cityId);
    const kitIdx = LIVERIES.findIndex((lv) => autoCountry(lv) === country);
    const cur = this.settings.livery;
    // (the auto now is a country's own; Dr. D's has a kit too, and nobody's asked to leave it)
    const from = autoCountry(LIVERIES[cur]);
    if (kitIdx >= 0) {
      this.autoOffered ||= new Set();
      if (tapped && this.autoOffered.has(country)) return;
      this.autoOffered.add(country);
      if (cur === kitIdx || (LIVERIES[cur].kit && !from)) return;
      const lv = LIVERIES[kitIdx];
      const whose = `${COUNTRIES.find((k) => k.id === country)?.name || 'This country'}'s own auto`;
      const mine = this.profile.owns(lv.id);
      const short = lv.price - this.profile.points;
      if (!mine && short > 0) return void this.notify({ icon: 'auto', title: lv.name.toUpperCase(), text: `${whose}: ${fmtPts(lv.price)} coins, ${fmtPts(short)} more to go`, duration: 4.2 });
      if (!from || this.liveryBefore === undefined) this.liveryBefore = cur;
      this.settings.livery = kitIdx;
      if (mine) this._saveSettings();
      else this.notify({ icon: 'auto', title: `${lv.name.toUpperCase()}?`, text: `${whose}, and you have the coins. Unlock it, or keep yours with the arrows`, duration: 4.2 });
    } else if (from && this.liveryBefore !== undefined) {
      this.settings.livery = this.liveryBefore;
      this._saveSettings();
    } else return;
    this._showLivery();
    this._bestText();
    this._arrangeShowroom();
  }

  _cityUnlocked(id) {
    this._refreshWallet(true);
    this.cityUnlockUI.refresh(this.settings.city);
    this.mp?.setTracks(); // (its first track comes with it: one more to host)
    if (this.state === 'lobby' && this.mp?.isHost && this.mp.room?.phase === 'lobby') {
      this.mp.room.settings.city = id;
      this.mp.room.settings.track = 'random';
      this.mp.setSettings({ city: id, track: 'random' });
      this.lobby.render();
    } else if (this.state === 'menu') this.setCity(id);
  }

  /**
   * A track bought (home screen, lobby, or the pop-up after a race): it is
   * picked for the next race, and in the lobby the host's room races it.
   */
  _trackUnlocked(id, { racing = false } = {}) {
    const t = TRACKS[trackIndex(id)];
    this._refreshWallet(true);
    // (on the home; bought with BUY & RACE, the race starts at once and would cut Ustaad off
    // (the user saw it, 10 Dec): he says it on the grid instead, by the star goals card)
    if (racing) this.trackTalk = true;
    else if (this.state === 'menu') this.guide.say('track');
    this.mp?.setTracks();
    if (this.state === 'lobby' && this.mp?.isHost && this.mp.room?.phase === 'lobby' && this.mp.room.settings.city === t.city) {
      this.mp.room.settings.track = id;
      this.mp.setSettings({ track: id });
      this.lobby.render();
    } else if (t.city === this.settings.city) {
      this.settings.track = id;
      this._saveSettings();
      this._showCity();
    }
    this.clearNotes(); // the player's own news goes first
    this.notify({ icon: 'unlock', title: 'TRACK UNLOCKED!', text: `${t.short} is yours — race it, or host it for friends`, duration: 3.2 });
  }

  /** The city switch, its track row, the logo's grand prix name. */
  _showCity() {
    const city = cityOf(this.settings.city);
    this._refreshSeg?.();
    this._autoBuyPick();
    this.cityUnlockUI?.renderCountries(countryOf(city.id), { home: (this.homeCountryId ||= homeCountry()), onCountry: (k) => this._pickCountry(k) });
    this.cityUnlockUI?.refresh(city.id);
    this.trackRow?.render(city.id, this._homeTrack(), { chip: (id) => this._cardChip(id), week: () => this._weekTrack() });
    this._weekStops();
    this.trackRow?.reveal(this._homeTrack());
    const sub = document.querySelector('#menu .logo-sub');
    if (sub) sub.textContent = city.grandPrix;
    this._raceLine();
  }

  _closeSetup() {
    this.raceSetupUI.close();
  }

  /** A country tab: its first city the player owns (a country's first city is free). */
  _pickCountry(country) {
    if (this.state !== 'menu' || countryOf(this.settings.city) === country) return;
    this.audio.init();
    const cities = countryCities(country);
    const city = cities.find((c) => c.id === this.lastCity?.[country] && this.profile.ownsCity(c.id)) || cities.find((c) => this.profile.ownsCity(c.id)) || cities[0];
    if (city) this.setCity(city.id);
  }

  /** The track the home has picked: the next one to buy (START is BUY & RACE), else the next race's. */
  _homeTrack() {
    const id = this.buyPick;
    if (id && !this.profile.ownsTrack(id) && this.profile.nextTrack(this.settings.city) === id) return id;
    this.buyPick = null;
    return this._selectedTrack();
  }

  /** The home's goal bar's button, once the goal is in reach: to the upgrade, the auto, the city or the track. */
  async _goalGo(goal) {
    if (this.state !== 'menu') return;
    this.audio.init();
    if (goal.kind === 'upgrade') return this.openGarage(goal.key === 'gun' || goal.key === 'armour' ? 'guns' : null);
    if (goal.kind === 'city') return this.cityUnlockUI.open(goal.id);
    if (goal.kind === 'auto') {
      const i = LIVERIES.findIndex((lv) => lv.id === goal.id);
      if (i < 0) return;
      this.audio.click();
      this.settings.livery = i; // (on show, its UNLOCK under START)
      this._showLivery();
      this._arrangeShowroom();
      return;
    }
    if (goal.kind === 'track') {
      const t = TRACKS[trackIndex(goal.id)];
      if (t.city !== this.settings.city) await this.setCity(t.city);
      this._pickBuy(goal.id);
    }
  }

  /** The next track to buy tapped on the home: picked, and START turns into BUY & RACE. */
  _pickBuy(id) {
    if (this.state !== 'menu' || this.profile.nextTrack(this.settings.city) !== id) return;
    this.audio.init();
    this.audio.click();
    this.buyPick = id;
    this._showCity();
    this._starterSetup();
  }

  /**
   * After a race: the next track of the city picked by itself once the player
   * can buy it (START says BUY & RACE), unless they turned that one down.
   */
  _autoBuyPick() {
    if (this.buyPick || !this.profile || this.state !== 'menu') return;
    const next = this.profile.affordableTrack(this.settings.city);
    if (next && next.id !== this.buyDeclined) this.buyPick = next.id;
  }

  /** Buy the picked track (BUY & RACE). True: bought, race on. */
  _buyPicked() {
    const id = this.buyPick;
    if (!id) return true;
    this.audio.init();
    if (!this.profile.unlockTrack(id)) {
      this.audio.denied();
      const b = $('startBtn');
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake');
      return false;
    }
    this.buyPick = null;
    this.params.delete('track'); // (what they bought is raced, not a ?track= pin)
    this.audio.unlockFanfare();
    this._trackUnlocked(id, { racing: true });
    this._starterSetup();
    return true;
  }

  /**
   * The words on a track card's corner: its laps and rivals while on the
   * starter route (progress/starter.js), nothing after it.
   */
  _cardChip(id) {
    const setup = this._routeSetup(id);
    return setup && `${setup.laps} LAP${setup.laps === 1 ? '' : 'S'} · ${setup.difficulty.toUpperCase()}`;
  }

  /** A route track's laps and rivals while the player is on the starter route (null: off it, or not a route track). */
  _routeSetup(id) {
    const pr = this.profile;
    if (!pr || this.params.get('starter') === 'off' || this.settings.diffPicked || !ROUTE.includes(id)) return null;
    if (!onRoute(pr.races, pr.ownsTrack(ROUTE_GOAL))) return null;
    if (id === ROUTE_GOAL) return { laps: this.settings.lapsPicked ? this.settings.laps : 3, difficulty: 'normal' };
    return starterSetup(this.settings, Math.max(1, pr.races), { track: id });
  }

  /** The made-up name this player races under on the leaderboards (progress/nick.js): made once, kept in the save. */
  _nick() {
    if (!this.profile.nick) this.profile.setNick(makeNick(deviceId()));
    return this.profile.nick;
  }

  /** RACE IT from the Ranks: that track, in its city. */
  async _raceTrack(id) {
    const t = TRACKS[trackIndex(id)];
    if (!t || !this.profile.ownsTrack(id) || this.state !== 'menu') return;
    if (t.city !== this.settings.city) await this.setCity(t.city);
    if (this.state !== 'menu' || this.settings.city !== t.city) return;
    this.selectTrack(id);
    this.startRace();
  }

  /** A single-player race's best lap: up to this week's leaderboard; the rank in a banner if it moved. */
  _postLap() {
    const p = this.player;
    const id = this.track?.layout?.id;
    if (this.net || !p || !id || this.track.layout.event || !Number.isFinite(p.bestLap) || p.bestLap <= 0) return;
    const lv = LIVERIES[this.settings.livery];
    this.ranks.post(id, p.bestLap, lv?.id || 'classic').then((r) => {
      if (!r?.kept || !r.rank) return;
      track('rank_lap', { track: id, rank: r.rank, total: r.total });
      this.notify({ icon: 'flag', title: `#${r.rank} THIS WEEK`, text: `${TRACKS[trackIndex(id)]?.short || ''} best lap ${fmtTime(p.bestLap)} · ${fmtPts(r.total)} on the board`, duration: 3.2 });
    });
  }

  /** Track of the week (×2 race coins): one of the player's own tracks, a new one every Monday (progress/comeback.js). */
  _weekTrack() {
    const pr = this.profile;
    if (!pr) return null;
    const forced = this.params.get('week'); // (?week=<track>: tests)
    if (forced && pr.ownsTrack(forced)) return forced;
    return weekTrack(TRACKS.filter((t) => pr.ownsTrack(t.id)).map((t) => t.id));
  }

  /** The city with the track of the week marked ×2 on its stop. */
  _weekStops() {
    const id = this._weekTrack();
    const city = id ? TRACKS[trackIndex(id)]?.city : null;
    // (only where it isn't showing already: the card says so there)
    const here = this.settings.city;
    for (const b of document.querySelectorAll('#menu .city-stops .stop')) b.classList.toggle('week', b.dataset.v === city && city !== here);
    const country = city ? countryOf(city) : null;
    for (const b of document.querySelectorAll('#countryTabs .ctab')) b.classList.toggle('week', !!country && b.dataset.v === country && country !== countryOf(here));
  }

  /** START: what it does and races, in two lines (BUY & RACE when the next track is picked). */
  _startBar(track, summary) {
    const b = $('startBtn');
    const pr = this.profile;
    const buy = this.buyPick && !pr.ownsTrack(this.buyPick) ? TRACKS[trackIndex(this.buyPick)] : null;
    const cup = this.cup && !this.cup.over && this.cup.city === this.settings.city && this.cup.race > 0 ? this.cup : null;
    b.classList.toggle('buy', !!buy);
    if (buy) {
      const cost = pr.trackCost(buy.id);
      const short = Math.max(0, cost - pr.points);
      b.classList.toggle('cant', short > 0);
      b.classList.toggle('ring', !short);
      $('startLabel').textContent = 'BUY & RACE';
      $('startSub').textContent = short ? `${buy.short} · ${fmtPts(short)} more coins` : `${buy.short} · ${summary} · −${fmtPts(cost)}`;
    } else {
      b.classList.remove('cant', 'ring');
      $('startLabel').textContent = cup ? `RACE ${cup.race + 1}/${cup.length}` : 'START RACE';
      const week = track && track.id === this._weekTrack() && !this._starterRace();
      $('startSub').textContent = `${track?.short || ''} · ${summary}${week ? ' · ×2 coins' : ''}`;
    }
  }

  /**
   * The line over START (which race of the cup, on which track, in which
   * city) and the setup button's summary of the race settings.
   */
  _raceLine() {
    const s = this.settings;
    const city = cityOf(s.city);
    const cup = this.cup && !this.cup.over && this.cup.city === city.id ? this.cup : null;
    const track = TRACKS[trackIndex(this._selectedTrack())];
    const n = cup ? cup.race + 1 : 1;
    const len = cup ? cup.length : cupLength(this.profile.ownedTracks(city.id).length);
    if (!$('raceLineText')) return;
    $('raceLineText').textContent = `RACE ${n}/${len} · ${(track?.short || '').toUpperCase()}`;
    $('raceCity').textContent = `${city.name} ▾`;
    const diff = { easy: 'Easy', normal: 'Normal', hard: 'Hard' }[s.difficulty] || 'Normal';
    // (a sprint is one run, start to finish, whatever the laps are set to: the laps set aside for it)
    const sprint = !!track?.sprint;
    const summary = sprint ? `Sprint · ${diff}` : `${s.laps} lap${s.laps === 1 ? '' : 's'} · ${diff}`;
    const hour = this._hour(track?.id);
    $('setupSummary').textContent = `${summary} · ${hour[0].toUpperCase()}${hour.slice(1)}`;
    this._startBar(track, summary);
    const lapsSeg = document.querySelector('.seg[data-opt="laps"]');
    if (lapsSeg) {
      lapsSeg.classList.toggle('sprint', sprint);
      lapsSeg.toggleAttribute('aria-disabled', sprint);
      lapsSeg.title = sprint ? `${track.short}: a sprint, one run from start to finish` : '';
    }
    // (on a snowy track the same setting is a snowfall: the button says so)
    const snowy = !!track?.env?.snow;
    const rainBtn = document.querySelector('.seg[data-opt="weather"] button[data-v="rain"]');
    if (rainBtn && rainBtn.dataset.snowy !== String(snowy)) {
      rainBtn.dataset.snowy = String(snowy);
      rainBtn.innerHTML = (snowy ? SNOW_SVG.replace('<svg ', '<svg aria-hidden="true" ') : RAIN_SVG) + (snowy ? 'Snow' : 'Rain');
      rainBtn.setAttribute('aria-label', snowy ? 'Snow' : 'Rain');
    }
    $('setupBtn').setAttribute('aria-label', `Race setup: ${summary}, ${hour}, ${s.weather === 'rain' ? (snowy ? 'snow' : 'rain') : 'clear weather'}`);
  }

  _bestKey(kind) {
    const id = recordId(TRACKS[this.trackIdx]);
    // (a sprint's race is the same whatever the laps are set to)
    return kind === 'lap' ? `bestLap.${id}` : `bestRace.${id}.${TRACKS[this.trackIdx].sprint ? 1 : this.settings.laps}`;
  }

  /** Best lap on the current track. */
  _bestLap() {
    return store(this._bestKey('lap')) ?? null;
  }

  setWeather(rain) {
    this.settings.weather = rain ? 'rain' : 'clear';
    this._applyLook(this.world.presetName, rain);
    if (rain && !this.world.raining) return; // (a city with weather of its own: Doom City's storm)
    if (rain && this.world.snowing) this._rainNote('SNOWFALL ON', 'Snow on the road — slippery, brake early');
    else if (rain) this._rainNote('MONSOON MODE', 'Rain on — wet roads, brake early');
  }

  /** Time of day and rain (rain also takes grip off the road). */
  _applyLook(time, rain) {
    if (this.track?.layout?.env?.dry) rain = false; // (its own weather: Doom City's green storm, never the rain look)
    if (this.track?.layout?.env?.time) time = this.track.layout.env.time; // (its own hour: Park Street's Christmas night)
    if (this.world.raining !== rain) {
      this.world.setRain(rain);
      PHYS.surfaceGrip = rain ? PHYS.wetGrip : 1;
      this._weatherAudio();
    }
    if (this.world.presetName !== time) this.world.applyPreset(time);
  }

  _rainNote(title, text) {
    this.notify({ icon: this.world.snowing ? 'snow' : 'rain', cls: 'rain', title, text });
  }

  /** Queue a small game notification banner (weather, now playing…). */
  notify(note) {
    this.notes.push({ duration: 3.2, ...note });
    if (!this.noteTimer && !this.noteHeld && !this.coachHold && !this._newsUp()) this._nextNote();
  }

  /**
   * The controls card over a new player's first race has gone: the race's
   * banners, held back meanwhile (coachHold: a phone has no room for both),
   * come now.
   */
  _coachGone() {
    if (!this.coachHold) return;
    this.coachHold = false;
    if (this.notes.length && !this.noteTimer && !this.noteHeld) this._nextNote();
  }

  /** Drop queued banners (stale menu notices must not delay race news). A held one stays up. */
  clearNotes() {
    this.notes.length = 0;
    if (this.noteHeld) return;
    clearTimeout(this.noteTimer);
    this.noteTimer = 0;
    this.noteNow = null;
    $('notify').classList.remove('show');
    this.hud?.restack();
  }

  /**
   * A banner that stays up until released (an update's countdown in a race,
   * ui/update.js): whatever comes meanwhile waits behind it.
   */
  holdNote(note) {
    this.clearNotes();
    this.noteHeld = true;
    this._showNote({ ...note, cls: `${note.cls || ''} held` }); // (hud.js: no call-out hides it)
  }

  holdNoteText(text) {
    if (this.noteHeld) $('notifyText').textContent = text;
  }

  releaseNote() {
    if (!this.noteHeld) return;
    this.noteHeld = false;
    this.noteNow = null;
    $('notify').classList.remove('show');
    this.hud?.restack();
    if (this.notes.length) this.noteTimer = setTimeout(() => this._nextNote(), 350);
  }

  _showNote(n) {
    this.noteNow = n; // (the banner on screen, till it goes)
    $('notifyIcon').innerHTML = ICONS[n.icon] || '';
    $('notifyTitle').textContent = n.title;
    $('notifyText').textContent = n.text;
    $('notify').className = 'notify show ' + (n.cls || '');
    this.hud?.restack();
  }

  _nextNote() {
    const el = $('notify');
    // (the "new update" card has the top of the home: what's queued waits behind it, _newsGone)
    if (this._newsUp() && this.notes.length) {
      el.classList.remove('show');
      this.noteNow = null;
      this.noteTimer = 0;
      this.hud?.restack();
      return;
    }
    const n = this.notes.shift();
    if (!n) {
      el.classList.remove('show');
      this.noteNow = null;
      this.noteTimer = 0;
      return;
    }
    this._showNote(n);
    // in a race, with more waiting behind it, each gives way sooner: one after another, quickly
    const racing = RACING.has(this.state);
    const hold = racing && this.notes.length ? Math.min(n.duration, NOTE_QUICK) : n.duration;
    this.noteTimer = setTimeout(() => {
      el.classList.remove('show');
      this.noteNow = null;
      this.hud.restack();
      this.noteTimer = setTimeout(() => this._nextNote(), racing && this.notes.length ? 220 : 350);
    }, hold * 1000);
  }

  _bestText() {
    const lv = LIVERIES[this.settings.livery];
    if (!this.profile.owns(lv.id)) {
      const need = lv.price - this.profile.points;
      $('bestLap').textContent = need > 0 ? `Earn ${fmtPts(need)} more coins to unlock ${lv.name}` : `Unlock ${lv.name} for ${fmtPts(lv.price)} coins!`;
      return;
    }
    // records per track of this city, for the tracks raced so far
    const city = cityOf(this.settings.city);
    const bests = TRACKS.filter((t) => t.city === city.id).map((t) => [t.short, store(`bestLap.${recordId(t)}`)]).filter(([, b]) => b);
    const tips = city.id === 'delhi' ? [
      'Collect N₂O canisters on the road for nitro!',
      'Tip: brake hard for the Jantar Mantar hairpin by the police lines',
      'Tip: hug the inside of the CP circles — it’s shorter',
      'Tip: lift over the New Delhi station flyover crest',
      'Tip: Kartavya Path is the longest straight in Delhi — save your nitro',
      'Win the Delhi Cup for a big bonus — pick the track for every race',
      'Tip: tap a locked track to see its price — tracks unlock one by one',
      'Tip: run a red light and the police come after you — lose them for a bonus, or get caught and fined',
      'Tip: press H to honk — every auto driver does',
      'Tip: hold DRIFT (Shift) round the India Gate hexagon — long drifts pay coins',
      'Tip: a yellow SHORTCUT board by the Red Fort marks a lane across the lawns',
      'Tip: Minto Bridge dips under the railway — fast autos fly in',
    ] : [
      'Collect N₂O canisters on the road for nitro!',
      'Tip: a can or a weapon? They lie side by side — you get one',
      'Tip: lift off before the IFFCO Chowk hairpin — autos tip over!',
      'Tip: burn nitro on the long NH-48 straights',
      'Tip: press H to honk — every auto driver does',
      'Win the Gurugram Cup for a big bonus — pick the track for every race',
      'Tip: tap a locked track to see its price — tracks unlock one by one',
      'Tip: run a red light and the police come after you — lose them for a bonus, or get caught and fined',
      'Tip: brake before the NH-48 U-turn flyovers, they are tight',
      'Tip: hold DRIFT (Shift) and steer to slide round corners — long drifts pay coins',
      'Tip: in Mahipalpur, the SHORTCUT through the village galis is tight but short',
      'Tip: take the Sikanderpur Underpass flat out for some air',
    ];
    const tip = tips[Math.floor(Math.random() * tips.length)];
    // (the first thing this line says during a festival: a phone on its side has no logo to carry it)
    if (this.festival === 'diwali' && !this.tipGreeted) {
      this.tipGreeted = true;
      $('bestLap').textContent = 'शुभ दीपावली! Happy Diwali from Auto Rush';
      return;
    }
    $('bestLap').textContent = bests.length ? 'BEST LAPS  ' + bests.map(([n, b]) => `${n} ${fmtTime(b)}`).join('  •  ') : tip;
  }

  _showLivery() {
    const lv = LIVERIES[this.settings.livery];
    const pr = this.profile;
    const owned = pr.owns(lv.id);
    $('autoName').textContent = lv.name;
    $('autoTag').textContent = lv.tagline;
    const tier = $('autoTier');
    tier.textContent = lv.tier;
    tier.className = 'tier ' + lv.tier;
    const offered = LIVERIES.filter((l) => liveryOffered(l, (id) => pr.owns(id)));
    $('autoCount').textContent = `${offered.indexOf(LIVERIES[this.settings.livery]) + 1} / ${offered.length}`;
    // stat bars: the auto's base in the gradient, the player's upgrades in yellow
    const pct = (v) => Math.max(4, Math.round(((v - 0.85) / 0.45) * 100));
    $('autoStats').innerHTML = STATS.map(({ key, label }) => {
      const base = pct(lv.stats[key]);
      const up = owned ? pct(pr.statAt(lv.id, key)) - base : 0;
      return `<span>${label}</span><div class="stat-bar"><i style="width:${base}%"></i>${up > 0 ? `<b style="width:${up}%"></b>` : ''}</div>`;
    }).join('');
    // the plate's four (a computer's home): speed, acceleration, grip, and armour (the same on
    // every auto to start with: a fifth of the bar, the rest the upgrades)
    const armour = (v) => Math.round(20 + ((v - 1) / (COMBAT_MAX.armour - 1)) * 80);
    $('apStats').innerHTML = [...STATS.map(({ key, label }) => [label === 'GRIP' ? 'HANDLING' : label === 'ACCEL' ? 'ACCELERATION' : 'TOP SPEED', pct(lv.stats[key]), owned ? pct(pr.statAt(lv.id, key)) : 0]), ['ARMOUR', armour(1), owned ? armour(pr.statAt(lv.id, 'armour')) : 0]]
      .map(([label, base, now]) => `<div class="st"><span>${label}</span><div class="stat-bar"><i style="width:${Math.min(100, base)}%"></i>${now > base ? `<b style="width:${Math.min(100, now) - Math.min(100, base)}%"></b>` : ''}</div></div>`)
      .join('');
    $('autoCard').classList.toggle('locked', !owned);
    $('menu').classList.toggle('locked', !owned);
    $('upgradeBtn').classList.toggle('has-dot', owned && pr.affordableUpgrades(lv.id).length > 0);
    $('startBtn').classList.toggle('hidden', !owned);
    $('navGarage').classList.toggle('has-dot', owned && pr.affordableUpgrades(lv.id).length > 0);
    $('unlockSub').textContent = pr.points >= lv.price ? lv.name : `${fmtPts(lv.price - pr.points)} more coins`;
    this._raceLine();
    const unlock = $('unlockBtn');
    unlock.classList.toggle('hidden', owned);
    if (!owned) {
      $('lockText').textContent = fmtPts(lv.price);
      $('unlockPrice').textContent = fmtPts(lv.price);
      unlock.classList.toggle('cant', pr.points < lv.price);
    }
    this._refreshWallet();
  }

  /**
   * The progress saves changed under the running game: progress from the
   * player's other device was merged in (account/CloudSave.js). Read them
   * again, so the next save can't put the old numbers back.
   */
  reloadProgress() {
    if (!this.profile) return; // (still loading: the saves haven't been read yet)
    this.profile.load();
    this.challenges?.load();
    this._starterSetup(); // (an account with races behind it: no starter races)
    this._showLivery();
    this.prizeNet?.sync(); // (signed in: the account's event autos, won on its other devices)
  }

  /** Points, win streak and daily streak in the garage's top corner. */
  _refreshWallet(bump = false) {
    const pr = this.profile;
    this.cityUnlockUI?.refresh(this.settings.city);
    this.trackRow?.refresh(); // (the next track glows once it is affordable)
    $('walletPts').textContent = fmtPts(pr.points);
    $('walletStreak').textContent = `${pr.winStreak % STREAK_WINS}/${STREAK_WINS}`;
    $('walletDaily').textContent = `DAY ${pr.giftDay()}`; // (the gift calendar's day)
    this._boxTick();
    this.book?.refresh();
    this._renderChallenges();
    if (bump) {
      const chip = $('walletPts').parentElement;
      chip.classList.remove('bump');
      void chip.offsetWidth;
      chip.classList.add('bump');
    }
  }

  /** The unlock button under a locked auto. */
  unlockSelected() {
    const lv = LIVERIES[this.settings.livery];
    this.audio.init();
    if (this.profile.owns(lv.id)) return;
    if (!this.profile.unlock(lv.id)) {
      this.audio.denied();
      const b = $('unlockBtn');
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake');
      $('bestLap').textContent = `Earn ${fmtPts(lv.price - this.profile.points)} more coins to unlock ${lv.name}`;
      return;
    }
    this.audio.unlockFanfare();
    this._saveSettings();
    this._showLivery();
    this._refreshWallet(true);
    this.clearNotes(); // the player's own news goes first, not behind a weather banner
    this.notify({ icon: 'unlock', title: 'AUTO UNLOCKED!', text: `${lv.name} is yours — upgrade it in the garage`, duration: 3 });
    this.guide.say('unlock');
    const v = this.fleet[this.settings.livery];
    this.particles.burst(v.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), new THREE.Color(2.2, 1.7, 0.4), 60);
    this.showroomHop = 1;
  }

  /** The home's auto is LIVERIES[i] now (picked in the book, or on the Christmas event's card), saved if owned. */
  pickLivery(i) {
    if (!LIVERIES[i]) return;
    this.settings.livery = i;
    if (this.profile.owns(LIVERIES[i].id)) this._saveSettings();
    this._showLivery();
    this._bestText();
    this._arrangeShowroom();
  }

  cycleLivery(dir) {
    const n = LIVERIES.length;
    let i = this.settings.livery;
    // (past an auto this build doesn't offer: liveryOffered)
    do i = (i + dir + n) % n;
    while (!liveryOffered(LIVERIES[i], (id) => this.profile.owns(id)) && i !== this.settings.livery);
    this.settings.livery = i;
    if (this.profile.owns(LIVERIES[this.settings.livery].id)) this._saveSettings();
    this._showLivery();
    this._bestText();
    this._arrangeShowroom();
    this.audio.init();
    this.audio.horn(0.6);
  }

  // --------------------------------------------------------------- states
  async enterMenu() {
    // the race's banners (the track, rain, now playing…) don't follow us out of it
    const fromRace = RACING.has(this.state) || this.state === 'results';
    this._endBoss();
    this.doomUI?.close();
    this.xmasUI?.close();
    if (fromRace) this.clearNotes();
    this.cityUnlockUI?.close();
    if (this.mp?.inRoom) this.mp.leave(); // the main menu is outside any room
    if (!this.profile.ownsCity(this.settings.city)) this.settings.city = CITIES[0].id;
    // (the showroom stays in the city it's in: another city picked on the home, or back from an
    // online race in another one, is built when START is pressed, not now: setCity. Not one of
    // the Doomsday event's worlds, though: _leaveEventWorld)
    if (this.track?.layout?.event) await this._leaveEventWorld(); // (only then: everywhere else this stays all in one go)
    this._toShowroom('menu');
    this.updates?.raceOver(); // (left a race with a new version waiting for it: its countdown now)
    // an online race may have raced at night or in the rain
    this._applyLook(this._hour(this.track?.layout?.id), this.settings.weather === 'rain');
    this._showLivery();
    this._showCity();
    this._bestText();
    this.doomUI?.refresh();
    this.xmasUI?.refresh();
    if (this.booted) this._maybeDaily();
    // (the card held back over Rani's tour: this visit's, once the tour's over; with the daily
    // gift up, its claim brings the card on as at the start)
    if (this.newsLater && this.booted && !this._tourHolds() && $('daily').classList.contains('hidden')) this._maybeNews();
    if (fromRace) this._raniHome();
  }

  /**
   * Out of the Doomsday event's worlds (race/doomsday.js), back to the home's city, built
   * behind its loading screen: the showroom has no place in them (the user, 12 Dec, after the
   * fight: the autos shown over the Collision's broken road, off any road). No-op elsewhere.
   */
  async _leaveEventWorld() {
    if (!this.track?.layout?.event) return;
    this._endBoss();
    ['pause', 'results', 'upPop', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    this.hud.show(false);
    this.finishCine.end();
    await this.loadTrack(trackIndex(this._selectedTrack()));
  }

  /** Rani's tour is on, or still to come: the home's own cards wait (ui/tour.js). */
  _tourHolds() {
    return !!this.tour && (this.tour.active || this._tourDue());
  }

  /**
   * Back on the home after a race, now and then (the user's ask): Rani cheering
   * the day's missions all done, or, once a day at most, pointing out that the
   * coins are there for an upgrade. Only on a quiet home: nothing else up.
   */
  _raniHome() {
    clearTimeout(this.raniT);
    this.raniT = setTimeout(() => {
      const quiet = () => this.state === 'menu' && !this.guide.talking && !this.settingsUI.isOpen && !this.crewUI?.shown && !this.news?.visible && !this.newsTimer && ['daily', 'chalPop', 'upPop'].every((id) => $(id)?.classList.contains('hidden'));
      if (!quiet() || this.tour.active || this._tourDue()) return; // (Rani's tour has the home to itself)
      const ch = this.challenges;
      const lv = LIVERIES[this.settings.livery];
      const anchor = (...ids) => ids.map((id) => $(id)).find((e) => e?.checkVisibility?.() !== false && e?.getBoundingClientRect().width > 0) || null;
      if (ch.list.length && ch.doneCount === ch.list.length && !this.guide.notedToday('missions')) this.guide.note('missions', { anchor: anchor('chalCard', 'chalChip') });
      else if (this.profile.races >= 2 && this.profile.owns(lv.id) && this.profile.affordableUpgrades(lv.id).length && !this.guide.notedToday('upgrade')) this.guide.note('upgrade', { anchor: anchor('upgradeBtn', 'navGarage') });
    }, 1600);
  }

  /** Leave whatever was on (a race, the garage…) for the showroom behind a menu. */
  _toShowroom(state) {
    CG.gameplayStop();
    // (Play Online: out of a race still on while this browser drives bots: the
    // server hands them to someone still in it at once, rather than once they stall)
    const room = this.mp?.room;
    if (this.net && room?.phase === 'racing' && room.race === this.net.id && [...this.net.byPid.values()].some((v) => v.netBot)) this.mp.retire();
    this._endNetRace();
    this.state = state;
    this.comms?.setMode(state === 'lobby' ? 'lobby' : 'off');
    this.coach?.hide();
    this.guide.hide();
    this.lessons.reset();
    this.paused = false;
    this.netMenu = false;
    this.autopilot = null;
    this.finishCine.end();
    ['pause', 'results', 'upPop', 'menu', 'lobby', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    this.garage.close();
    $(state).classList.remove('hidden');
    this.hud.show(false);
    this.audio.startMusic('menu');
    this.audio.silenceEngines();
    this._soundHint();
    this.crashes.reset();
    this.police.reset();
    this.combat.reset(); // (no tracer or rocket left hanging in the showroom; everyone mended)
    this.policeHud.set(null);
    this.hud.signalCue(null);
    this.particles.clear();
    this.skids.clear();
    this.trails.clear();
    this.cornerGuide.clear();
    this.beam.mesh.visible = false;
    this.speedRing.mesh.visible = false;
    this._arrangeShowroom();
    this.post.params.speedBlur = 0;
    this.post.params.speedLines = 0;
    this.post.params.aberration = 0;
  }

  _arrangeShowroom() {
    const sel = this.settings.livery;
    let slot = 0;
    this.vehicles = this.fleet;
    for (const v of this.extraAutos) v.model.root.visible = false;
    for (const v of Object.values(this.localAutos || {}).flat()) v.model.root.visible = false;
    const country = countryOf(this.track.layout.city);
    this.fleet.forEach((v, i) => {
      v.model.setCrew?.(country);
      v.track = this.track; // (placed on the city that's up: _trackReady)
      v.reset();
      v.remote = false;
      v.hazard = true; // (parked: its hazard lights flash)
      v.controls.throttle = v.controls.brake = v.controls.steer = 0;
      v.controls.nitro = false;
      v.model.root.visible = true;
      if (i === sel) {
        v.place(9, 0);
        this._headlightOn(v.model);
      } else {
        const row = Math.floor(slot / 2);
        const side = slot % 2 ? 1 : -1;
        v.place(this.track.length - 6 - row * 8 - (slot % 2) * 2.5, side * 2.8);
        slot++;
      }
      v.syncModel(0.016);
    });
    this.showroomAngle = 2.2;
  }

  /**
   * Race button. Every race after the first gets a midgame ad break first —
   * the natural transition the SDK docs ask for. The ad itself is a no-op off
   * the CrazyGames platform, and a missing ad never blocks the race.
   */
  async startRace({ fresh = false } = {}) {
    if (this.adPending) return;
    // (Park Street, the Christmas event's: its restart, RACE AGAIN and Enter on its results race it again)
    if (!fresh && this._xmasRace() && (RACING.has(this.state) || this.state === 'pause' || this.state === 'results')) return this.startChristmas();
    // (the Doomsday fight's own restart: the fight again; anything else leaves it)
    if (this.boss) {
      if (RACING.has(this.state) || this.state === 'pause') return this.startDoomsday();
      this._endBoss();
    }
    // START as BUY & RACE: the next track bought first, then raced (home screen)
    if (this.state === 'menu' && this._homeTrack() !== this._selectedTrack() && !this._buyPicked()) return;
    if (!this.profile.ownsCity(this.settings.city)) {
      this.cityUnlockUI.open(this.settings.city);
      return;
    }
    this.audio.init();
    if (!this.profile.owns(LIVERIES[this.settings.livery].id)) {
      // a locked auto was left selected in the garage: nudge the unlock button
      if (this.state !== 'menu') this.enterMenu();
      this.unlockSelected();
      return;
    }
    this.audio.click();
    this.adPending = true; // also guards against double clicks while a track loads
    if (this.racesPlayed) {
      CG.gameplayStop();
      await CG.midgameAd({
        onStart: () => this.audio.setHidden(true),
        onEnd: () => this.audio.setHidden(document.hidden),
      });
    }
    // every race is on a random track (restart keeps the current one)
    const idx = this.state === 'menu' || this.state === 'results' || this.state === 'garage' ? this.pickTrack() : this.trackIdx;
    // (the pick is what was raced: RETRY after an arrest races it again, and the home row shows it)
    if (this.profile.ownsTrack(TRACKS[idx].id)) this.settings.track = TRACKS[idx].id;
    ['menu', 'pause', 'results', 'upPop', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    // (nor the day's gift: unclaimed, it's back on the home after the race; Rani's note goes with it)
    if (!$('daily').classList.contains('hidden')) {
      $('daily').classList.add('hidden');
      this.guide.hideNote();
    }
    this.garage.close();
    this.raceLoading = true; // (_onSoundOn: no menu song meanwhile)
    try {
      const hour = this._hour(TRACKS[idx].id);
      await this.loadTrack(idx, { hour });
      this._applyLook(hour, this.settings.weather === 'rain'); // (the city that was up already)
    } finally {
      this.raceLoading = false;
    }
    this.lastRaceTrack = idx;
    this.adPending = false;
    // (this race's laps: this.laps is still the last race's until the grid is set)
    conversion('raceStart', { laps: TRACKS[idx].sprint ? 1 : this.settings.laps, difficulty: this.settings.difficulty, ease: this._easeLevel() });
    this._beginRace();
    // (a new player's very first race: how many get this far, and finish it, by where they came from)
    if (this.race.first && !this.firstStartSent) {
      this.firstStartSent = true; // (once a visit: a restart of it isn't another newcomer)
      track('first_race_start', { input: this._inputKind() });
    }
  }

  /** laps: this race's, when not the setup's (Park Street's, the Christmas event's: three at least). */
  _beginRace({ laps = null } = {}) {
    const rnd = mulberry32((Date.now() & 0xffff) + 7);
    const s = this.settings;
    const event = !!this.track?.layout?.event; // (an event's race: no starter race, no controls card)
    laps ??= s.laps;
    this.player = this.fleet[s.livery];
    this.vehicles = this._gridAutos(this.player);
    for (const v of this._allAutos()) v.model.root.visible = false;
    for (const v of this.vehicles) {
      v.remote = false;
      v.model.root.visible = true;
    }
    // the cup's rivals keep their names from race to race; the grid is shuffled
    const names = this._cup().names;
    const others = this.vehicles.filter((v) => v !== this.player);
    // (an event's prize auto races under its own name, the card's: Barasingha, Taara, Christmas Baba)
    others.forEach((v, i) => (v.name = v.livery.reward ? v.livery.name : names[i]));
    others.sort(() => rnd() - 0.5);
    this.ai = new Map();
    // (a player who keeps losing: gentler rivals, guns and police, progress/ease.js)
    const ease = this._easeLevel();
    others.forEach((v) => {
      v.isPlayer = false;
      v.stats = v.livery.stats; // rivals always race the stock auto
      const drv = new AIDriver(v, this.track, this.racing, rnd, s.difficulty);
      drv.ease(ease);
      drv.laps = this.track.sprint ? 1 : laps; // (a sprint is one run, whatever the setup's laps)
      this.ai.set(v, drv);
    });
    this.autopilot = null;
    this.finishCine.end();
    this.player.name = 'You';
    this.player.isPlayer = true;
    this.player.stats = this.profile.statsFor(this.player.livery.id); // with the player's upgrades
    this.player.skill = 1;
    this.player.gripMul = 1;
    // (rivals in autos about as quick as the player's: AIDriver.rivalStats)
    for (const v of others) v.stats = rivalStats(v.livery.stats, this.player.livery.stats, this.player.stats, s.difficulty);
    // grid: player 6th, CPUs fill the rest
    const order = [...others];
    order.splice(GRID_SLOT_PLAYER, 0, this.player);
    // (a new player's first races: gentle, and the very first one shows the controls: progress/starter.js)
    const starter = !event && this._starterRace();
    const first = !event && this.params.get('starter') !== 'off' && this.profile.races === 0;
    this._startGrid(order, laps, s.difficulty, { starter, first, ease });
  }

  /**
   * Line `order` up on the grid (front to back) and start the countdown.
   * starter: a new player's starter race (progress/starter.js); first: their
   * very first, with the controls card over a longer countdown (ui/coach.js).
   */
  _startGrid(order, laps, difficulty, { starter = false, first = false, ease = 0 } = {}) {
    this.starDiff = difficulty; // (whose three stars this race goes for: progress/stars.js)
    this.racedThisVisit = true; // (Rani's tour for a player back for another visit: on the home before this, _tourDue)
    ['menu', 'lobby', 'pause', 'results'].forEach((id) => $(id).classList.add('hidden'));
    for (const v of this._allAutos()) v.model.lens.value = v === this.player ? 0 : 1; // (ours never dissolves)
    order.forEach((v, k) => {
      v.reset();
      v.hazard = false; // (the hazards off: it's going racing)
      v.hold = false; // (and the handbrake: AIDriver._park)
      v.parkSlot = undefined; // (a sprint's finish grid: given out at the line)
      const at = this._gridSpot(k);
      v.place(at.s, at.d);
      v.frozen = true;
      v.syncModel(0.016);
    });
    // player extras
    this.speedRing.attach(this.player.model.root);
    this._headlightOn(this.player.model);

    this.pickups.reset();
    this.lessons.reset();
    this.weaponPickups.setOnline(!!this.net); // (online, no mines: what isn't sent round the room)
    this.weaponPickups.reset();
    this.repairs.setOnline(false); // (online too: Combat.repair, the health sent round the room)
    this.repairs.reset();
    this.gifts.dress(this.pickups, this.weaponPickups, this.repairs); // (setOnline may have rebuilt a station)
    this.gifts.reset();
    this.world.setMagicSnow?.(false, true); // (Park Street's midnight snow: none till the clock strikes, _xmasMidnight)
    this.crashes.reset();
    this.police.reset(); // (after this.vehicles is set: the police steer round them)
    // (who fills a tank by driving here: not a friend's auto, whose tank is their own browser's)
    this.nitroEarn.reset(order.filter((v) => !v.remote), { player: this.player, difficulty });
    this.jumpShotSt = null; // (the jump's slow motion, once in 20 s, starts afresh)
    this.landShotNext = 0;
    // the gift calendar's N₂O start: a full tank on the grid (single player)
    if (!this.net && this.profile.takeN2oStart()) {
      this.player.nitro = 1;
      this.notify({ icon: 'unlock', title: 'N₂O START', text: 'A full tank from your daily gift', duration: 3 });
    }
    this.profile.raceStart(this.track?.layout?.id); // (where the API keeps the coins: this race's ticket)
    this.chase.landShotOff();
    this.combat.reset(); // (everyone mended, the guns cold)
    this.policeHud.set(null);
    this.world.solids?.reset(); // every lamp post back up
    this.wreckage.clear();
    this.particles.clear();
    this.skids.clear();
    this.trails.clear();
    this.cornerGuide.clear();
    // (a sprint, the Atal Tunnel's: one run start to finish, whatever the setup or the room says)
    this.laps = this.track.sprint ? 1 : laps;
    // (the first race ever: a few seconds more on the grid to read the controls card first)
    const countdown = 3.9 + (first ? COACH_LEAD : 0);
    // (a phone with a tilt sensor, never asked: arrows or tilt, the grid waiting for the answer)
    const ask = first && !this.net && this._askDrive();
    this.race = { time: 0, countdown, standings: order.slice(), perfectWindow: false, jumpedStart: false, starter, first, hold: ask, ease };
    this.state = 'countdown';
    this.guide.hide();
    this.guide.newRace();
    if (!this.net) this.guide.prefetch();
    if (ask) this.coach.ask((v) => this._pickDrive(v));
    else if (first) this.coach.show(this._coachKind());
    else this.coach.hide();
    this.coachHold = first; // (the race's banners wait for the card: _coachGone)
    // the track's star goals on the grid, through the countdown (not over a new player's
    // first race: the controls card has that time)
    this.starCard.hide(true);
    this.starWrecks = 0;
    if (STARS_ON && !this.net && !first && this.track?.layout?.id && !this.track.layout.event) this.starCard.show(starGoals(this.track.layout.id, this.laps, this.starDiff), this.profile.starBits(this.track.layout.id, this.starDiff));
    this.comms?.setMode(this.net ? 'race' : 'off');
    // (Play Online: quitting leaves it altogether, for the Multiplayer screen)
    $('mpRetireBtn').textContent = this.mp?.isPublic ? 'Quit to Multiplayer' : 'Quit to the room';
    this.paused = false;
    this.netMenu = false;
    this.racesPlayed = (this.racesPlayed || 0) + 1;
    CG.gameplayStart();
    this.lastCount = 4;
    this.finishTimer = 0;
    this.finishOrbit = 0;
    this.hitDip = null;
    this.fast?.race();
    this._parkLook = null;
    this.hud.setupRace(this.vehicles, this.player, this.laps);
    this.hud.show(true);
    this.pointsHud.reset();
    this.rewards = new RaceRewards({
      // (a sprint, or a shuttle's long laps, pays as the laps it is worth: about one for every 2 km)
      laps: this.track.sprint || this.track.shuttle ? Math.max(1, Math.round(this.track.progressAtLap(this.laps) / 2000)) : this.laps,
      difficulty,
      starter, // (pays in full: Easy's x0.8 doesn't apply to a new player's first races)
      onReward: (r) => {
        // (getting away: its call-out says ESCAPED! +n, Police._escaped; the ticker counts it, no chip saying it twice)
        this.pointsHud.add(r, r.kind !== 'escape');
        if (r.kind === 'air' && !this.net) this.guide.say('jump');
        this.audio.reward(r.points >= 100 || r.kind === 'overtake' && r.label !== 'OVERTAKE');
      },
      onStat: () => {
        this._challengeCheck();
        this._starCheck();
      },
    });
    this._applyGuide();
    this.rewards.onChain = (e) => this._chain(e);
    this.rewards.onDrift = (e) => {
      this.hud.driftEnd(e);
      if (!this.net && e.metres >= 12) this.guide.say('drift');
    };
    this.chalCalled = new Set(); // challenges already announced this race
    this.rewards.niceList = this.track?.layout?.event === 'christmas'; // (Park Street: NO SCRATCH is NICE LIST!)
    this.rewards.start(this.vehicles, this.player);
    this.chase.snap(this.player);
    this.introT = 0;
    this._soundHint(); // the garage hint has no place over the race
    // (Christmas: Park Street plays the carols; while the event's on, every race has them too)
    this.audio.jukebox?.setFestive(TRACKS[this.trackIdx]?.event === 'christmas' ? 'only' : christmasPhase() === 'live' ? 'mix' : null);
    const song = this.audio.startMusic('race');
    const layout = TRACKS[this.trackIdx];
    this.clearNotes();
    const others = this.mp?.room?.public ? 'racer' : 'friend';
    const friends = this.net ? ` — vs ${order.length - 1} ${others}${order.length > 2 ? 's' : ''}` : '';
    // (the Doomsday fight isn't a race of a cup: what it's for instead, _bossIntro)
    const cupRace = !this.net && this.cup && !this.boss && !layout.event ? `RACE ${this.cup.race + 1}/${this.cup.length} · ` : '';
    if (this.boss) this._bossIntro(difficulty);
    else if (layout.event === 'christmas') this._xmasIntro(friends);
    else this.notify({ icon: 'road', title: cupRace + layout.name, text: layout.tagline + friends, duration: 3.4 });
    // the race after a new player's starter races: the game is Normal from here, and says so
    if (!this.net && this.params.get('starter') !== 'off' && isFullActionRace(this.settings, this.profile.races, this.profile.ownsTrack(ROUTE_GOAL))) {
      this.settings.fullActionSeen = true;
      this._saveSettings();
      this.notify({ icon: 'siren', cls: 'full-action', title: 'FULL ACTION!', text: 'Normal from now on: rivals shoot back, police set roadblocks', duration: 4.2 });
    }
    if (this.world.snowing) this._rainNote('SNOW RACE!', 'Snow on the road — less grip, brake early');
    else if (this.world.raining) this._rainNote('RAIN RACE!', 'Wet roads — less grip, brake early');
    this._nowPlaying(song);
  }

  /**
   * The song's credit. On a phone the track banner is enough (the pause menu
   * credits it), unless the player changed the song (`asked`). A song changed
   * again takes over its banner, shown or waiting: it never queues behind it.
   */
  _nowPlaying(song, asked = false) {
    if (!song || (!asked && this.hud.compact.matches)) return;
    const note = { icon: 'music', title: 'NOW PLAYING', text: song, duration: 2.8, song: true };
    const waiting = this.notes.find((n) => n.song);
    if (waiting) waiting.text = song;
    else if (this.noteNow?.song) {
      clearTimeout(this.noteTimer);
      this.notes.unshift(note);
      this._nextNote();
    } else this.notify(note);
  }

  /** ♪, Q or D-pad down in a race: on to the next song. */
  nextSong() {
    this.audio.init();
    const song = this.audio.nextSong();
    if (song) this._nowPlaying(song, true);
  }

  _pauseSong() {
    const song = this.audio.songCredit;
    $('pauseSong').textContent = song || '';
    $('pauseSongLic').textContent = this.audio.songLicence || '';
    $('pauseSongRow').classList.toggle('hidden', !song);
  }

  togglePause(force) {
    if (this.state !== 'race' && this.state !== 'countdown') return;
    if (this.net) {
      // an online race can't stop for one player: this is just a menu, and
      // the auto coasts while it is open
      const open = force ?? !this.netMenu;
      if (open === this.netMenu) return;
      this.netMenu = open;
      if (open) {
        this.input.clear();
        this.comms?.close();
      }
      $('pause').classList.toggle('hidden', !open);
      $('pauseTitle').textContent = 'RACE MENU';
      $('pausePts').textContent = fmtPts(this.rewards?.total || 0);
      this._pauseSong();
      return;
    }
    const next = force ?? !this.paused;
    if (next === this.paused) return;
    this.paused = next;
    if (next) this.input.clear();
    $('pause').classList.toggle('hidden', !this.paused);
    $('pauseTitle').textContent = 'PAUSED';
    $('pausePts').textContent = fmtPts(this.rewards?.total || 0);
    this._pauseSong();
    if (this.paused) {
      this.guide.close();
      CG.gameplayStop();
      this.haptics.stop();
      this.audio.silenceEngines();
      this.audio.stopMusic();
      this.coach.hide();
    } else {
      CG.gameplayStart();
      this.audio.startMusic('race', false);
      this.last = performance.now();
      if (this.state === 'countdown' && this.race?.first) {
        // (still on the grid)
        if (this.race.hold) this.coach.ask((v) => this._pickDrive(v));
        else this.coach.show(this._coachKind());
      }
    }
  }

  onAction(a) {
    // "new update incoming" in front: only its own button (Enter on it restarts)
    if (this.updates?.blocking) return;
    if (this.cityUnlockUI?.isOpen) {
      if (a === 'pause') this.cityUnlockUI.close();
      return;
    }
    if (a === 'mute') {
      this.audio.init();
      this.audio.setMuted(!this.audio.muted);
      if (this.state === 'race') this.hud.toast(this.audio.muted ? 'SOUND OFF' : 'SOUND ON');
      this.settingsUI.refresh();
      return;
    }
    // the settings screen sits over everything: Esc / P closes it, and no
    // other key reaches the game behind it (Enter would start a race)
    if (this.settingsUI.isOpen) {
      if (a === 'pause') this.settingsUI.close();
      return;
    }
    if (this.comms && this.mp?.inRoom && this._commsKey(a)) return;
    if (this.state === 'menu') {
      // an event's sheet open over the home (Christmas, Doomsday): Esc closes it, Enter is the
      // sheet's own race when that's open, never the home's single-player race behind it (the user, 22 Dec)
      for (const ui of [this.xmasUI, this.doomUI]) {
        if (!ui?.isOpen) continue;
        if (a === 'pause') ui.close();
        else if (a === 'enter') ui.go();
        return;
      }
      if (!$('setup').classList.contains('hidden')) {
        if (a === 'pause' || a === 'enter') this._closeSetup();
        return;
      }
      if (!$('chalPop').classList.contains('hidden')) {
        if (a === 'pause' || a === 'enter') this._closeChallenges();
        return;
      }
      if (this.book?.shown) {
        if (a === 'pause') this.book.close();
        return;
      }
      if (this.ranksUI?.shown) {
        if (a === 'pause') this.ranksUI.close();
        return;
      }
      if (this.crewUI?.shown) {
        if (a === 'pause') this.crewUI.close();
        return;
      }
      if (a === 'enter' && $('daily').classList.contains('hidden')) this.startRace();
      return;
    }
    if (this.state === 'lobby') {
      if (a === 'pause' && !this.mp?.inRoom) this.enterMenu();
      return;
    }
    if (this.state === 'garage') {
      if (this.mp?.inRoom) {
        if (a === 'pause') this.enterLobby();
      } else if (a === 'pause') this.enterMenu();
      else if (a === 'enter') this.startRace();
      return;
    }
    if (a === 'pause') {
      if (this.state !== 'results') this.togglePause();
      else if (this.net) this.enterLobby();
      else this.enterMenu();
      return;
    }
    if (this.paused) return;
    if (a === 'horn' && this.player) {
      this.audio.init();
      this.audio.horn(1);
      if (this.state === 'race' || this.state === 'countdown') this.haptics.pulse(0, 0.3, 110);
      if (this.state === 'race' || this.state === 'countdown') {
        const at = this.player.pos.clone().add(new THREE.Vector3(0, 2.4, 0));
        this.hud.comic('PAA PAA!', at, this.camera, this.width, this.height);
        if (this.net) this.mp.horn(); // friends hear it too
      }
    } else if (a === 'song') {
      this.nextSong();
    } else if (a === 'camera') {
      const name = this.chase.cycle();
      this._setCamera(this.chase.mode);
      this.hud.toast(name.toUpperCase() + ' CAM');
    } else if (a === 'reset' && this.state === 'race') {
      this.player.rescue();
      this.chase.snap(this.player);
    } else if (a === 'enter' && this.state === 'results') {
      if (this.net) this.enterLobby();
      else this.startRace();
    } else if (a === 'enter' && (this.state === 'finished' || (this.state === 'busted' && this.bustT > 1 && !this.net) || (this.state === 'wrecked' && this.wreckT > 1.2 && !this.net))) {
      this._showResults();
    }
  }

  /** Chat and voice keys in a room (T / Enter: chat, V: mic, Esc: close the chat). True if used. */
  _commsKey(a) {
    const c = this.comms;
    const racing = this.state === 'race' || this.state === 'countdown';
    if (a === 'pause' && c.open) {
      c.close();
      return true;
    }
    if (a === 'chat' || (a === 'enter' && racing && this.net && !this.netMenu)) {
      if (this.netMenu) return true;
      c.openChat({ type: true });
      return true;
    }
    if (a === 'mic') {
      if (!c.voiceOn) return true;
      const was = this.voice.on;
      this.voice.toggleMic().then(() => {
        if (racing && this.voice.on) this.hud.toast(!was ? (this.voice.micLive ? 'VOICE ON' : 'LISTENING') : this.voice.micLive ? 'MIC ON' : 'MIC OFF');
      });
      return true;
    }
    return false;
  }

  /**
   * A controller working the menus (Input.poll when not driving): the D-pad
   * moves between buttons, A presses, B goes back, Start opens the settings
   * (or closes the pause menu), LB / RB change auto or settings tab.
   */
  _onPadMenu(cmd) {
    const nav = this.padNav;
    const settings = this.settingsUI;
    if (this.cityUnlockUI?.isOpen && cmd === 'start') { this.cityUnlockUI.close(); return; }
    switch (cmd) {
      case 'up':
      case 'down':
      case 'left':
      case 'right':
        nav.move(cmd);
        break;
      case 'select':
        this.haptics.pulse(0, 0.2, 35); // a light tick under the thumb
        // no menu on screen: the race is over and waiting for "next"
        if (!nav.press()) this.onAction('enter');
        break;
      case 'back':
        this.haptics.pulse(0, 0.2, 35);
        if (settings.isOpen) settings.close();
        else nav.pressMarked('back');
        break;
      case 'start':
        if (settings.isOpen) settings.close();
        else if (this.state === 'menu' && $('daily').classList.contains('hidden') && $('chalPop').classList.contains('hidden')) settings.open();
        else if (this.paused || this.netMenu) this.togglePause(false);
        else if (this.state === 'finished') this.onAction('enter');
        break;
      case 'prev':
      case 'next':
        if (settings.isOpen) settings.cycleTab(cmd === 'next' ? 1 : -1);
        else nav.pressMarked(cmd);
        break;
    }
  }

  /** A controller came or went: say so, and keep the settings screen current. */
  _padConnected(pad, on) {
    this.settingsUI?.padStatus();
    if (!this.booted) return;
    const name = (pad.id || '').replace(/\s*\(.*$/, '').slice(0, 40) || 'Controller';
    if (this.state === 'race' || this.state === 'countdown') {
      this.hud.toast(on ? 'CONTROLLER CONNECTED' : 'CONTROLLER DISCONNECTED');
      // lost mid-race: stop, rather than drive on with nobody steering
      if (!on && !this.net) this.togglePause(true);
    } else this.notify({ icon: 'pad', cls: 'pad', title: on ? 'CONTROLLER READY' : 'CONTROLLER UNPLUGGED', text: on ? name : 'Keyboard and touch still work' });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.chase?.setScreen(w, h);
    // (the auto is bigger on a phone: the ring hugs it rather than take up the screen)
    this.speedRing?.mesh.scale.setScalar(Math.min(w, h) < 500 ? 0.78 : 1);
    this.post.setSize(w, h, this.pixelRatio);
    this.particles?.setViewport(h * this.pixelRatio, this.camera.fov);
    this.hud?.resized();
  }

  // ----------------------------------------------------------------- loop
  /**
   * One display frame. `now` is the requestAnimationFrame timestamp (the time
   * the frame is presented, so it ticks evenly); tools that drive the game on
   * their own clock call frame() without it.
   */
  frame(now = performance.now()) {
    // (a 90 or 120 Hz phone: at most 60 frames a second, or the even 30 it was held to)
    if (this.gov?.skip(now) || this.fast?.skip(now, this.clock.hz)) return;
    const raw = Math.max(0, (now - this.last) / 1000);
    // real time down to 15 fps (the physics' 8-step cap); a slow phone used to
    // race in slow motion below 20 fps. In whole refreshes of the screen (core/frameClock.js)
    const dt = Math.min(this.clock.step(raw), 1 / 15);
    this.last = now;
    // what the frame really took, and frame time over the last ~0.75 s: a
    // takedown's cut scene keeps to the clock on the wall, and is left out
    // when the game is crawling (see Crashes)
    this.rawDt = raw;
    const ft = Math.min(raw, 0.25);
    this.frameTime = this.frameTime == null ? ft : this.frameTime + (ft - this.frameTime) * Math.min(1, raw / 0.75);
    if (this.gov) this._govern(raw);
    else this._adaptQuality(raw);
    const driving = (this.state === 'race' || this.state === 'countdown') && !this.paused && !this.netMenu && !this.settingsUI.isOpen;
    this.input.poll(raw, driving);
    if (!driving) this.haptics.hold(0, 0);
    this.guide.update(dt);
    this._tourTick(dt);
    this._tabBarTick();
    // (the world muffled with the race slowed under a panel, unless a crash's own slow motion has the sound)
    if ((this.guide.slow < 1 || this.talkMuffled) && !this.crashes?.cine && !this.crashes?.wreckCine.active) {
      this.audio.slowMo(Math.min(1, (1 - this.guide.slow) / (1 - TALK_SLOW)));
      this.talkMuffled = this.guide.slow < 1;
    }
    if (!this.paused) this.update(dt);
    this.haptics.update();
    this._autoDetail();
    this.post.params.wet = this.world.screenWet;
    this.post.params.sea = WORLD_FX.uSea.value;
    this.post.params.lightning = this.world.lightning;
    // (smoke and dust are unlit sprites: a lightning flash lights them as it does the rest)
    const bolt = this.world.lightning;
    if (bolt > 0 || this.boltLit) {
      this.boltLit = bolt > 0;
      this.particles?.setLight((this.particleLight ?? 1) * (1 + 1.6 * bolt));
    }
    this._nearPlane(dt);
    this._cameraWork();
    this._streetLights(dt);
    this._followHeadlight();
    // (a city going up behind the loading screen, which covers everything: not drawn half built,
    // over and over, its shaders waited for one by one; loadTrack draws it once, when it is done)
    if (this.state === 'loading' && !$('loading').classList.contains('hidden')) return;
    // (Dr. D's portal open: the next world drawn live through its window first, race/PortalView.js)
    this.post.setPortal(this.boss?.gate ? (this.portalView ||= new PortalView(this)).render(dt) : null);
    this.post.render(this.scene, this.camera, dt);
    this.world.sendAhead(this.renderer);
    if (this._skyProbe) this._takeSkyMask();
    this.speedRing.draw(this.renderer, this.camera, this.post); // (over the picture: never smeared by its blur)
    // (the Doomsday portal's crossing: this frame, just drawn, held on the screen: Game._riftTo)
    if (this._crossSnap) {
      const snap = this._crossSnap;
      this._crossSnap = null;
      snap();
    }
    if (import.meta.env.DEV && this.params.get('stats')) this._showStats(raw);
    else if (this.settings?.fps) this._showFps(raw);
  }

  /** The frame just drawn's open sky for World.skyProbe, with the camera that saw it (or null). */
  _takeSkyMask() {
    const done = this._skyProbe;
    this._skyProbe = null;
    const c = this.camera;
    const cam = { position: new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), matrixWorld: c.matrixWorld.clone(), projectionMatrixInverse: c.projectionMatrixInverse.clone() };
    const read = this.post.skyMask(c, 1000);
    if (!read) return done(null);
    read.then((m) => done({ ...m, cam }), () => done(null));
  }

  /**
   * Settings → Show frame rate: frames a second over the last half second, the
   * resolution the 3D is drawn at (x the screen's CSS pixels), and "30" when the
   * phone has been held to an even 30 (core/frameGovernor.js).
   */
  _showFps(raw) {
    const s = (this.fpsBox ||= { el: $('fpsMeter'), sum: 0, n: 0 });
    if (!s.el) return;
    s.sum += raw;
    s.n++;
    if (s.sum < 0.5) return;
    const fps = Math.round(s.n / s.sum);
    s.sum = s.n = 0;
    s.el.textContent = `${fps} FPS · ${this.pixelRatio.toFixed(2)}x${this.gov?.locked ? ' · 30 LOCK' : ''}`;
  }

  /** The headlight shines from this auto (model: buildAuto's) from now on. */
  _headlightOn(model) {
    this.headOwner = model.chassis;
    this.headlight.position.copy(model.lensPos);
    this.headTarget.position.set(0, -1.6, 18);
    this.headlight.target = this.headTarget;
    this._followHeadlight();
  }

  /** headRig onto its auto's chassis, wherever that is now (shown or hidden). */
  _followHeadlight() {
    const o = this.headOwner;
    if (!o) return;
    o.updateWorldMatrix(true, false);
    this.headRig.matrix.copy(o.matrixWorld);
    this.headRig.matrixWorldNeedsUpdate = true;
  }

  /** Settings → Show frame rate on or off. */
  /** Settings → Motion blur: the world's streak past the lens (PostFX), and the phones' speed blur. */
  _applyBlur() {
    if (this.post) this.post.params.motionBlur = this.settings.blur === false ? 0 : 1;
  }

  /**
   * Settings → Touch on the page (ui/touch.css): the buttons for the way to
   * drive, their size, side and opacity, and the tilt sensor (core/touchDrive.js),
   * which on a touch screen is first tried for a moment so Settings knows
   * whether to offer Tilt at all.
   */
  _applyTouch() {
    const s = this.settings;
    const b = document.body;
    const tilt = this.input.tilt;
    tilt.onState ||= () => {
      this._applyTouch();
      if (this.settingsUI?.isOpen) this.settingsUI.refresh();
    };
    const drive = s.drive === 'tilt' && !tilt.possible ? 'auto' : s.drive; // (no sensor: still no GAS button)
    this.input.drive = drive;
    b.dataset.drive = drive;
    b.dataset.tsize = s.touchSize;
    b.style.setProperty('--tc-a', String(s.touchAlpha));
    b.style.setProperty('--lefty', s.lefty ? '1' : '0');
    b.classList.toggle('lefty', !!s.lefty);
    tilt.zero = s.tiltZero;
    tilt.full = TILT_FULL[s.tiltSens];
    const touch = b.classList.contains('touch');
    if (touch && (drive === 'tilt' || tilt.state === 'unknown')) tilt.start();
    else if (tilt.listening && tilt.state !== 'unknown') tilt.stop();
  }

  /** Tilt on an iPhone: permission for the sensor, asked on a tap (START, Settings, the first race's question). */
  _askTilt() {
    const t = this.input?.tilt;
    if (t?.state !== 'ask') return Promise.resolve(!!t?.possible);
    return t.ask().then((ok) => {
      this._applyTouch();
      return ok;
    });
  }

  _applyFps() {
    const el = $('fpsMeter');
    if (!el) return;
    el.classList.toggle('hidden', !this.settings.fps);
    if (!this.settings.fps) el.textContent = '';
  }

  /** The resolution this phone settled on last time (same look), or null. */
  _savedRatio() {
    try {
      const v = JSON.parse(localStorage.getItem(RENDER_KEY) || 'null');
      return v && v.q === (this.lite ? 'lite' : 'full') && Number.isFinite(v.r) ? v.r : null;
    } catch {
      return null;
    }
  }

  /**
   * Phones and tablets: the frame governor's verdict on the last couple of
   * seconds of racing, and its steps: lighter (the camera passes, if HD was
   * picked, then 15% fewer pixels each way), heavier (10% more), undo.
   */
  _govern(raw) {
    const active = (this.state === 'race' || this.state === 'countdown') && !this.paused && !this.crashes?.cine && !this.crashes?.wreckCine.active && !this.guide?.talking;
    const undo = (this.govUndo ||= []); // (the steps taken, last first: a trial can be two steps)
    this.gov.sample(raw, active, (this.govOps ||= {
      lighter: () => {
        if (this.post.tier > TIER.BASE) {
          undo.push({ tier: this.post.tier });
          this.post.setTier(this.post.tier - 1);
          return true;
        }
        if (this.pixelRatio <= this.minPixelRatio + 0.01) return false;
        undo.push({ ratio: this.pixelRatio });
        this._setRatio(Math.max(this.minPixelRatio, this.pixelRatio * 0.85));
        return true;
      },
      heavier: () => {
        if (this.pixelRatio >= this.maxPixelRatio - 0.01) return false;
        undo.push({ ratio: this.pixelRatio });
        this._setRatio(Math.min(this.maxPixelRatio, this.pixelRatio * 1.1));
        return true;
      },
      undo: () => {
        const u = undo.pop();
        if (!u) return false;
        if (u.tier !== undefined) this.post.setTier(u.tier);
        else this._setRatio(u.ratio);
        return true;
      },
    }));
  }

  /**
   * A graphics setting changed (phones): what the governor learnt was with the old
   * settings, so it starts over, from full sharpness and 60 a second (a phone that
   * slowed with High detail on stayed blurred after it was switched off, 2026-12-05).
   */
  _resetSharpness() {
    if (!this.gov) return;
    try {
      localStorage.removeItem(RENDER_KEY);
    } catch {
      /* storage blocked */
    }
    // (any camera pass it had taken back, back: the steps it took, last first)
    for (const u of (this.govUndo || []).reverse()) if (u.tier !== undefined) this.post.setTier(u.tier);
    this.govUndo = [];
    this.govOps = null;
    this.gov = new FrameGovernor();
    this.pixelRatio = this.maxPixelRatio;
    this.resize();
  }

  /** A new render resolution (phones), kept for the next time the game starts. */
  _setRatio(r) {
    this.pixelRatio = Math.round(r * 100) / 100;
    this.resize();
    try {
      localStorage.setItem(RENDER_KEY, JSON.stringify({ q: this.lite ? 'lite' : 'full', r: this.pixelRatio }));
    } catch {
      /* storage blocked: it's found again next time */
    }
  }

  /** Dev server, ?stats=1: what a real phone is doing, for a screenshot (emulators can't tell). */
  _showStats(raw) {
    const s = (this.statsBox ||= { el: Object.assign(document.createElement('pre'), { style: 'position:fixed;left:4px;top:30%;z-index:99;margin:0;padding:4px 6px;font:11px monospace;color:#fff;background:#000a;pointer-events:none' }), sum: 0, n: 0 });
    if (!s.el.isConnected) document.body.append(s.el);
    // (the post passes are renders of their own: count the whole frame)
    const info = this.renderer.info;
    info.autoReset = false;
    s.calls = info.render.calls;
    s.tris = info.render.triangles;
    info.reset();
    s.sum += raw;
    s.n++;
    if (s.sum < 0.5) return;
    const gl = this.renderer.getContext();
    const gpu = gl.getExtension('WEBGL_debug_renderer_info');
    s.el.textContent = [
      gpu ? gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL) : 'gpu ?',
      `${Math.round(s.n / s.sum)} fps  ${((s.sum / s.n) * 1000).toFixed(1)} ms`,
      `render ${this.pixelRatio}x of ${window.devicePixelRatio}x  ${this.renderer.domElement.width}x${this.renderer.domElement.height}`,
      `${this.lite ? 'lite' : 'full'} tier ${this.post.tier}  ${s.calls} calls  ${Math.round(s.tris / 1000)}k tris`,
    ].join('\n');
    s.sum = s.n = 0;
  }

  /**
   * How near the lens the picture starts. Depth is kept in steps that grow with the square of
   * the distance, the finer the further off the nearest thing drawn is: from NEAR a step at 400 m
   * is 3 cm, and frames, ledges and signs on the buildings down the road flickered against the
   * walls they stand on (the user, 2026-12-27). In a race the camera rides 4.5 m behind the auto
   * with nothing within a metre of it as a rule: while that holds it draws from NEAR_CLEAR, steps
   * a third the size. Back to NEAR at once for whatever comes close (another auto, a wall, a
   * post, a roof overhead, a cut scene); up again only after a moment clear of it all. Two set
   * values and no more: easing between them would itself make things flicker.
   */
  _nearPlane(dt) {
    this._lensClear = this._lensOpen() ? (this._lensClear || 0) + dt : 0;
    const near = this._lensClear > 0.6 ? NEAR_CLEAR : NEAR;
    if (this.camera.near === near) return;
    this.camera.near = near;
    this.camera.updateProjectionMatrix();
  }

  /** Nothing within a metre and a half or so of the chase camera, nor about to be? */
  _lensOpen() {
    const p = this.player, tp = this._camProj, tr = this.track;
    if (this.state !== 'race' || this.boss || !p || !tp || p.crash || p.sc || this.chase.roof || this.chase.jumpK) return false;
    if (this.crashes.cine || this.crashes.wreckCine.active || this.finishCine.active || this.throneCine.active) return false;
    const at = this.camera.position, i = tp.index, n = tr.x.length;
    if (tr.roofed) for (let k = -6; k <= 6; k += 2) if (tr.roofed[(i + k + n) % n]) return false; // (an underpass's roof)
    // (by the road's edge: posts, canopies and boards reach over the footpath beside it)
    const wall = tr.wallL ? (tp.d < 0 ? tr.wallL : tr.wallR)[i] : tr.hwAt(i);
    if (Math.abs(tp.d) > wall - 1.7) return false;
    if (p.gapTo(at) < 1.5) return false;
    // (anybody else's auto, or the police's, close by: not one wholly behind the lens, on the player's tail)
    const e = this.camera.matrixWorld.elements;
    const close = (v) => {
      if (v === p || v.absent || v.gapTo(at) > 2.2) return false;
      const q = v.crash?.renderPos ?? v.renderPos;
      return (at.x - q.x) * e[8] + (at.z - q.z) * e[10] > -((v.circleOffset ?? 0.75) + (v.radius ?? 0.75) + 0.4);
    };
    if (this.vehicles.some(close) || this.police.drawn.some(close)) return false;
    // (posts, trunks, stalls: where the camera is and a metre on; colliders as tall as it)
    const solids = this.world.solids;
    if (!solids) return true;
    return solids.clearAt(at.x, at.z, at.y - 1.3, 0.9) && solids.clearAt(at.x - e[8], at.z - e[10], at.y - 1.3, 0.9);
  }

  /** What the camera passes need to know: what rides along with it, where it's focused. */
  _cameraWork() {
    const post = this.post;
    if (!post.ridersWanted || !this.fleet) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    const c = cam.position;
    const riders = (this._riders ||= []);
    riders.length = 0;
    const racing = this.state === 'race' || this.state === 'countdown' || this.state === 'results';
    // (each one's box: its body, mirrors and guns, from just above the road to its roof; the road
    // under it and round it is the world, and smears)
    const push = (v) => {
      if (!v || v.absent || !v.model?.root?.visible) return;
      const p = v.renderPos || v.pos;
      const top = (v.bodyTop ?? 1.9) + 0.25;
      const hl = (v.circleOffset ?? 0.75) + (v.radius ?? 0.75) + 0.3;
      riders.push({ x: p.x, y: p.y + (top + 0.12) / 2, z: p.z, h: v.renderHeading ?? v.heading, hw: (v.halfW ?? 0.7) + 0.45, hh: (top - 0.12) / 2, hl, d: (p.x - c.x) ** 2 + (p.z - c.z) ** 2 });
    };
    if (racing) {
      for (const v of this.vehicles) push(v);
      for (const u of this.police?.units || []) push(u);
      riders.sort((a, b) => a.d - b.d);
    }
    post.setCameraRiders(riders, cam);
    // the showroom's camera is close: past the auto it softens like a photo. In a race the city stays
    // sharp to the far towers, with only a touch of softness very far off: a blur no wider than
    // a tower's windows turns their grid into soft blocks, and it's the night view that shows it
    const p = post.params;
    const show = this.state === 'menu' || this.state === 'lobby' || this.state === 'garage';
    p.focusFar = show ? 20 : 150;
    p.focusRange = show ? 220 : 650;
    p.dofScale = show ? 1 : 0.27;
  }

  /**
   * The vehicles' lamps on the road (World.setVehicleLights): the nearest few's, the player's own
   * always among them; and the height the mist lies at, the player's road.
   */
  _streetLights(dt) {
    const w = this.world;
    const list = (this._vehLights ||= []);
    list.length = 0;
    const c = this.camera.position;
    const racing = this.state === 'race' || this.state === 'countdown' || this.state === 'results';
    const push = (v) => {
      const m = v?.model;
      if (!m?.root?.visible || v.absent || v.wrecked) return;
      const p = v.renderPos || v.pos;
      const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
      if (d > 8100) return;
      const h = v.renderHeading ?? v.heading;
      const side = m.tailSide?.value;
      const at = m.tailGlows?.[0]?.position;
      const level = side ? (side.x + side.y) / 2 : m.tailGlows?.[0]?.material.opacity > 0.6 ? TAIL.bright : lamps.on ? TAIL.run : TAIL.dark;
      const back = at?.z ?? -1.2;
      const sn = Math.sin(h);
      const cs = Math.cos(h);
      list.push({
        of: v,
        d: v === this.player ? 0 : d,
        half: Math.abs(at?.x ?? 0),
        speed: v.crash ? 0 : Math.abs(v.speed || 0),
        nitro: !!v.nitroActive,
        x: p.x + sn * back,
        y: p.y + (at?.y ?? 0.7),
        z: p.z + cs * back,
        h,
        tail: Math.max(0, level - TAIL.dark) / (TAIL.bright - TAIL.dark),
        head: lamps.on && v !== this.player ? 1 : 0,
        len: (v.circleOffset + v.radius || 1.4) - back,
        v: Math.abs(v.speed || 0),
      });
    };
    if (racing && w.vehLight > 0) {
      for (const v of this.vehicles) push(v);
      for (const u of this.police?.units || []) push(u);
      list.sort((a, b) => a.d - b.d);
    }
    w.setVehicleLights(list);
    // (none in daylight: a lamp leaves a line on the eye only in the dark, the user, 23 Dec)
    const dusk = THREE.MathUtils.smoothstep(w.vehLight ?? 0, 0.2, 0.45);
    this.trails.update(list, this.settings.blur === false ? 0 : dusk * Math.min(1, w.vehLight ?? 0));
    const pp = this.post.params;
    const y = (this.player?.renderPos || this.player?.pos)?.y ?? 0;
    pp.mistBase += (y - pp.mistBase) * (Math.abs(y - pp.mistBase) > 12 ? 1 : Math.min(1, dt * 0.8));
  }

  /** Distant autos drop outlines, shadows and passengers (setAutoDetail). */
  _autoDetail() {
    if (!this.fleet) return;
    const c = this.camera.position;
    for (const v of this._allAutos()) setAutoDetail(v.model, v.model.root.position.distanceTo(c));
  }

  /**
   * Step the resolution down if the GPU can't keep up, and keep each step only
   * if it made frames faster. A phone held at 30 fps by low-power mode or
   * battery saver is slow at any resolution; dropping pixels there only blurs
   * the game, so that step is undone and the resolution left alone.
   */
  _adaptQuality(raw) {
    const times = (this.qTimes ||= []);
    const afresh = () => (this.qSum = times.length = 0);
    // a city being built, and the first seconds of it (its buffers and pictures still going up), or a
    // tab nobody is looking at: frames that say nothing about the race's. (They did count until
    // 29 Dec: a fast laptop lost its camera's extras to its own loading screen.)
    if (this.state === 'loading' || document.hidden) {
      this.qHold = QUALITY_HOLD;
      this.qTrial = null; // (another city's frames can't say whether the step helped: it stays)
      if (this.fast) this.fast.trial = null;
      return void afresh();
    }
    if (this.qHold > 0) {
      this.qHold -= Math.min(raw, 0.25);
      return void afresh();
    }
    // a takedown's cut scene (or the wreck's) is the heaviest moment of a race and
    // says nothing about the rest of it; and a new tier recompiles shaders, which
    // on a slow laptop is seconds of a frozen frame in the middle of the scene
    if (this.crashes?.cine || this.crashes?.wreckCine.active) return void afresh();
    // capped, so one long hitch (a tab switch) barely moves the sum
    this.qSum = (this.qSum || 0) + Math.min(raw, 0.25);
    times.push(raw);
    if (this.qSum < 3) return;
    const ft = steadyMean(times); // mean frame time over the last 3 s, its few hitches left out
    afresh();
    if (!this.qTrial && this._fastScreen(ft)) return;
    if (this.qDone) return;
    const trial = this.qTrial;
    this.qTrial = null;
    if (trial && ft > trial.ft * 0.9) {
      // no faster for it: put it back, for good (a phone on battery saver is slow at any setting)
      if (trial.tier === undefined) {
        this.pixelRatio = trial.from;
        this.qDone = true;
        this.resize();
      } else {
        this.post.setTier(trial.tier);
        this.qTierDone = true;
      }
      return;
    }
    if (ft <= 0.022) return;
    // the camera's extras go first, then resolution
    if (this.post.tier > TIER.BASE && !this.qTierDone) {
      this.qTrial = { tier: this.post.tier, ft };
      this.post.setTier(this.post.tier - 1);
    } else if (this.pixelRatio > 1) {
      this.qTrial = { from: this.pixelRatio, ft };
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
      this.resize();
    }
  }

  /**
   * A 90 Hz screen or faster, racing, on a computer that keeps up with 60 but not quite with it:
   * what core/fastScreen.js lets go of, lightest to see first. True: it's what judges these frames.
   */
  _fastScreen(ft) {
    if (this.lite || this.state !== 'race' || ft > 0.022 || this.params.get('dpr') || !(this.clock.hz >= FAST)) return false;
    const ratio = (to) => {
      let was = 0;
      return {
        name: `${to}x`,
        on: () => {
          if (this.pixelRatio <= to + 0.01) return false;
          was = this.pixelRatio;
          this.pixelRatio = to;
          this.resize();
          return true;
        },
        off: () => {
          this.pixelRatio = was;
          this.resize();
        },
      };
    };
    this.fast ||= new FastScreen([
      { name: 'edges', on: () => (this.post.rtScene.samples > 2 ? (this.post.setSamples(2), true) : false), off: () => this.post.setSamples(4) },
      ratio(1.35),
      ratio(1.25),
    ]);
    this.fast.judge(ft, this.clock.hz);
    return true;
  }

  update(dt) {
    this.time += dt;
    if (this.params.get('view')) {
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
      this.pickups.focusS = null;
      this.weaponPickups.focusS = null;
      this.repairs.focusS = null;
      this.gifts.focusS = null;
      const focus = this.debugCamera(this.time);
      this.pickups.hideNear(this.camera);
      this.weaponPickups.hideNear(this.camera);
      this.repairs.hideNear(this.camera);
      this.gifts.hideNear(this.camera);
      this.world.update(dt, this.camera, focus);
      this.vehicles.forEach((v) => v.syncModel(dt));
      this._cityFires(dt);
      this.particles.update(dt);
      return;
    }
    if (this.state === 'loading') return;
    // the showroom shifts the projection; everything else wants it centred
    const showroom = this.state === 'menu' || this.state === 'lobby';
    if (!showroom && this.state !== 'garage' && this.camera.view?.enabled) this.camera.clearViewOffset();
    if (showroom) this.updateMenu(dt);
    else if (this.state === 'garage') this.updateGarage(dt);
    else {
      // slow motion in a takedown, or the player's wreck; slowed for a moment as the
      // player shoots something to pieces (hitStop)
      let k = this.crashes.timeScale;
      // (the jump shot over a big drop: 0.7× while the auto flies, eased in and out: _jumpShot)
      const slowTo = this.jumpShotSt?.slow ? JUMP_SLOW : 1;
      this.jumpSlow = (this.jumpSlow ?? 1) + (slowTo - (this.jumpSlow ?? 1)) * Math.min(1, dt * 8);
      k *= this.jumpSlow;
      // (the Doomsday fight's last shot: its impact in slow motion, race/ThroneCine.js)
      k *= this.throneCine.rate;
      // (and the hero shot after it, its flick into the drift: race/FinishCine.js)
      k *= this.finishCine.rate;
      // (a comic panel up over the race: ui/guide.js)
      k *= this.guide.slow;
      if (this.hitDip) {
        const h = this.hitDip, u = (h.t += dt) / h.time;
        if (u >= 1) this.hitDip = null;
        else k *= 1 - (1 - h.low) * (u < HIT_STOP_IN ? THREE.MathUtils.smoothstep(u, 0, HIT_STOP_IN) : 1 - THREE.MathUtils.smoothstep(u, HIT_STOP_IN, 1));
      }
      this.updateRace(dt * k, dt);
    }
    this.audio.ambience(dt, this.state === 'race');
  }

  /**
   * The player has just shot a rival or a police unit to pieces (weapons/Combat):
   * the action slows for a moment (HIT_STOP; a heavy blow: less, HitFeel), the blow landing. Not online (one
   * player's clock can't stop), nor while a slow-motion shot has the time.
   */
  hitStop(time = HIT_STOP.time, low = HIT_STOP.low) {
    if (this.net || this.crashes.cine || this.crashes.wreckCine.active || this.state !== 'race') return;
    // (one already on: only a deeper one takes over, and from where it had got to)
    if (this.hitDip && this.hitDip.low <= low) return;
    this.hitDip = { t: this.hitDip ? Math.min(this.hitDip.t, time * HIT_STOP_IN) : 0, time, low };
  }

  updateMenu(dt) {
    const v = this.fleet[this.settings.livery];
    this.showroomAngle += dt * 0.18;
    const cam = this.camera;
    const region = this.state === 'lobby' ? this._lobbyRegion() : this._menuRegion();
    const a = this._showroomYaw(v, this._frameDist(region, 50), dt);
    this._frameAuto(v, a, 50, region);
    this._showroomPose(v, dt);
    for (const veh of this.vehicles) veh.syncModel(dt);
    this.charms.update(dt, this.vehicles, cam);
    this.world.update(dt, cam, v.pos);
    this.pickups.update(dt, [], this.time, this.camera);
    if (Math.random() < dt * 6) for (const at of pipesOf(v)) this.particles.exhaust(v.localToWorld(at, new THREE.Vector3()), new THREE.Vector3());
    this.particles.update(dt);
  }

  /** dt: game time (slowed in a takedown's cut scene); realDt: wall clock. */
  updateRace(dt, realDt = dt) {
    const race = this.race;
    const p = this.player;
    const input = this.input;

    // ---- countdown
    if (this.state === 'countdown') {
      if (this.net) this._netCountdown(dt);
      else if (!race.hold) race.countdown -= dt; // (hold: the first race's arrows-or-tilt question)
      // (a track just bought with BUY & RACE: Ustaad's word on it, the lights held meanwhile)
      if (this.trackTalk && !race.hold) {
        this.trackTalk = false;
        if (!this.net) this.guide.say('track');
      }
      const n = Math.ceil(race.countdown - 0.9);
      if (n !== this.lastCount && n >= 1 && n <= 3) {
        this.lastCount = n;
        this.hud.countdown(String(n), false, '', true); // (each digit keeps its place until the next: nothing jumps)
        this.audio.beep(false);
        this.haptics.pulse(0, 0.25, 60);
        if (n === 1) race.perfectWindow = true;
      }
      if (input.throttle && !race.perfectWindow) race.jumpedStart = true;
      if (race.countdown <= 0.9) {
        this.state = 'race';
        this.audio.loadMore(); // (gunfire, metal, glass: kept out of the first download)
        this.coach.leaveSoon(); // (the controls card, over a new player's first race)
        this.world.signals?.restart(); // (the first few the pack reaches are green)
        this.hud.countdown(this._goWord(), true);
        this.audio.beep(true);
        this.haptics.pulse(0.45, 0.6, 200);
        // the star goals card (on since the countdown) goes a moment after GO
        if (!this.starCard.el.hidden) setTimeout(() => this.state === 'race' && this.starCard.hide(), 1800);
        for (const v of this.vehicles) {
          v.frozen = false;
          v.lapStart = 0;
        }
        // (a perfect start: online only, single player has none, the user's call)
        if (this.net && input.throttle && race.perfectWindow && !race.jumpedStart) {
          p.nitro = Math.min(1, p.nitro + 0.35);
          p.vx += Math.sin(p.heading) * 6;
          p.vz += Math.cos(p.heading) * 6;
          this.hud.toast('PERFECT START!', 'nitro');
          this.audio.nitroBurst();
          this.haptics.pulse(0.7, 0.9, 300);
          this.rewards.perfectStart();
        }
      }
    } else if (this.net) {
      // online: everybody's clock is the server's, so finish times compare
      race.time = Math.max(race.time, (this.mp.serverNow() - this.net.goAt) / 1000);
    } else {
      race.time += dt;
    }

    // ---- controls
    if (!this.autopilot && !this.crashes.pilot && !this.finishCine.holds(p)) {
      // online the race goes on behind the menu: coast (and nobody drives a flipped
      // auto, or one the police have stopped)
      const busted = this.state === 'busted';
      const live = !this.netMenu && !p.crash && !busted && !p.wrecked;
      p.controls.throttle = live ? input.throttle : 0;
      p.controls.brake = live ? input.brake : busted && p.speed > 0.5 ? 1 : 0;
      p.controls.steer = live ? input.steer : 0;
      p.controls.nitro = live && input.nitro;
      p.controls.drift = live && input.drift;
      // a touch screen without GAS (Settings → Touch: Auto-gas, Tilt): the gas works itself, DRIFT
      // held straight is the brake, and an auto stuck against something backs off (core/touchDrive.js)
      if (live && this.state === 'race' && input.autoGas) Object.assign(p.controls, this.autoGas.step(dt, { drift: input.drift, steer: p.controls.steer, speed: p.speed }));
      else this.autoGas.reset();
      // (nitro lighting, its pops and its hit and the kick of them, comes as the burn goes: _nitroFx)
    } else p.controls.drift = false; // (the autopilot doesn't drift)
    const onHorn = (v) => {
      this._rivalHorn(v);
      if (this.net && v.netBot) this.mp.horn(this.crashes._pidOf(v)); // (a Play Online bot: the room hears it)
    };
    const traffic = this.police.traffic; // (the autos, and any police: everyone steers round them)
    // (no leaning on anyone while the cut scene plays or the player is being arrested)
    const calm = !!this.crashes.cine || this.crashes.wreckCine.active || this.state === 'busted' || this.state === 'wrecked' || this.state === 'countdown';
    for (const ai of this.ai.values()) {
      ai.calm = calm;
      ai.update(dt, traffic, p, onHorn, this.pickups, this.weaponPickups, this.repairs);
    }
    if (this.boss) this._bossStep(dt, realDt); // (Dr. D's leash and powers, the clock: after his driver's update)
    // (through a portal into a world built ahead: Game._riftSwap)
    if (this._riftNow) {
      const id = this._riftNow;
      this._riftNow = null;
      this._riftSwap(id);
    }
    // (the autopilot goes for a repair kit when hurt, as a player would: AIDriver._seekRepair)
    if (this.autopilot) this.autopilot.update(dt, traffic, null, undefined, null, null, this.state === 'race' ? this.repairs : null);
    this.crashes.drive(dt);
    if (this.net) {
      const now = this.mp.serverNow();
      for (const d of this.net.drivers.values()) d.update(dt, now);
      this.police.driveGhosts(dt, now); // (friends' police, as their browsers have them)
    }

    // ---- physics (fixed step; online, friends' autos are moved by their own browsers)
    this.acc += dt;
    let steps = 0;
    const hits = [];
    while (this.acc >= STEP && steps < 8) {
      // a flipped auto tumbles in every browser (see CrashBody), even a friend's
      for (const v of this.vehicles) if (v.crash) v.crash.step(STEP);
      else if (!v.remote && !v.scripted) v.step(STEP); // (scripted: driven to its stop, FinishCine)
      this.police.physics(STEP);
      collideVehicles(traffic, (a, b, imp, at) => hits.push({ a, b, imp, at: at.clone() }));
      this.acc -= STEP;
      steps++;
    }
    if (steps >= 8) this.acc = 0; // don't try to catch up after a long stall
    // (a gap in the road, the Collision's: whoever fell in is put back on the far side)
    if (this.track.void) this._voidRescue(dt);
    this.finishCine.drive(dt); // (over the line: the player's auto on its way to its stop)
    // who is in whose slipstream (Vehicle.DRAFT): the autos racing, single player and online alike
    if (this.state === 'race') computeDrafts(this.vehicles, dt);
    this._slipstream(dt);
    // (a rival's locked wheels, AIDriver SLIPS: smoke off its back tyres)
    for (const v of this.vehicles) {
      if (!(v.lockSmoke > 0)) continue;
      v.lockSmoke -= dt;
      if (v.speed > 4 && Math.random() < dt * 30) {
        const b = Math.random() < 0.5 ? -1 : 1;
        const at = new THREE.Vector3(v.pos.x - Math.sin(v.heading) * 1.1 + Math.cos(v.heading) * 0.45 * b, v.pos.y + 0.25, v.pos.z - Math.cos(v.heading) * 1.1 - Math.sin(v.heading) * 0.45 * b);
        this.particles.smokePuff(at, new THREE.Vector3(v.vx * 0.3, 0.6, v.vz * 0.3), false);
      }
    }
    // draw every auto part-way between its last two physics steps
    const alpha = this.acc / STEP;
    for (const v of this.vehicles) v.interpolate(alpha);
    for (const u of this.police.local) u.interpolate(alpha); // (the player's own, and any bot's case this browser runs)
    this.crashes.checkHits(hits);
    this.crashes.checkBotHits(hits); // (Play Online: a bot this browser drives, on a run at the player)
    this.police.checkHits(hits);
    rivalHits(hits, this.ai); // (side bumps shove, and a bumped rival may come back at you)
    for (const v of this.vehicles) if (v.slam) this.crashes.slam(v); // (nose first into a pier or a tree)
    this._smashes();

    // ---- laps & finishing
    // (where a lap ends, Track.lapsAt: at the line; a sprint's at its finish; a
    // shuttle's, the Atal Tunnel's, at its two ends in turn)
    for (const v of this.vehicles) {
      if (v.remote) continue; // their laps come from their own browser
      if (v === p && race.timeUp) continue; // (out of time: the cool-down lap doesn't finish the race)
      const done = Math.max(0, this.track.lapsAt(v.progress));
      while (done > v.lapsDone && !v.finished) {
        v.lapsDone++;
        const lapTime = race.time - v.lapStart;
        v.lapStart = race.time;
        // (a bot taken over part-way round a lap: that lap's time isn't known here)
        if (!v.lapBlind) {
          v.lapTimes.push(lapTime);
          v.bestLap = Math.min(v.bestLap, lapTime);
        }
        v.lapBlind = false;
        if (v.lapsDone >= this.laps) {
          v.finished = true;
          v.finishTime = race.time;
          // (a finish grid: its place on it, by the order over the line, friends' autos
          // online counted too, whoever drives them; AIDriver parks it there)
          if (this._finishGrid()) v.parkSlot = this.vehicles.filter((o) => o !== v && o.finished).length;
        }
        if (v === p) this._onPlayerLap(lapTime);
      }
    }
    if (this.track.layout.event === 'christmas') this._xmasTick(); // (midnight, and Santa's sack on the last lap)
    race.standings = [...this.vehicles].sort((a, b) => {
      if (a.gone !== b.gone) return a.gone ? 1 : -1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    if (this.net) {
      // (Play Online: a bot we drive over the line, the room hears it from us)
      for (const [pid, v] of this.net.byPid) {
        if (!v.netBot) continue;
        // (and one just past the player, close by: a word about it, now and then)
        const ahead = v.progress > p.progress;
        if (ahead && v.netAhead === false && v.progress - p.progress < 15 && this.state === 'race') this.botSay(v, 'passed');
        v.netAhead = ahead;
        if (!v.finished || v.netFinSent) continue;
        v.netFinSent = true;
        this.mp.finish(this.net.id, v.finishTime, v.bestLap, pid);
      }
      // (time nearly up in a friends' room: a word, before TIME UP)
      const ends = this.net.endsAt;
      if (ends && !this.net.endsWarned && this.state === 'race' && !p.finished && ends - this.mp.serverNow() < 10_500) {
        this.net.endsWarned = true;
        this.hud.toast('10 SECONDS LEFT!');
      }
      this._sendPose();
    }

    // ---- rewards: overtakes, the full-throttle kilometre
    if (this.state === 'race') {
      this.rewards.update(dt, p.controls.throttle > 0 || p.nitroActive, p.controls.brake > 0 && p.speed > 1);
      this.pointsHud.update(dt, this.rewards.throttleFrac);
      this.pointsHud.chain(this.rewards.chain.n, this.rewards.chain.frac);
    }
    this.hud.drift(this.state === 'race' ? this.rewards.driftDist : 0);

    this.lessons.update(dt); // (a rival playing along with the last talk: race/Lessons.js)

    // ---- pickups
    const wrapped = this.gifts.on; // (the Christmas event's Park Street: each one a gift, opened: race/gifts.js)
    for (const ev of this.pickups.update(dt, this.vehicles, this.time, null, (v) => CAN * this._itemScale(v, 'nitro'))) {
      if (wrapped) this._giftOpened(ev, 'nitro');
      if (ev.vehicle === p) {
        this._leftOver(ev.item);
        if (this.state === 'race' && !p.finished) this.rewards.nitro();
        this.audio.pickup();
        this.haptics.pulse(0, 0.4, 70);
        this.hud.toast(wrapped ? 'GIFT: N₂O!' : '+ N₂O', 'nitro');
        this.post.params.flashColor.setRGB(1, 1, 1);
        this.post.params.flash = 0.2;
        this.particles.burst(ev.pos, new THREE.Color(0.3, 1.6, 2.2), 36);
      } else this.particles.burst(ev.pos, new THREE.Color(0.3, 1.4, 2.0), 14);
    }
    for (const ev of this.weaponPickups.update(dt, this.vehicles, this.time)) {
      if (wrapped) this._giftOpened(ev, 'weapon');
      if (ev.vehicle.remote) continue; // (a friend's: their game hands it over)
      this.combat.pickup(ev.vehicle, ev.kind, this._itemScale(ev.vehicle, ev.kind));
      if (ev.vehicle === p) {
        this._leftOver(ev.item);
        // (Ustaad: one that fires ahead, or grenades or mines for the ones behind)
        if (!this.net) this._weaponTalk(ev.kind);
        this.audio.pickup();
        this.haptics.pulse(0, 0.45, 80);
        this.particles.burst(ev.pos, new THREE.Color(2.2, 1.1, 0.3), 36);
      } else this.particles.burst(ev.pos, new THREE.Color(1.8, 0.9, 0.3), 14);
    }
    // (a repair kit: only whoever has something to mend takes one)
    for (const ev of this.repairs.update(dt, this.vehicles, this.time, (v) => this.combat.hurt(v))) {
      const mended = this.combat.repair(ev.vehicle, REPAIR.hp);
      if (wrapped) this._giftOpened(ev, 'repair');
      if (ev.vehicle === p) {
        this.audio.pickup();
        this.haptics.pulse(0, 0.45, 90);
        this.hud.toast(wrapped ? `PLUM CAKE! +${Math.round(mended)} HP` : `+${Math.round(mended)} REPAIRED`, 'repair');
        this.post.params.flashColor.setRGB(0.4, 1, 0.55);
        this.post.params.flash = 0.18;
        this.particles.burst(ev.pos, new THREE.Color(0.4, 2.2, 0.8), 36);
      } else this.particles.burst(ev.pos, new THREE.Color(0.3, 1.8, 0.6), 14);
    }

    // (the gold gifts and Santa's sack: the Christmas event's own, race/gifts.js)
    if (wrapped) {
      for (const ev of this.gifts.update(dt, this.vehicles, this.time, p)) this._giftOpened(ev, ev.kind);
      this.gifts.stepOpen(dt);
    }

    this._leftBehind();

    // ---- impacts (felt through the controller only while we are racing, not
    // when the autopilot drives us home after the finish)
    const feel = this.state === 'race' && !this.netMenu;
    for (const h of hits) {
      if (h.imp < 2) continue;
      this.particles.sparks(h.at, Math.min(14, Math.round(h.imp)));
      if (h.a === p || h.b === p) {
        if (h.imp > 5) this.rewards.scratch();
        const other = h.a === p ? h.b : h.a;
        if (other.netBot && h.imp > 6) this.botSay(other, 'bumped'); // (Play Online: a word from the bot)
        if (!other.police) this.police.ram(other, h.imp); // (the police see a shunt into a rival)
        // (Dr. D: a hard enough ram costs him health, race/Boss.js)
        if (other.boss && other.boss === this.boss) other.boss.rammed(h.imp, h.at);
        this.audio.hit(h.imp); // (tin on tin)
        this.combat.feel.ram(other, h.imp, h.at);
        this.chase.addShake(Math.min(0.8, h.imp * 0.06));
        this.chase.wiggle(Math.min(1, h.imp / 11), this._sideOf(p, other.pos));
        // a nudge is a tap, a side-swipe a thump (imp: closing speed, m/s)
        if (feel) this.haptics.pulse(Math.min(1, h.imp / 12), Math.min(1, 0.2 + h.imp / 9), Math.min(320, 90 + h.imp * 16));
      }
    }
    if (p.wallImpact > 3) {
      if (p.wallImpact > 4.5) {
        this.rewards.scratch();
        this.rewards.chain.lose();
      }
      // (it sounds like what is there: a barricade across a side street, a chevron board, or just the kerb)
      const sd = Math.sign(p.proj.d) || 1;
      const k = p.proj.index;
      const bang = this.world.solids?.matNear(p.pos.x - this.track.tz[k] * sd * 1.1, p.pos.z + this.track.tx[k] * sd * 1.1, 1.4);
      this.audio.impact(bang || 'concrete', p.wallImpact * 0.8);
      this.chase.addShake(Math.min(0.9, p.wallImpact * 0.07));
      this.chase.wiggle(Math.min(1, p.wallImpact / 11), sd);
      if (feel) this.haptics.pulse(Math.min(1, p.wallImpact / 10), 0.6, Math.min(340, 120 + p.wallImpact * 18));
    }
    // posts, trees, piers, barriers…: each sounds like what it is made of
    for (const v of this.vehicles) {
      const imp = v.solidImpact;
      if (imp < 2) continue;
      const near = v === p ? { vol: 1, pan: 0 } : this.crashes._near(v.solidAt);
      if (near.vol > 0.05) this.audio.impact(v.solidMat, imp, near.vol, near.pan);
      if (METALS.has(v.solidMat) || v.solidMat === 'concrete' || v.solidMat === 'stone') this.particles.sparks(v.solidAt, Math.min(16, Math.round(imp * 1.2)));
      if (!METALS.has(v.solidMat)) this.particles.dustCloud(v.solidAt, Math.round(4 + Math.min(8, imp)), 0.4);
      if (v !== p) continue;
      if (imp > 4.5) {
        this.rewards.scratch();
        this.rewards.chain.lose();
      }
      this.chase.addShake(Math.min(0.9, imp * 0.07));
      this.chase.wiggle(Math.min(1, imp / 11), this._sideOf(p, v.solidAt));
      if (feel) this.haptics.pulse(Math.min(1, imp / 10), 0.6, Math.min(340, 120 + imp * 18));
    }
    // over a kerb: a thump through the tyres
    if (p.kerbHit > 0.12) {
      this.audio.kerb(p.kerbHit);
      this.chase.addShake(p.kerbHit * 0.12);
      if (feel) this.haptics.pulse(0.2 * p.kerbHit, 0.45 * p.kerbHit, 70);
    }
    // landings: a thump, a puff of dust (a splash on a wet road), and points
    // for the air time (the springs take the squash: Vehicle.springs); ours,
    // the camera dropping with it, and the tyres that spun free in the air biting again
    const wet = WORLD_FX.uWet.value > 0.4;
    for (const v of this.vehicles) {
      const imp = v.landImpact;
      if (!imp) continue;
      v.landImpact = 0;
      const k = Math.min(1, imp / 6);
      if (v.pos.distanceToSquared(this.camera.position) < 60 * 60) {
        const vel = new THREE.Vector3(v.vx, 0, v.vz);
        this.particles.landDust(v.pos, vel, k);
        if (wet && imp > 1) this.particles.landSplash(v.pos, vel, k);
      }
      if (v !== p) continue;
      p.tookOff = false;
      this._landShot(imp, v.airTime);
      if (imp > 1) {
        this.audio.land(k);
        this.chase.addShake(Math.min(0.6, 0.12 + k * 0.45));
        this.chase.land(imp);
        if (p.controls.throttle && imp > 1.5 && Math.abs(p.speed) > 8) this.audio.driftChirp(false, 0.35 + 0.4 * k);
        if (feel) this.haptics.pulse(0.25 + 0.5 * k, 0.45 + 0.4 * k, 100 + 140 * k);
      }
      if (this.state === 'race') this.rewards.air(v.airTime);
    }
    // off a crest at speed, a real jump (a tenth of a second up and going): the whoomp of it
    if (p.air && !p.crash && !p.tookOff && p.airTime > 0.1 && p.speedAbs > 16 && (this.state === 'race' || this.state === 'countdown')) {
      p.tookOff = true;
      this.audio.takeoff(Math.min(1, (p.speedAbs - 16) / 26));
    }
    this._nitroFx(dt);
    this._jumpShot();
    this._passBys(traffic);
    if (this.state === 'race') this.nitroEarn.update(dt, { traffic, standings: race.standings, solids: this.world.solids });
    if (this.state === 'race' && !this.net) this._talkTick();
    const scrape = (p.wallTimer > 0 || p.solidTimer > 0) && Math.abs(p.speed) > 3 ? 0.15 + Math.min(0.35, Math.abs(p.speed) * 0.012) : 0;
    const grind = Math.max(scrape, this.crashes.scrapeLevel * 0.45);
    this.audio.setScrape(grind);
    // held rumble: grinding along a wall (or our own wreck sliding), nitro burning
    const burning = p.nitroActive ? 1 : 0;
    // tyres: a drift squeals and judders; so do tyres past their grip in a hard corner
    const slideP = this._slide(p);
    const scrub = Math.abs(p.speed) > 10 ? Math.min(1, Math.max(0, Math.abs(p.slip) - 0.15) * 2) * 0.4 : 0;
    const onRoad = this.state === 'race' || this.state === 'countdown' || this.finishCine.sliding;
    const dusty = this.track.zones[this.track.zoneIndex[p.proj.index]].style === 'bazaar';
    // (a rival sliding a corner nearby squeals too, quieter the further off)
    let others = 0;
    if (onRoad) {
      for (const v of this.vehicles) {
        if (v === p || v.remote || !v.driftAmt) continue;
        others = Math.max(others, this._slide(v) * 0.6 * Math.max(0, 1 - v.pos.distanceTo(this.camera.position) / 40));
      }
    }
    this.audio.setSqueal(onRoad && !p.air ? Math.max(slideP, scrub, others) : others, p.speedAbs, dusty);
    // the tyres letting go with a chirp, and biting again with a squeak
    if (onRoad && slideP > 0.3 && !this.slidingSfx) {
      this.slidingSfx = true;
      this.audio.driftChirp(true, Math.min(1, slideP + 0.3));
    } else if (this.slidingSfx && slideP < 0.08) {
      this.slidingSfx = false;
      if (onRoad && p.speedAbs > 8 && !p.air) this.audio.driftChirp(false, 0.8);
    }
    // (and a buzz while the player's own guns are going)
    const firing = p.arms?.trigger && !(p.arms.weapon === 'mg' && p.arms.hot) ? 1 : 0;
    if (feel) this.haptics.hold(Math.max(grind * 0.5, burning * 0.15, slideP * 0.1, firing * 0.12), Math.max(grind * 1.3, burning * 0.32, slideP * 0.3, firing * 0.32));
    const fr = {};
    for (const v of this.vehicles) {
      if (v.wallTimer > 0 && Math.abs(v.speed) > 6 && Math.random() < 0.7) {
        const side = Math.sign(v.proj.d);
        this.track.frameAt(v.proj.s, fr);
        this.particles.sparks(new THREE.Vector3(v.pos.x + fr.rx * side * 0.75, v.pos.y + 0.35, v.pos.z + fr.rz * side * 0.75), 2);
      }
      // grinding along a post or a pier
      if (v.solidTimer > 0 && Math.abs(v.speed) > 6 && Math.random() < 0.6) {
        const at = new THREE.Vector3(v.pos.x + v.solidSide.x * 0.75, v.pos.y + 0.35, v.pos.z + v.solidSide.y * 0.75);
        if (METALS.has(v.solidMatNow) || v.solidMatNow === 'concrete' || v.solidMatNow === 'stone') this.particles.sparks(at, 2);
        else this.particles.dust(at, new THREE.Vector3(v.vx, 0, v.vz));
      }
      v.wallImpact = 0;
      v.hitImpact = 0;
      v.solidImpact = 0;
      v.kerbHit = 0;
    }
    // knocked-down props falling, sliding, being kicked about
    this.wreckage.update(dt, this.track, this.vehicles);
    for (const e of this.wreckage.drain()) {
      const near = this.crashes._near(e);
      if (near.vol > 0.05) this.audio.impact(e.mat, e.imp * 0.8, near.vol * 0.8, near.pan, true);
    }
    this.crashes.update(dt, realDt);
    this.police.update(dt, realDt);

    // ---- per-vehicle visuals & particles
    const camPos = this.camera.position;
    const tmp = new THREE.Vector3();
    const vel = new THREE.Vector3();
    for (const v of this.vehicles) {
      v.syncModel(dt);
      this._bottomOut(v, feel);
      if (v.pos.distanceToSquared(camPos) > 70 * 70) continue;
      vel.set(v.vx, 0, v.vz);
      // (at speed a puff is left behind at once, a grey blob sliding down the road under the auto)
      const puffs = 1 - 0.9 * THREE.MathUtils.smoothstep(Math.abs(v.speed), 8, 18);
      // (a pipe each side, Dr. D's: both, alike, each roll of the dice for the pair: the user, 12 Dec)
      const pipes = pipesOf(v);
      if (Math.random() < dt * puffs * (v === p ? (v.controls.throttle ? 12 : 4) : 3)) {
        for (const at of pipes) this.particles.exhaust(v.localToWorld(at, tmp), vel, v.controls.throttle && Math.abs(v.speed) < 12);
      }
      const back = v.nitroActive || v.model.pipeFlame ? new THREE.Vector3(-Math.sin(v.heading), 0.05, -Math.cos(v.heading)) : null;
      if (v.nitroActive && !v.crash) {
        // (before its hit, nitroIgnite.js, only a flicker of the jet between the pops)
        const lit = this._nitroLit(v);
        if (lit || Math.random() < 0.3) {
          const tongue = Math.random();
          for (const at of pipes) this.particles.nitroFlame(v.localToWorld(at, tmp), back, vel, lit ? 1 : 0.45, tongue);
        }
      }
      // Dr. D's pilot flames: green, licking off both pipes, longer the harder he drives
      if (v.model.pipeFlame && !v.crash && !v.absent && v.model.root.visible && !v.nitroActive) {
        const k = Math.min(1, Math.abs(v.speed) / 40) * 0.7 + (v.controls.throttle ? 0.3 : 0);
        if (Math.random() < dt * 30) {
          const halo = Math.random();
          for (const at of pipes) this.particles.pipeFlame(v.localToWorld(at, tmp), back, vel, k, v.model.pipeFlame, halo);
        }
      }
      if (WORLD_FX.uWet.value > 0.4 && Math.abs(v.speed) > 7 && Math.random() < dt * 40) {
        const side = Math.random() < 0.5 ? -1 : 1;
        v.localToWorld(tmp.set(0.52 * side, 0.12, -1.05), tmp);
        this.particles.spray(tmp, vel);
      }
      if (Math.abs(v.slip) > 0.15 && Math.abs(v.speed) > 10 && Math.random() < 0.6) {
        v.localToWorld(new THREE.Vector3(0.55 * Math.sign(v.slip), 0.1, -0.9), tmp);
        this.particles.dust(tmp, vel);
      }
      this._driftFx(v, dt, vel, tmp);
    }
    this.combat.update(dt, realDt); // (gunfire, rockets, wrecks burning: after every vehicle has moved)
    this.charms.update(dt, this.vehicles, this.camera);
    this._cityFires(dt);
    this.particles.update(dt);
    this.skids.update(this.time);
    this.throneCine.update(realDt); // (after every auto's own place: his wreck where the shot wants it)

    // ---- camera
    // (up to nitro's twice the top speed: the camera pulls back a little more and the blur builds)
    const speedRatio = THREE.MathUtils.clamp(Math.abs(p.speed) / PHYS.topSpeed, 0, PHYS.nitroTop / PHYS.topSpeed);
    if (this.state === 'countdown') {
      // sweep in from beside the grid to the chase view
      this.introT += dt / 3.0;
      const t = THREE.MathUtils.smootherstep(Math.min(1, this.introT), 0, 1);
      this.chase.update(dt, p, 0, false);
      const f = new THREE.Vector3(Math.sin(p.renderHeading), 0, Math.cos(p.renderHeading));
      const r = new THREE.Vector3(-f.z, 0, f.x);
      const k = this.width / this.height < 0.8 ? 1.7 : 1;
      const start = p.renderPos.clone().addScaledVector(f, 9 * k).addScaledVector(r, -3.5 * k).add(new THREE.Vector3(0, 1.3 * k, 0));
      const chasePos = this.camera.position.clone();
      this.camera.position.lerpVectors(start, chasePos, t);
      const look = p.renderPos.clone().add(new THREE.Vector3(0, 1.1, 0)).lerp(this.chase.look, t);
      this.camera.lookAt(look);
    } else if (race.busted && (this.state === 'busted' || this.state === 'results')) {
      // caught: up over the auto boxed in by the police, swaying gently from a spot with a clear view
      const view = (this.bustView ||= this._bustView());
      this.finishOrbit += realDt;
      const a = view.a + Math.sin(this.finishOrbit * 0.35) * 0.3;
      const rp = p.renderPos;
      const want = tmp.set(rp.x + Math.sin(a) * view.r, rp.y + view.h, rp.z + Math.cos(a) * view.r);
      this.camera.position.lerp(want, this.state === 'busted' && this.bustT < 1.2 ? 1 - Math.exp(-realDt * 3) : 1);
      this.camera.lookAt(rp.x, rp.y + 0.8, rp.z);
    } else if (this._finishGrid() && (this.state === 'finished' || this.state === 'results') && !race.timeUp) {
      // a finish grid: the field lining up on it, seen from in front of
      // it, up a little, drifting slowly across (the camera on the road, clear of
      // the banks; the player's auto driving in to its own place)
      this.finishOrbit += dt;
      const fr = (this._parkFr ||= {});
      const front = this.track.parkSpot(0, this.laps).s;
      this.track.frameAt(front + 7, fr);
      const sway = Math.sin(this.finishOrbit * 0.18) * 1.2;
      const want = tmp.set(fr.x + fr.rx * sway, fr.y + 2.5, fr.z + fr.rz * sway);
      this.camera.position.lerp(want, this.state === 'finished' ? 1 - Math.exp(-realDt * 2.5) : 1 - Math.exp(-realDt * 6));
      this.track.frameAt(front - 11, fr);
      const look = (this._parkLook ||= new THREE.Vector3(fr.x, fr.y + 0.9, fr.z));
      look.lerp(tmp.set(fr.x, fr.y + 0.9, fr.z), 1 - Math.exp(-realDt * 4));
      this.camera.lookAt(look);
    } else if (this.state === 'finished' || this.state === 'results') {
      this.finishOrbit += dt * 0.35;
      const a = p.renderHeading + Math.PI * 0.75 + this.finishOrbit;
      const rp = p.renderPos;
      this.camera.position.set(rp.x + Math.sin(a) * 7, rp.y + 2.4, rp.z + Math.cos(a) * 7);
      this.camera.lookAt(rp.x, rp.y + 1.0, rp.z);
    } else {
      this.chase.lookBack = this.state === 'race' && input.lookBack && !p.crash && !this.crashes.cine && !this.crashes.wreckCine.active;
      this.chase.setTail(this._tailgater(p), realDt);
      this.chase.update(realDt, p, speedRatio, p.nitroActive && this._nitroLit(p));
    }
    this.crashes.camera(realDt); // the takedown cut scene (or our own flip) takes over
    this.finishCine.camera(realDt); // (over the line: the roadside camera, and behind the results)
    this.throneCine.camera(realDt); // (the Doomsday fight's last shot)
    this.particles.setViewport(this.height * this.pixelRatio, this.camera.fov);
    this.pickups.focusS = p.proj.s;
    this.pickups.hideNear(this.camera);
    // (the weapons too: on a shuttle the way back's lie on the same road, and
    // from the way up they were drawn but couldn't be taken)
    this.weaponPickups.focusS = p.proj.s;
    this.weaponPickups.hideNear(this.camera);
    this.repairs.focusS = p.proj.s;
    this.repairs.hideNear(this.camera);
    this.gifts.focusS = p.proj.s;
    this.gifts.hideNear(this.camera);
    // nothing on the road ever vanishes just because it is coming past (or is the
    // star of a takedown): right at the lens it dissolves (LENS_FADE), and only
    // one the lens has ended up inside isn't drawn
    // (nor one that can't be seen: deep in the haze, or with buildings between, world/sight.js. An
    // auto is twenty-odd draw calls)
    const c = this.camera.position, W = this.world, hazed = W.fogCut() + 6, eye = this.camera.getWorldDirection((this._eyeDir ||= new THREE.Vector3()));
    const hid = (v, gap) => gap > 70 && !v.crash && ((v.renderPos.x - c.x) * eye.x + (v.renderPos.y - c.y) * eye.y + (v.renderPos.z - c.z) * eye.z > hazed || (v.renderPos.y - v.proj.y < 1 && !W.roadSeen(v.proj)));
    for (const v of this.vehicles) {
      if (v === p) continue;
      const gap = v.gapTo(c);
      v.model.root.visible = !v.absent && gap > 0.2 && !hid(v, gap);
      setLensInk(v.model, gap < 2.0);
    }
    for (const u of this.police.drawn) {
      const gap = u.gapTo(c);
      u.model.root.visible = !u.absent && gap > 0.2 && !hid(u, gap);
      setLensInk(u.model, gap < 2.0);
    }

    // ---- post effects
    const pp = this.post.params;
    const racing = this.state === 'race';
    const boost = racing && p.nitroActive && this._nitroLit(p) ? 1 : 0;
    // (the sense of speed, the user's pick, 2026-12-06: as the auto nears its top speed the lines come
    // in at the screen's edges and the blur grows; in a slipstream, more; on the nitro, the most)
    const fast = racing ? THREE.MathUtils.smoothstep(speedRatio, 0.75, 1.15) : 0;
    const draft = racing ? p.draft || 0 : 0;
    pp.speedBlur += (boost * 0.1 + (racing ? Math.max(0, speedRatio - 0.7) * 0.07 : 0) + draft * 0.03 - pp.speedBlur) * Math.min(1, realDt * 5);
    pp.speedLines += (Math.max(boost * 0.9, fast * 0.35, draft * 0.6) - pp.speedLines) * Math.min(1, realDt * 6);
    pp.aberration = Math.max(pp.speedBlur * 0.08, pp.aberration - realDt * 0.06);
    pp.flash = Math.max(0, pp.flash - realDt * 1.6);
    // under an underpass's roof: the light drops and the headlight comes on
    const cam = this.camera.position;
    const tp = (this._camProj ||= { index: 0, s: 0, d: 0, y: 0 });
    this.track.project(cam.x, cam.z, p.proj.index, tp, cam.y);
    const under = !!this.track.roofed?.[tp.index] && cam.y < tp.y + 4.6 && Math.abs(tp.d) < this.track.hwAt(tp.index) + 1;
    // (a long tunnel, layout.tunnels: the daylight reaches in some way from
    // each portal, so it goes by how deep in the camera is; an underpass in
    // town is dark straight away)
    const deep = under && this.track.layout.tunnels ? THREE.MathUtils.smoothstep(this._roofDepth(tp.index), 4, 40) : under ? 1 : 0;
    this.tunnelK = (this.tunnelK || 0) + (deep - (this.tunnelK || 0)) * Math.min(1, realDt * 4);
    // the eye (the camera) adapting: slow into the dark (the mouth's black
    // hole for a moment), quick back out of it; still dark-adapted as the exit
    // comes near, the daylight in it and beyond blows out white, then clears
    // to the sky and the snow
    {
      const A = this.eyeAdapt || 0;
      this.eyeAdapt = A + (this.tunnelK - A) * Math.min(1, realDt * (this.tunnelK > A ? 0.9 : 1.1));
      const glare = this.track.layout.tunnels ? Math.max(0, this.eyeAdapt - this.tunnelK) : 0;
      const gloom = Math.max(0, this.tunnelK - this.eyeAdapt);
      if (this.exposureBase !== undefined) pp.exposure = this.exposureBase * (this.track.layout.tunnels ? 1 + 1.25 * glare - 0.35 * gloom : 1 - 0.2 * this.tunnelK);
      if (this.bloomBase !== undefined) pp.bloomStrength = this.bloomBase * (1 + 1.6 * glare);
    }
    if (this.headlight) this.headlight.intensity = Math.max(this.headBase || 0, 34 * this.tunnelK);
    this.audio.setTunnel(this.tunnelK);
    this.world.setTunnelLight(this.tunnelK);
    this.world.airFx?.setDark(this.tunnelK);
    // the headlight's beam on the road ahead (at night, and in an underpass)
    const beam = (this.world.preset?.beam ?? 0) + this.tunnelK * 2.4;
    this.beam.update(p, this.track, this.state === 'results' ? 0 : beam);
    // (and in the dust ahead of it: fx/AirDust.js)
    const nose = (p.circleOffset ?? 0.75) + (p.radius ?? 0.65);
    const sn = Math.sin(p.renderHeading), cs = Math.cos(p.renderHeading);
    this.world.airFx?.setBeam(p.renderPos.x + sn * nose, p.renderPos.y + 0.72, p.renderPos.z + cs * nose, p.renderHeading, this.state === 'results' || p.crash || p.sc ? 0 : Math.min(1, beam / 3));
    this.cornerGuide.update(realDt, p, this.track, this.racing, {
      on: this.guideArrows && (this.state === 'race' || this.state === 'countdown') && this.crashes?.cine == null,
      top: PHYS.topSpeed * (p.stats?.topSpeed ?? 1),
      gain: beam > 0.5 ? 0.85 : 1.15, // (dimmer after dark, or it would glow)
    });
    this.speedRing.update(realDt, Math.abs(p.speed) / (PHYS.nitroTop * 0.92), p.nitroActive);
    this.speedRing.mesh.visible = (this.state === 'race' || this.state === 'countdown') && !p.crash;
    this.crashes.afterPost();

    // ---- audio
    this.audio.updatePlayer(realDt, Math.abs(p.speed), p.controls.throttle, p.nitroActive, this.state === 'countdown', p.air && !p.crash, engineOf(p.livery));
    this.audio.setNitro(p.nitroActive && this._nitroLit(p)); // (its roar from the hit on: the pops before it are their own)
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.vehicles
      .filter((v) => v !== p && !v.absent)
      .map((v) => ({ v, d: v.pos.distanceTo(camPos) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .forEach(({ v, d }, k) => {
        const dir = tmp.subVectors(v.pos, camPos).normalize();
        const rpm = 0.2 + Math.min(0.8, Math.abs(v.speed) / 34);
        this.audio.updateAI(k, rpm, v.controls.throttle ? 1 : 0.3, Math.max(0, 1 - d / 45), dir.dot(right), engineOf(v.livery));
      });

    // ---- world + HUD
    // (online the signals keep to the race's clock, the server's: every racer sees the same light)
    if (this.net && this.state !== 'countdown' && this.world.signals) this.world.signals.clock = race.time - dt;
    this.world.update(dt, this.camera, p.renderPos, realDt); // (a slow-motion shot's lightning keeps to the wall's clock: fx/Lightning.js)
    if (this.state !== 'results') {
      this.hud.update(realDt, { race, camera: this.camera, input, width: this.width, height: this.height, standings: race.standings, combat: this.combat });
    }

    // ---- finish handling
    if (this.state === 'race' && p.finished) {
      this.guide.close();
      this.state = 'finished';
      this.finishTimer = 0;
      const pos = race.standings.indexOf(p) + 1;
      const fight = race.boss; // (the Doomsday fight's: won, or the world fell)
      if (fight) this.hud.countdown(fight.won ? '1ST · DR. D DEFEATED' : 'THE WORLD FELL', !!fight.won, fight.won ? '' : 'wreck');
      else this.hud.countdown(pos === 1 ? 'WINNER!' : `${pos}${ordinal(pos).toUpperCase()}!`, pos === 1);
      this.audio.fanfare(fight ? !!fight.won : pos <= 3);
      // the auto drifts to a stop by itself, a camera by the road (FinishCine: the user's
      // call, 2026-12-06, every race's end); until it can (still in the air from a jump over
      // the line) an autopilot has the wheel, as it does on its cool-down lap if it never can
      // (the Doomsday fight won: the hero shot instead, from the ground to the front three-quarter)
      if (this.finishCine.start({ hero: !!fight?.won })) this.autopilot = null; // (a debug autopilot too: it would think the stopped auto stuck)
      else {
        this.autopilot = new AIDriver(p, this.track, this.racing, Math.random, 'easy');
        this.autopilot.laps = this.laps;
      }
      this._saveBests();
      if (this.net) this.mp.finish(this.net.id, p.finishTime, p.bestLap);
    }
    if (this.state === 'finished') {
      this.finishTimer += dt;
      // (landed after a jump over the line, soon enough: the drift to a stop after all)
      if (this.autopilot && this.finishTimer < 1.2 && !this.finishCine.active && this.finishCine.start({ hero: !!race.boss?.won })) this.autopilot = null;
      // a moment to see the WINNER / 4TH! pop, then the leaderboard. With a
      // finish grid (single player): first the field lining up on it as it
      // started, the player's auto driving in to its own place (AIDriver._park),
      // the leaderboard once it's parked and the rest are in (or have had their time)
      if (this._finishGrid() && !this.net && !race.timeUp) {
        const parked = (v) => v.hazard && v.finished;
        const rest = this.vehicles.every((v) => v === p || parked(v));
        if ((parked(p) && (rest || this.finishTimer > 12)) || this.finishTimer > 16) this._showResults();
      } else if (this.finishCine.active ? this.finishCine.ready : this.finishTimer > 1.5) this._showResults();
    }
    // caught: a moment to see it, then the results (online: back to the start line, racing on)
    if (this.state === 'busted' && (this.bustT += realDt) > (this.net ? BUST_VIEW_NET : 2.8)) {
      if (this.net) this._backToStart();
      else this._showResults();
    }
    // wrecked: the same, with the auto burning on its roof (single player: once its slow-motion shot is over)
    if (this.state === 'wrecked' && (this.wreckT += realDt) > WRECK_VIEW && !this.crashes.wreckCine.active) {
      if (this.net) this._backToStart('wreck');
      else this._showResults();
    }
    // online, the leaderboard fills in as friends cross the line
    if (this.net && this.state === 'results' && (this.net.tableT = (this.net.tableT || 0) + dt) > 0.5) {
      this.net.tableT = 0;
      this._renderNetResults();
    }
    if (this.net && this.state === 'results') this._nextTick(realDt);
  }

  /**
   * Play Online, the results: NEXT RACE counts down. With the others still
   * racing, this player's own look at the results (held while an upgrade is
   * offered), then on to the next race (_toNextRace); with the race over, the
   * room's own clock to its next race, which takes everyone in it from here.
   */
  _nextTick(dt) {
    const net = this.net;
    const next = net?.next;
    const room = this.mp?.room;
    if (!next || !room?.public) return;
    let secs;
    if (room.phase === 'lobby') secs = ((room.startAt || room.deadline || 0) - this.mp.serverNow()) / 1000;
    else {
      if ($('upPop').classList.contains('hidden')) next.left -= dt;
      if (next.left <= 0) {
        net.next = null;
        return this._toNextRace(true);
      }
      secs = next.left;
    }
    const n = Math.max(0, Math.min(99, Math.ceil(secs)));
    if (n === next.shown) return;
    next.shown = n;
    const b = $('mpRoomBtn');
    b.replaceChildren('NEXT RACE');
    if (n > 0) {
      const s = document.createElement('span');
      s.className = 'nr-in';
      s.textContent = String(n);
      b.append(s);
    }
  }

  /**
   * Props knocked down this frame (world/solids.js): a copy falls over
   * (Wreckage), bits fly off it by what it was made of, a lamp goes out in
   * a shower of sparks, and it sounds like what it was. Autos this browser
   * doesn't drive (a friend's, a tumbling wreck) knock things down too.
   */
  _smashes() {
    const solids = this.world.solids;
    if (!solids) return;
    for (const v of this.vehicles) if ((v.remote && !v.absent) || v.crash) solids.touch(v, v.speedAbs);
    for (const u of this.police.drawn) if (u.ghost && !u.absent) solids.touch(u, u.speedAbs); // (and friends' police)
    const p = this.player;
    const feel = this.state === 'race' && !this.netMenu;
    for (const ev of solids.drain()) {
      const br = ev.br;
      const leaves = br.mat === 'plant'; // (a hedge goes down in leaves: nothing of it rolls about)
      if (!leaves) this.wreckage.spawn(br, ev.vx, ev.vz, ev.speed, this.track);
      const at = new THREE.Vector3(br.x, br.y + 0.7, br.z);
      const vel = new THREE.Vector3(ev.vx, 0, ev.vz);
      const amount = this.lite ? 0.5 : 1;
      const n = (k) => Math.max(1, Math.round(k * amount));
      const colors = br.colors?.length ? br.colors : [new THREE.Color('#888888')];
      const debris = this.crashes.debris;
      if (leaves) debris.scatter(this.track, 'chunk', at, vel, n(20), colors, { spread: 3, up: 3.2, size: 1.1 });
      else if (br.mat === 'glass') {
        debris.scatter(this.track, 'glass', at.setY(br.y + 1.2), vel, n(46), [new THREE.Color(0.85, 1.05, 1.25).multiplyScalar(1.5)], { spread: 4, up: 3.5, size: 1.4 });
        debris.scatter(this.track, 'chunk', at, vel, n(8), colors, { spread: 2.5, up: 3 });
      } else if (br.mat === 'wood') {
        debris.scatter(this.track, 'chunk', at, vel, n(14), colors, { spread: 3, up: 4, size: 1.6 });
        if (br.fruit) debris.scatter(this.track, 'chunk', at.setY(br.y + 1.1), vel, n(26), br.fruit, { spread: 3.5, up: 4.5, size: 1.5, along: 1 });
      } else if (br.mat === 'plastic') {
        debris.scatter(this.track, 'panel', at, vel, n(12), colors, { spread: 3, up: 4, size: 1.8 });
        if (br.water) this.particles.spray(at, vel);
      } else {
        debris.scatter(this.track, 'panel', at, vel, n(br.kind === 'chevron' ? 6 : 10), colors, { spread: 2.5, up: 3, size: 1.3 });
        this.particles.sparks(at, n(14));
      }
      this.particles.dustCloud(new THREE.Vector3(br.x, br.y + 0.1, br.z), n(br.mass > 0.2 ? 10 : leaves ? 2 : 5), 0.5);
      // a lamp shorting out: sparks pour from its head as it goes dark
      if (br.lamp && solids.glows && br.glows.length) {
        const g = solids.glows.geometry.attributes.position;
        for (const k of br.glows) this.particles.sparks(new THREE.Vector3(g.getX(k), g.getY(k), g.getZ(k)), n(22));
      }
      const near = ev.v === p ? { vol: 1, pan: 0 } : this.crashes._near(at);
      if (near.vol > 0.04) this.audio.smash(br.mat, ev.speed, near.vol, near.pan, br.lamp);
      if (ev.v !== p) continue;
      this.police.smash(br); // smashing up the street: heat
      this.chase.addShake(Math.min(0.7, 0.15 + br.mass * 1.4));
      if (feel) this.haptics.pulse(Math.min(1, 0.3 + br.mass * 1.6), Math.min(1, 0.5 + br.mass), 110 + br.mass * 300);
    }
  }

  /**
   * 0..1: how close the nearest vehicle is right on our bumper (a jeep
   * counts for more than an auto: it stands taller). What the camera rises
   * over.
   */
  _tailgater(p) {
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    let k = 0;
    for (const v of this.police.traffic) {
      if (v === p || v.absent || v.crash || Math.abs(v.pos.y - p.pos.y) > 2.5) continue;
      const dx = p.pos.x - v.pos.x;
      const dz = p.pos.z - v.pos.z;
      const behind = dx * fx + dz * fz;
      if (behind < 0 || behind > 11 || Math.abs(dx * fz - dz * fx) > 2.2) continue;
      k = Math.max(k, THREE.MathUtils.smoothstep(11 - behind, 0, 5) * (v.kind === 'jeep' ? 1 : 0.55));
    }
    return k;
  }

  /** A rival (CPU or friend) honking: heard nearby, panned, and spelled out. */
  /** 0..1: how hard an auto is drifting (0 when it isn't). */
  _slide(v) {
    if (v.crash || v.speedAbs < 5) return 0;
    const drift = v.driftAmt < 0.3 ? 0 : THREE.MathUtils.clamp((Math.abs(v.driftAngle) - 0.08) / 0.35, 0, 1) * v.driftAmt;
    // (knocked round by a hit, or spun off a wall, and sliding on sideways without a drift held:
    // the user's drift clip, a car smoking and screeching as it slides: its tyres as hard)
    if (v.air || v.speedAbs < SIDESLIP.speed) return drift;
    const beta = Math.atan2(v.vx, v.vz) - v.heading;
    const side = THREE.MathUtils.clamp((Math.abs(Math.sin(beta)) - SIDESLIP.from) / SIDESLIP.span, 0, 1);
    return Math.max(drift, side);
  }

  /** The side of `v` that `at` is on: 1 its right, -1 its left. */
  _sideOf(v, at) {
    if (!at) return 0;
    const dx = at.x - v.pos.x;
    const dz = at.z - v.pos.z;
    return dx * -Math.cos(v.heading) + dz * Math.sin(v.heading) >= 0 ? 1 : -1;
  }

  /** Whether `v`'s nitro has had its hit yet (nitroIgnite.js): the pops before it are their own thing. */
  _nitroLit(v) {
    const I = v.ign && IGNITIONS[v.ign.name];
    return !I || v.ign.t >= I.kick;
  }

  /**
   * Nitro lighting and backfires, for every auto near enough to see or hear
   * (vehicles/nitroIgnite.js): each pop a gout of flame out of the pipe and a bang, its hit
   * a blue-white burst, the bang and a shove; ours felt through the camera and the pad
   * too. Friends' autos online have no physics here: their nitro lights the same way, the
   * way of it picked here. Off the throttle at speed, and as the nitro runs out or is let
   * go, a pop or two (liftPops).
   */
  _nitroFx(dt) {
    const p = this.player;
    const racing = this.state === 'race' || this.state === 'finished';
    for (const v of this.vehicles) {
      const on = v.nitroActive && !v.crash && !v.absent;
      if (v.remote) {
        if (on && !v.ignOn) v.ign = { name: pickIgnition(), t: 0 };
        if (on && v.ign) v.ign.t += dt;
      }
      if (on && v.ign) {
        if (!v.ignOn) {
          v.ignSeen = -1;
          const I = IGNITIONS[v.ign.name];
          if (I?.hiss) {
            const near = v === p ? { vol: 1, pan: 0 } : this.crashes._near(v.pos);
            this.audio.nitroHiss(Math.max(0.08, I.kick - v.ign.t), near.vol * (v === p ? 1 : 0.7), near.pan);
          }
        }
        for (const e of ignitionEvents(v.ign.name, v.ignSeen, v.ign.t)) this._ignite(v, e);
        v.ignSeen = v.ign.t;
      } else if (!on && v.ignOn && racing) {
        // (let go, or run dry: a pop or two as it goes off)
        v.popQ = [this.time + 0.04, this.time + 0.16 + Math.random() * 0.1];
      }
      v.ignOn = on;
      // off the throttle at speed: it cracks and spits (not every time)
      const thr = v.controls.throttle > 0;
      if (racing && !on && v.lastThr && !thr && !v.remote && (v === p || v.pos.distanceToSquared(this.camera.position) < 35 * 35) && this.time > (v.popCool || 0)) {
        const at = liftPops(Math.abs(v.speed) / (PHYS.topSpeed * (v.stats?.topSpeed || 1)));
        if (at.length) {
          v.popQ = at.map((t) => this.time + t);
          v.popCool = this.time + (v === p ? 1.2 : 3);
        }
      }
      v.lastThr = thr;
      if (v.popQ?.length && v.popQ[0] <= this.time) {
        v.popQ.shift();
        if (!v.crash && Math.abs(v.speed) > 6) this._ignite(v, { kind: 'pop', i: 0, of: 1, lift: true });
      }
    }
  }

  /**
   * One pop (or nitro's hit, e.kind 'kick') out of `v`'s exhaust: the flame, the bang, and on ours
   * the kick of it. Out of every pipe at once, alike (Dr. D's two: the user, 12 Dec, saw the
   * kick and the pops out of one, the jet out of both); one bang for them all.
   */
  _ignite(v, e) {
    const p = this.player;
    const ours = v === p;
    const near = ours ? { vol: 1, pan: 0, d: 0 } : this.crashes._near(v.pos);
    if (near.vol < 0.05 || !v.model?.exhaustPos) return;
    const at = new THREE.Vector3();
    const back = new THREE.Vector3(-Math.sin(v.heading), 0.05, -Math.cos(v.heading));
    const vel = new THREE.Vector3(v.vx, 0, v.vz);
    const flame = (k, blue = false) => {
      for (const pipe of pipesOf(v)) this.particles.backfire(v.localToWorld(pipe, at), back, vel, k, blue);
    };
    if (e.kind === 'kick') {
      flame(1.5, true);
      this.audio.nitroKick(near.vol * (ours ? 1 : OTHERS_BANG), near.pan); // (a pack lighting up: not every bang as loud as ours)
      if (!ours) return;
      this.chase.hitSurge(1);
      this.haptics.pulse(0.5, 0.75, 180); // (then a buzz while it burns)
      const pp = this.post.params;
      pp.aberration = Math.max(pp.aberration, 0.025);
      pp.flashColor.setRGB(0.65, 0.82, 1);
      pp.flash = Math.max(pp.flash, 0.1);
      return;
    }
    // (a run of pops builds: each a little bigger than the last; one off the throttle, smaller)
    const k = e.lift ? 0.55 + Math.random() * 0.25 : 0.75 + (0.35 * e.i) / Math.max(1, e.of - 1);
    flame(k);
    this.audio.backfire(k, near.vol * (ours ? 1 : OTHERS_BANG), near.pan);
    if (!ours) return;
    this.chase.wiggle(e.lift ? 0.12 : 0.3 * k, 0, -0.5);
    this.haptics.pulse(0.2 * k, 0.45 * k, 60);
  }

  /**
   * The jump shot (the user's pick J1, 9 Dec 2026): a real jump (JUMP_SHOT) and
   * the camera sinks to the road behind the auto and looks up at it flying
   * (ChaseCamera.jumpShot), rising back after the landing. Once in 20 s at most;
   * never in the countdown, the finish or a cut scene. A big one plays at 0.7×
   * (single player only: online the others race on).
   */
  _jumpShot() {
    const p = this.player;
    const js = (this.jumpShotSt ||= { on: false, slow: false, next: 0 });
    const blocked = this.state !== 'race' || p.finished || p.crash || this.crashes.cine || this.crashes.wreckCine.active || this.finishCine.active;
    if (js.on && (!p.air || blocked)) js.on = js.slow = false;
    if (blocked && this.chase.jumpOn) this.chase.landShotOff();
    // the camera low behind the auto: never under the road where it is (a crest falls away
    // from under the auto, so the road behind it stands higher than the road under it)
    if (this.chase.jumpK > 0 || this.chase.jumpOn) {
      const fx = Math.sin(p.heading);
      const fz = Math.cos(p.heading);
      const pr = this.track.project(p.pos.x - fx * 4.5, p.pos.z - fz * 4.5, p.proj.index ?? 0, (this._jsProj ||= {}));
      this.chase.jumpFloor = Math.max(p.groundY, this.track.frameAt(pr.s, (this._jsFrame ||= {})).y);
    }
    // in the air the camera follows as ever (the user, 9 Dec 2026, of the J1 shot that sank it
    // to the road as the auto flew: not liked, and it went off coming up out of an underpass);
    // over a big drop, single player, only the slow motion
    if (js.on || !p.air || blocked || this.time < js.next || p.airTime < 0.06) return;
    const G = PHYS.gravity;
    const h = Math.max(0, p.pos.y - p.groundY);
    const vy = p.vy || 0;
    const left = (vy + Math.sqrt(vy * vy + 2 * G * h)) / G; // s to the road
    const drop = h + Math.max(0, vy) ** 2 / (2 * G);
    const air = p.airTime + left;
    if (left < JUMP_SHOT.left || (air < JUMP_SHOT.air && drop < JUMP_SHOT.drop)) return;
    js.on = true;
    js.slow = !this.net && (air >= JUMP_SHOT.slowAir || drop >= JUMP_SHOT.slowDrop);
    js.next = this.time + JUMP_SHOT.every;
  }

  /**
   * Our auto down on the road, imp m/s into it after air s in the air: after a real drop
   * the camera sinks to the road behind it, as if the hit took it down too, and rises back
   * (LAND_SHOT; ChaseCamera.landShot). Not off a crest's hop, nor in a slow-motion shot.
   */
  _landShot(imp, air) {
    const p = this.player;
    if (this.state !== 'race' || p.finished || p.crash || this.crashes.cine || this.crashes.wreckCine.active || this.finishCine.active) return;
    if (imp < LAND_SHOT.imp || air < LAND_SHOT.air || this.time < (this.landShotNext || 0)) return;
    this.landShotNext = this.time + LAND_SHOT.every;
    this.chase.landShot(0.6 + 0.4 * Math.min(1, (imp - LAND_SHOT.imp) / (LAND_SHOT.full - LAND_SHOT.imp)));
  }

  /** The stunt chain grew, paid or was lost (race/StuntChain.js; a paid one's coins come through the rewards). */
  _chain(e) {
    this.pointsHud.chainEvent(e);
    if (e.type === 'link' && e.n >= CHAIN.show) this.audio.chainUp(e.n);
    else if (e.type === 'lost' && e.n >= CHAIN.min) this.audio.chainLost();
    if (e.type === 'link' && e.n >= 5) this.haptics.pulse(0.12, 0.3, 60);
  }

  /** Whether the arrows into the corners lie on the road in this race (fx/CornerGuide.js); ?guides=on|off for tests. */
  _applyGuide() {
    this.guideArrows = guideOn(this.params.get('guides'), {
      races: this.profile.races,
      difficulty: this.settings.difficulty,
      online: !!this.net,
      event: !!this.track?.layout?.event,
    });
  }

  /**
   * The player's tank filled by driving (race/NitroEarn.js): N₂O glows a moment;
   * a near miss, which pays no coins, gets a line in the feed of its own.
   */
  _nitroGain(kind, label, amount) {
    // (these two are links of the stunt chain as well: race/StuntChain.js; the rest reach it through the rewards)
    if (this.state === 'race' && (kind === 'miss' || (kind === 'slip' && amount >= CHAIN.slip))) this.rewards?.chain.link(kind);
    const btn = $('nitroBtn');
    btn.classList.remove('gain');
    void btn.offsetWidth;
    btn.classList.add('gain');
    if (kind === 'miss') this.pointsHud?.nitro?.(label, amount);
    if (kind === 'miss' && !this.net) this.guide.say('near');
  }

  /** The key or button for an action, as the guide names it: { key: 'SPACE' | 'N₂O' | 'X'…, tap: a touch screen } (the coach card's keys). */
  /** Rani's or Ustaad's talk `key`; prey: its rival is in place, for the talk to point at (race/Lessons.js). */
  _talk(key, prey = false) {
    return this.guide.say(key, { prey });
  }

  /**
   * Every frame of a single-player race: the talks a rival gets into place for
   * first (race/Lessons.js; the user's ask of 10 Dec: "1 auto should purposely
   * come in front of me so rani can tell me to use nitro and hit him"). The
   * nitro talk once the tank's full; a weapon's from as the player nears its
   * station, then once it's taken. Each comes when its rival is in place, or
   * STAGE_WAIT s on without one; never if the nitro or the weapon has gone
   * meanwhile.
   */
  _talkTick() {
    const p = this.player;
    const L = this.lessons;
    const g = this.guide;
    if (g.talking || p.finished || p.crash) return;
    if (p.nitro >= 0.999 && g.due('nitro') && !L.stage('nitro') && !L.now) this._talk('nitro'); // (no rival anywhere near: the talk alone)
    if (!L.now) {
      const it = this._nextWeapon(PRE_REACH);
      if (it && g.due(talkFor(it.kind))) L.stage(talkFor(it.kind), { now: false, item: it });
    }
    const n = L.now;
    if (n?.phase !== 'stage' || n.wait === null) return;
    const w = p.arms?.weapon;
    const still = n.key === 'nitro' ? p.nitro > 0.9 : !!w && w !== 'mg' && talkFor(w) === n.key;
    if (!still) return L.end();
    const ready = L.ready;
    if ((ready || n.wait > STAGE_WAIT) && g.can(n.key)) this._talk(n.key, ready);
    else if (n.wait > STAGE_WAIT + 20) L.end(); // (no word for it after all: the rival goes back to racing)
  }

  /** A weapon taken: Ustaad's talk for it, once a rival is in place for it (lined up already as the player came to the station, mostly). */
  _weaponTalk(kind) {
    const key = talkFor(kind);
    const L = this.lessons;
    if (this.guide.done(key)) return;
    // (a weapon just taken: its talk, over whatever a rival was doing for the last one, or lined up for another station's)
    if (L.now && L.now.key !== key) L.end();
    if (!this.guide.due(key)) return;
    if (!L.stage(key) && !L.now && this.guide.can(key)) this._talk(key);
  }

  /** The nearest weapon station still holding one, within `reach` m ahead of the player along the road. */
  _nextWeapon(reach) {
    const p = this.player;
    const len = this.track?.length || 0;
    let best = null;
    let bestA = reach;
    for (const it of this.weaponPickups?.items || []) {
      if (!it.active) continue;
      const a = len ? (((it.s - p.proj.s) % len) + len) % len : it.s - p.proj.s;
      if (a > 6 && a < bestA) {
        bestA = a;
        best = it;
      }
    }
    return best;
  }

  /** The controls card is over a new player's first race (ui/coach.js). */
  _coachUp() {
    const el = $('coach');
    return !!el && !el.classList.contains('hidden') && !el.classList.contains('out');
  }

  /**
   * Rani's tour is still to come (ui/tour.js): a new player's first few races, and a player
   * back for another visit, on the home before this visit's first race (the user's ask of
   * 10 Dec 2026: "make Rani show up for old users too"). Single player, not for the tests.
   */
  _tourDue() {
    const pr = this.profile;
    if (this.tour.done || !this.booted || this.net || this.autopilot || this.params.get('guide') === 'off' || this.pendingRoom || this.instantRoom || this.crewLink || pr.races < 1) return false;
    return pr.races <= TOUR_UNTIL || !this.racedThisVisit;
  }

  /**
   * The player's own name, for Rani's hello: their Google account's first name when
   * they're signed in, or their CrazyGames username there; never the name they race
   * under online (the user's rule). '' if there's none.
   */
  _ownName() {
    const p = this.accounts?.signedIn ? this.accounts.player : null;
    const n = String(p?.givenName || p?.name || this.cgUser || '').trim();
    return n.length > 24 ? `${n.slice(0, 23)}…` : n;
  }

  /**
   * Every frame. Rani's tour, when it's due, once the results (after the first race)
   * or the home have been quiet a moment; then, last of all on the results of a win,
   * her word for it (the user's ask: after the upgrade pop-up and the sign-in box).
   */
  _tourTick(dt) {
    const t = this.tour;
    if (!t.active && (this.state === 'results' || this.state === 'menu')) {
      const results = this.state === 'results';
      const quiet = results ? this._resultsQuiet() && !this.guide.talking : t.screens.home() && !this.guide.talking;
      this.quietT = quiet ? (this.quietT || 0) + dt : 0;
      if (this.quietT > 1 && this._tourDue() && (!results || !this.net)) {
        // (her hello: welcome back, before this visit's first race; after a new player's first
        // race, that; after a later one this visit, just who she is)
        const back = !this.racedThisVisit;
        const again = !back && this.profile.races > 1;
        t.start({ from: results ? 'results' : 'home', won: results && this.resultPos === 1, back, again, newLook: !store('firstGo') });
        this.winNote = false; // (her hello says it)
      } else if (results && this.quietT > 0.12 && this.winNote && !this._tourDue()) {
        this.winNote = false;
        this.guide.cheer(undefined, this.winLines); // (the big panel: a win is a big thing, the user's call)
      }
    } else if (!t.active) this.quietT = 0;
    t.update(dt);
  }

  /**
   * Every frame: an upright phone's tab bar (ui/tabBar.js), on over the home, the garage,
   * Online's first screen and the missions, ranks and settings pop-ups, that section's tab
   * lit. Not in a room or a search (Leave / Cancel take the player out of those).
   */
  _tabBarTick() {
    if (!this.tabBar) return;
    const st = this.state;
    const free = !this.mp?.inRoom && !this.mp?.isPublic;
    const show = this.booted && (st === 'menu' || ((st === 'garage' || st === 'lobby') && free));
    const up = (id) => !!$(id) && !$(id).classList.contains('hidden');
    const on = st === 'garage' ? 'navGarage' : st === 'lobby' ? 'mpBtn' : this.settingsUI.isOpen ? 'settingsBtn' : up('ranksPop') ? 'navRanks' : up('crewPop') ? 'navCrew' : up('chalPop') ? 'chalChip' : 'navRace';
    // (not for the "new update" card: it has no backdrop, it sits up top, and under the home's
    // layer the bar was gone while it showed, the user, 10 Dec)
    const under = !!document.querySelector('dialog[open]') || ['daily', 'upPop', 'bookPop', 'setup'].some(up);
    this.tabBar.update(show, on, under);
  }

  /** A tab from another section: out of it first, as its Back or CLOSE would (the tab's own handler opens the next). */
  _tabLeave() {
    if (this.settingsUI.isOpen) this.settingsUI.close();
    if (!$('chalPop').classList.contains('hidden')) this._closeChallenges();
    if (!$('ranksPop').classList.contains('hidden')) this.ranksUI.close();
    if (this.crewUI?.shown) this.crewUI.close();
    if (this.state === 'garage' || this.state === 'lobby') this.enterMenu();
  }

  /** Nothing over the screen: no pop-up, box, sheet, dialog, card or Rani's note. */
  _quiet() {
    if (document.querySelector('dialog[open]') || this.settingsUI.isOpen || this.news?.visible || this.newsTimer || this.guide.noteEl) return false;
    return ['daily', 'chalPop', 'upPop', 'ranksPop', 'crewPop', 'bookPop', 'setup'].every((id) => !$(id) || $(id).classList.contains('hidden'));
  }

  /** The results with their coins counted, the pop-ups after them done with, nothing else over them. */
  _resultsQuiet() {
    return this.state === 'results' && !!this.offerDone && this.offerDone === this.rewardAnim && this._quiet();
  }

  /** Where vehicle `v` is on the screen, a rect round its body (null: behind the camera, or off the screen). */
  _screenRect(v) {
    if (!v?.pos || !this.camera) return null;
    const W = innerWidth;
    const H = innerHeight;
    const p = (this._srV ||= new THREE.Vector3());
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const side of [-1.1, 1.1]) {
      for (const along of [-1.6, 1.6]) {
        for (const up of [0, 2]) {
          // (its corners: side across it, along it, up from the road)
          p.set(v.pos.x - side * fz + along * fx, v.pos.y + up, v.pos.z + side * fx + along * fz).project(this.camera);
          if (p.z > 1) return null;
          x0 = Math.min(x0, ((p.x + 1) / 2) * W);
          x1 = Math.max(x1, ((p.x + 1) / 2) * W);
          y0 = Math.min(y0, ((1 - p.y) / 2) * H);
          y1 = Math.max(y1, ((1 - p.y) / 2) * H);
        }
      }
    }
    if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return null;
    // (far off it's a speck: lit up at least a thumb's width round)
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const w = Math.max(56, x1 - x0);
    const h = Math.max(44, y1 - y0);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  _guideKey(action) {
    const kind = this._coachKind();
    const key = COACH_KEYS[kind]?.find(([, what]) => what.startsWith(action))?.[0] || action.toUpperCase();
    return { key, tap: ['touch', 'auto', 'tilt'].includes(kind) };
  }

  /** The language Rani and Ustaad talk in: Settings → Language, else the player's state's (progress/talkLang.js). */
  _talkLang() {
    let zone = '';
    try {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      /* (none) */
    }
    return talkLang(this.settings?.talk || 'auto', { place: this.talkPlace, langs: navigator.languages || [navigator.language], zone });
  }

  /**
   * Something going past close and fast, either way (an overtake, a rival or the police
   * coming by): the rush of air of it (audio.passBy), on the side it went by.
   */
  _passBys(traffic) {
    const p = this.player;
    if (this.state !== 'race' || p.crash || p.air) return;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    for (const o of traffic) {
      if (o === p || o.absent || o.crash) continue;
      const dx = o.pos.x - p.pos.x;
      const dz = o.pos.z - p.pos.z;
      if (Math.abs(o.pos.y - p.pos.y) > 2.5 || dx * dx + dz * dz > 400) {
        o.pbAlong = undefined;
        continue;
      }
      const along = dx * fx + dz * fz;
      const lat = dx * -fz + dz * fx;
      const was = o.pbAlong;
      o.pbAlong = along;
      if (was === undefined || Math.sign(was) === Math.sign(along) || Math.abs(lat) > PASS.lat) continue;
      const rel = Math.hypot(o.vx - p.vx, o.vz - p.vz);
      if (rel < PASS.rel || this.time < (o.pbCool || 0)) continue;
      o.pbCool = this.time + 1;
      const k = Math.min(1, (rel - PASS.rel) / 18 + 0.25) * (1 - (0.5 * Math.abs(lat)) / PASS.lat);
      this.audio.passBy(k, Math.sign(lat) * 0.75); // (lat: + on our right)
    }
  }

  /**
   * An auto's springs used up on a hard landing (Vehicle.springs): its frame
   * hits the road at that end, a clang of the tin body and sparks off the
   * tarmac; ours, felt through the controller too (the camera has the landing's shake already).
   */
  _bottomOut(v, feel) {
    const events = v.springs.drain();
    if (events.length) v.model.root.updateMatrixWorld(); // (where syncModel just put it, not last frame)
    for (const e of events) {
      if (e.kind !== 'bottom' || e.speed < BOTTOM_OUT || v.crash) continue;
      const ours = v === this.player;
      const at = v.localToWorld(e.end === 'front' ? FRAME_FRONT : FRAME_REAR, new THREE.Vector3());
      const near = ours ? { vol: 1, pan: 0 } : this.crashes._near(at);
      if (near.vol < 0.05) continue;
      this.particles.sparks(at, Math.min(18, Math.round(3 + e.speed * 1.3)));
      this.audio.impact('concrete', Math.min(14, e.speed * 1.4), near.vol * 0.8, near.pan);
      if (ours && feel) this.haptics.pulse(Math.min(1, 0.3 + e.speed / 12), 0.7, Math.min(220, 80 + e.speed * 12));
    }
  }

  /** A drifting auto: dust and smoke off its rear tyres, and tyre marks on the road. */
  _driftFx(v, dt, vel, tmp) {
    const k = this._slide(v);
    const keys = (v.skidKeys ||= [{}, {}]);
    if (!k) {
      if (v.skidding) {
        for (const key of keys) this.skids.lift(key);
        v.skidding = false;
      }
      return;
    }
    v.skidding = true;
    const w = v.model.rearWheels[0].position;
    const lx = Math.abs(w.x);
    const lz = w.z;
    const h = v.renderHeading;
    const c = Math.cos(h);
    const sn = Math.sin(h);
    const rp = v.renderPos;
    for (let i = 0; i < 2; i++) {
      const x = i ? lx : -lx;
      tmp.set(rp.x + x * c + lz * sn, rp.y + 0.03, rp.z - x * sn + lz * c);
      this.skids.mark(keys[i], tmp.x, tmp.y, tmp.z, Math.min(1, 0.35 + k), this.time);
      if (Math.random() < dt * 26 * k) this.particles.driftDust(tmp, vel, k);
    }
  }

  _rivalHorn(v) {
    const dx = v.pos.x - this.camera.position.x;
    const dz = v.pos.z - this.camera.position.z;
    const d = Math.hypot(dx, dz);
    // horns carry a street or so, then fade out completely
    if (d > HORN_RANGE) return;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const pan = (dx * right.x + dz * right.z) / Math.max(d, 1);
    this.audio.horn((1 - d / HORN_RANGE) ** 1.5, pan, 0.9 + Math.random() * 0.25);
    if (d < 30) {
      const words = HORN_WORDS[countryOf(this.track.layout.city)] || HORN_WORDS.in;
      const at = v.pos.clone().add(new THREE.Vector3(0, 2.4, 0));
      this.hud.comic(words[Math.floor(Math.random() * words.length)], at, this.camera, this.width, this.height, readableColor(v.livery));
    }
  }

  /**
   * The player took one of a station's pair (a can, or the weapon beside it): the
   * one left is the rivals' to go for, and they're quick about it (the user's
   * call): it's marked for a few seconds (item.hot, AIDriver._seekPickup) and
   * every rival looks again at once.
   */
  _leftOver(item) {
    const other = item?.pair;
    if (!other?.active || this.net) return;
    other.hot = LEFTOVER_HOT;
    this._handOn([other]);
  }

  /**
   * What the player just left goes to the rival nearest behind it (whoTakes: the user's
   * rule, 2026-12-06), and every other rival looks round again at once.
   */
  _handOn(items) {
    for (const it of items) whoTakes(this.track, this.player, it, this.ai)?.takeLeft(it);
    for (const ai of this.ai.values()) ai.seekT = Math.min(ai.seekT, 0);
  }

  /**
   * A can or a weapon the player has just driven past without taking it (the user's
   * rule, 2026-12-06: "when I leave the nitro behind, the rivals should take advantage
   * and pick it quickly"): marked for the rivals as one left at a station is (_leftOver),
   * and every rival looks again at once. Single player: online there are no CPU rivals.
   */
  _leftBehind() {
    const p = this.player;
    if (this.net || this.state !== 'race' || !p?.proj || p.finished || !this.ai.size) return;
    const left = leftBehind(this.track, p, [this.pickups.items, this.weaponPickups.items], LEFTOVER_HOT);
    if (left) this._handOn(left);
  }

  /**
   * The player in another's slipstream (Vehicle.DRAFT): a word when it really takes hold,
   * the wind loud in the ears, the view a little wider (ChaseCamera); the speed lines are
   * the post effects' (update).
   */
  _slipstream(dt) {
    const p = this.player;
    const d = this.state === 'race' ? p?.draft || 0 : 0;
    this.slipCool = Math.max(0, (this.slipCool || 0) - dt);
    if (d > 0.65 && !this.slipOn && this.slipCool <= 0 && (this.race?.time || 0) >= SLIP_QUIET) {
      this.slipOn = true;
      this.slipCool = SLIP_EVERY;
      this.hud.toast('SLIPSTREAM!', 'slip');
      this.audio.whoosh?.();
    } else if (d < 0.2) this.slipOn = false;
    if (this.audio) this.audio.draft = d;
  }

  /** x what a pickup gives `v` by its place in the race (arsenal.itemScale: the back gets more); online, 1. */
  _itemScale(v, kind) {
    if (this.net || this.state !== 'race') return 1;
    let ahead = 0;
    let n = 0;
    for (const o of this.vehicles) {
      if (o.absent || o.police) continue;
      n++;
      if (o !== v && o.progress > v.progress) ahead++;
    }
    return itemScale(kind, n > 1 ? ahead / (n - 1) : 0);
  }

  _onPlayerLap(lapTime) {
    const p = this.player;
    this.audio.lap();
    const best = this._bestLap();
    let msg = `LAP ${fmtTime(lapTime)}`;
    if (!best || lapTime < best) {
      store(this._bestKey('lap'), lapTime);
      msg = `NEW BEST LAP ${fmtTime(lapTime)}`;
      if (best) {
        CG.happytime(); // only once there was a time to beat
        this.rewards.bestLap();
      }
    }
    // leading the pack over the line (the finish itself pays more)
    if (p.lapsDone < this.laps && this.race.standings[0] === p) this.rewards.lapLeader();
    if (p.lapsDone === this.laps - 1) msg = 'FINAL LAP!';
    // (Park Street: a call-out while the midnight 12:00 is up waits for it to fade, _xmasMidnight)
    const xmas = this.track.layout.event === 'christmas';
    if (xmas) this.race.xmasLapAt = this.race.time;
    const wait = xmas && this.race.midnightAt != null ? 3.2 - (this.race.time - this.race.midnightAt) : 0;
    if (p.lapsDone < this.laps) {
      if (wait > 0) setTimeout(() => this.state === 'race' && this.hud.toast(msg), wait * 1000);
      else this.hud.toast(msg);
    }
    // (Park Street's laps after Dickens' three spirits: race/christmas.js lapName)
    const named = this.track.layout.event === 'christmas' && p.lapsDone < this.laps && lapName(p.lapsDone + 1, this.laps);
    if (named) this.notify({ icon: 'road', title: `LAP ${p.lapsDone + 1} · ${named}`, text: p.lapsDone + 1 === this.laps ? "Santa's sack is out past Allen Park — the gold one, yours alone" : 'Gifts on the road: blue N₂O, red a weapon, green plum cake, gold coins', duration: 3.2 });
    // a shuttle (the Atal Tunnel): the road ends here, round the turning bay and back the way you came
    if (this.track.shuttle && p.lapsDone < this.laps) {
      const top = p.lapsDone % 2 === 1;
      this.notify({
        icon: 'road',
        title: `LAP ${p.lapsDone} DONE · TURN BACK`,
        text: top ? 'Round the turning bay, back through the tunnel to the start' : 'Round the turning bay below hairpin 4, back up to Lahaul',
        duration: 3.4,
      });
    }
  }

  /**
   * Caught by the police (race/Police.js): the race ends right there. The
   * auto stops boxed in, BUSTED! pops while the camera rises over the
   * scene, and the results put the player last with a fine (points, by
   * the heat level; taken off the wallet on the results screen). Online the
   * race goes on without them meanwhile: after the same few seconds of the
   * arrest they're back on the start line, every lap to race again
   * (_backToStart), and nobody is fined.
   */
  onBusted(fine, level) {
    if (this.state !== 'race') return;
    if (!this.net) this._raceLeft('busted');
    this.guide.close();
    this.state = 'busted';
    this.bustT = 0;
    this.finishOrbit = 0;
    this.autopilot = null;
    // (no fine online, nor in a new player's starter races: progress/starter.js)
    this.race.busted = { fine: this.net || this.race.starter ? 0 : fine, level, taken: 0 };
    this.bustView = null; // (picked on the first frame: see _bustView)
    this.hud.root.classList.add('over'); // (no speed or pedals over the arrest)
    this.policeHud.busted();
    this.policeHud.set(null);
    this.hud.signalCue(null);
    this.audio.busted();
    if (!this.net) this.audio.stopMusic(); // (online the race goes on)
    this.haptics.pulse(1, 0.8, 500);
    this.chase.addShake(0.5);
    const pp = this.post.params;
    pp.flashColor.setRGB(0.75, 0.8, 1);
    pp.flash = 0.35;
  }

  /**
   * Shot to pieces (weapons/Combat.js): the auto has flipped over and lies
   * burning. In single player the race ends there (last place, the race's
   * points kept but no finishing bonus, and the cup doesn't move on until it
   * is finished); online, after the same few seconds, back to the start line.
   */
  /** how: 'shot' (out of health under fire) or 'crash' (out of health going over). */
  onWrecked(by, how = 'shot') {
    if (this.state !== 'race') return;
    if (!this.net) this._raceLeft('wrecked');
    this.guide.close();
    this.state = 'wrecked';
    this.wreckT = 0;
    this.autopilot = null;
    this.race.wrecked = { by: by && !by.police ? by.name : by?.police ? 'the police' : null, how };
    this.hud.root.classList.add('over'); // (no speed or pedals over the wreck)
    // single player: the wreck in one slow-motion shot, its own WRECKED! at the end of it
    // (online, or a game too slow for it: watched from behind and above)
    if (!this.crashes.wreck(this.player)) this.hud.countdown('WRECKED!', false, 'wreck');
    this.hud.signalCue(null);
    this.audio.explosion(1.25, 1, 0); // (the tank going up: the recorded blast, not a synth sting)
    this.haptics.pulse(1, 1, 650);
    this.chase.addShake(0.6);
    const pp = this.post.params;
    pp.flashColor.setRGB(1, 0.55, 0.3);
    pp.flash = Math.max(pp.flash, 0.4); // (the shot's blast is brighter)
  }

  /**
   * Where the camera watches an arrest from: up and back off one side of
   * the auto, inside the street (not in a building), with no pier, tree or
   * pole between it and the auto. { a: bearing from the auto, r, h }.
   */
  _bustView() {
    const p = this.player;
    const tr = this.track;
    const solids = this.world.solids;
    const r = 10;
    const h = 5.2;
    const pj = { index: 0, s: 0, d: 0, y: 0 };
    const ok = (a) => {
      const x = p.pos.x + Math.sin(a) * r;
      const z = p.pos.z + Math.cos(a) * r;
      tr.project(x, z, p.proj.index, pj);
      const wall = tr.wallL ? (pj.d < 0 ? tr.wallL : tr.wallR)[pj.index] : tr.hwAt(pj.index);
      return Math.abs(pj.d) < wall - 0.3 && (!solids || solids.clearLine(x, p.pos.y + h, z, p.pos.x, p.pos.y + 1, p.pos.z));
    };
    for (const off of [0.85, -0.85, 0.5, -0.5, 1.2, -1.2, 0.2, -0.2, 2.5, -2.5, 2.1, -2.1]) {
      const a = p.heading + Math.PI + off;
      if (ok(a) && ok(a + 0.3) && ok(a - 0.3)) return { a, r, h };
    }
    return { a: p.heading + Math.PI, r: 4, h: 14 }; // (hemmed in: from high above)
  }

  /**
   * Online, the arrest seen: back on the start line (a free place on the grid,
   * the player's own if nobody is on it), with every lap of the race to do
   * again. The police after them have gone (everybody else's road was cleared
   * of them at the arrest: Police._caught); the race clock runs on, and the
   * others see the auto jump back to the line.
   */
  _backToStart(why = 'bust') {
    const p = this.player;
    const race = this.race;
    this.police.afterBust();
    if (p.crash) p.endCrash();
    this.combat.mend(p); // (patched up: full health on the line)
    race.wrecked = null;
    const at = this._startSpot();
    p.place(at.s, at.d);
    p.lapsDone = 0;
    p.lapStart = race.time;
    p.lapTimes = [];
    p.nitroActive = false;
    p.wrongWay = 0;
    for (const key of p.skidKeys || []) this.skids.lift(key);
    p.skidding = false;
    race.busted = null;
    this.bustView = null;
    this.state = 'race';
    this.hud.root.classList.remove('over');
    this.chase.snap(p);
    this.net.nextSend = 0; // (the others see it back on the line at once)
    this.notify(why === 'wreck'
      ? { icon: 'road', title: 'BACK TO THE START', text: 'Wrecked — patched up, every lap to race again', duration: 3.2 }
      : { icon: 'siren', cls: 'cop', title: 'BACK TO THE START', text: 'Caught by the police — every lap to race again', duration: 3.2 });
  }

  /** Online: a place on the grid for an auto sent back to the start (pid's: a bot's, or ours), its own if nobody is on it. */
  _startSpot(pid = this.mp?.me, self = this.player) {
    const grid = this.net?.grid || [];
    const mine = Math.max(0, grid.indexOf(pid));
    const others = this.police.traffic.filter((v) => v !== self && !v.absent);
    const at = new THREE.Vector3();
    for (const k of [mine, ...Array.from({ length: 12 }, (_, i) => i).filter((i) => i !== mine)]) {
      const spot = this._gridSpot(k);
      this.track.pointAt(spot.s, spot.d, at);
      if (!others.some((v) => v.pos.distanceToSquared(at) < 7 * 7)) return spot;
    }
    return this._gridSpot(mine);
  }

  /** The k-th place on the grid, front to back (two abreast, just behind the start line). */
  /** Whether finishers pull up on the track's finish grid (the Atal Tunnel's, at the end in Lahaul). */
  _finishGrid() {
    return !!this.track?.finishGrid;
  }

  _gridSpot(k) {
    return { s: this.track.length - 8 - Math.floor(k / 2) * 7.5 - (k % 2) * 2.5, d: (k % 2 ? 1 : -1) * 2.7 };
  }

  _saveBests() {
    const key = this._bestKey('race');
    const prev = store(key);
    if (!prev || this.player.finishTime < prev) store(key, this.player.finishTime);
  }

  _showResults() {
    if (this.state === 'results') return;
    this.crashes.wreckCine.end(); // (the wreck's shot skipped: time back to normal, the camera drifting on behind)
    CG.gameplayStop();
    this.state = 'results';
    this.offerDone = null; // (the coins counting up and the pop-ups after them still to come)
    this.comms?.setMode(this.net ? 'results' : 'off');
    this.hud.show(false);
    this.coach.hide();
    if (this.boss && this.race?.boss) return this._showBossResults();
    const race = this.race;
    const goal = this.track.progressAtLap(this.laps);
    // estimate finish times for CPUs still racing
    const rows = race.standings.map((v) => {
      let t = v.finishTime;
      if (!v.finished) {
        const avg = Math.max(8, v.progress / Math.max(1, race.time));
        t = race.time + (goal - v.progress) / avg;
      }
      return { v, t };
    });
    rows.sort((a, b) => a.t - b.t);
    // caught by the police (or wrecked, or online out of time): last, wherever the auto was
    const busted = race.busted;
    const wrecked = !busted && race.wrecked;
    const timeUp = !busted && !wrecked && !!race.timeUp;
    if (busted || wrecked || timeUp) rows.push(...rows.splice(rows.findIndex((r) => r.v === this.player), 1));
    if (busted) busted.taken = this.profile.fine(busted.fine);
    const pos = rows.findIndex((r) => r.v === this.player) + 1;
    if (pos === 1 && !timeUp) CG.happytime(); // confetti on the CrazyGames page
    // (Rani has a word for a win, every time: last of all, _tourTick)
    this.resultPos = pos;
    // (single player: online the next race's clock runs on these results; never for the tests' ?guide=off)
    this.winNote = pos === 1 && !busted && !wrecked && !timeUp && !this.net && !this.autopilot && this.params.get('guide') !== 'off';
    this.winLines = undefined;
    this.quietT = 0;
    $('resultTitle').textContent = busted ? 'BUSTED!' : wrecked ? 'WRECKED!' : timeUp ? 'TIME UP!' : pos === 1 ? 'WINNER!' : `${pos}${ordinal(pos).toUpperCase()} PLACE`;
    const local = cityOf(TRACKS[this.trackIdx].city).local;
    const caught =
      busted &&
      (busted.taken ? `Caught by the police — fined ${fmtPts(busted.taken)} coins` : race.starter ? 'Caught by the police — no fine this time' : 'Caught by the police — nothing left to fine');
    const shot = wrecked && (wrecked.how === 'crash' ? (wrecked.by ? `Wrecked in a crash with ${wrecked.by}` : 'Wrecked in a crash') : wrecked.by ? `Shot to pieces by ${wrecked.by}` : 'Shot to pieces');
    $('resultSub').textContent = busted ? caught : wrecked ? shot : pos === 1 ? `${local} ka asli Auto Raja!` : pos <= 3 ? 'Shabaash!' : '';
    $('resultKicker').textContent = TRACKS[this.trackIdx].short.toUpperCase();
    $('results').classList.toggle('busted', !!(busted || wrecked || timeUp));
    $('results').classList.remove('hidden');
    showAd($('resultsAd'), SLOTS.results);
    // Google Ads: finishing a race is the thing worth paying for a click over.
    if (!busted && !wrecked && !timeUp) conversion('raceFinished', { position: pos, laps: this.laps, difficulty: this.net ? 'online' : this.settings.difficulty, ease: race.ease || 0 });
    this.audio.stopMusic();
    if (this.net) {
      const pub = !!this.mp.room?.public;
      this.net.phrase = timeUp
        ? pub
          ? 'Out of time — the next race starts soon'
          : 'Out of time — rematch!'
        : pos === 1
          ? `${local} ka asli Auto Raja!`
          : pub
            ? 'Quicker ones out there — the next race starts soon'
            : 'Your friends were quicker — rematch!';
      $('mpRoomBtn').textContent = pub ? 'NEXT RACE' : 'BACK TO ROOM';
      $('mpQuitBtn').querySelector('span').textContent = pub ? 'Leave' : 'Leave room';
      // Play Online: a look at this, then on to the next race by itself (_nextTick)
      this.net.next = pub && this.mp.supports('next') ? { left: NEXT_LOOK, shown: null } : null;
      this._nextTick(0);
      this._renderNetResults();
      this._showRewards(pos);
      this.updates.raceOver();
      return;
    }
    if (this._xmasRace()) return this._xmasResults(rows, pos, { busted, wrecked, timeUp, caught, shot });
    // the cup: this race's points, and after the last race the final standings.
    // Caught by the police, the race doesn't count: no next race until this one is finished
    const cup = this._cup();
    const cupName = `${cityOf(cup.city).name} Cup`;
    const nameOf = (v) => (v === this.player ? 'You' : v.name);
    const out = busted || wrecked; // (didn't finish: it doesn't count for the cup)
    if (!out) {
      cup.record(rows.map((r) => nameOf(r.v)), this.laps, TRACKS[this.trackIdx].id);
      // the track row moves on to the next track the cup suggests (the player can pick another)
      this.settings.track = this._suggestTrack();
      this._saveSettings();
    }
    const final = !out && cup.over;
    const cupPos = cup.position('You');
    if (final) {
      this.profile.recordCup(cupPos);
      if (cupPos === 1 && pos !== 1) CG.happytime();
      $('resultTitle').textContent = cupPos === 1 ? 'CUP WINNER!' : `CUP: ${cupPos}${ordinal(cupPos).toUpperCase()}`;
      $('resultSub').textContent = cupPos === 1 ? `The ${cupName} is yours — asli Auto Raja!` : cupPos <= 3 ? `${cupName} podium — shabaash!` : `${cupName} over — ${pos}${ordinal(pos)} in the last race`;
    } else if (out) {
      $('resultSub').textContent = `${busted ? caught : shot} · finish this race to move on`;
    } else {
      $('resultSub').textContent = '';
    }
    $('resultKicker').textContent = `${TRACKS[this.trackIdx].short} · ${final ? cupName : `race ${Math.min(cup.race, cup.length)}/${cup.length}`}`.toUpperCase();
    if (!out) this.profile.recordPlace(TRACKS[this.trackIdx].id, pos, this.starDiff); // (the ✓ 1ST · NORMAL on its home card)
    // (and where it goes: the same track again, or the next one picked)
    const again = $('againBtn');
    again.textContent = out ? `RETRY RACE ${cup.race + 1}/${cup.length}` : final ? 'NEW CUP' : `NEXT RACE ${cup.race + 1}/${cup.length}`;
    const where = document.createElement('small');
    where.className = 'again-track';
    where.textContent = trackLabel(TRACKS[this.pickTrack()].id);
    again.append(where);
    // race order, or after the last race the cup's
    const order = cup.standings().map((st) => st.name);
    const list = final ? [...rows].sort((a, b) => order.indexOf(nameOf(a.v)) - order.indexOf(nameOf(b.v))) : rows;
    const me = list.findIndex((r) => r.v === this.player) + 1;
    const table = $('resultsTable');
    table.classList.add('cup-on');
    table.innerHTML =
      `<tr class="head"><td></td><td>RACER</td><td>${final ? 'LAST RACE' : 'TIME'}</td><td>CUP</td></tr>` +
      list
        .map(
          // phones list only the podium and you ("extra" rows are hidden there)
          ({ v, t }, i) =>
            (i === me - 1 && me > 4 ? '<tr class="gap"><td></td><td>⋯</td><td></td><td></td></tr>' : '') +
            `<tr class="${v === this.player ? 'me' : i >= 3 ? 'extra' : ''}"><td>${i + 1}</td><td><span class="swatch" style="background:${v.livery.body}"></span>${nameOf(v)}</td><td>${out && v === this.player ? `<b class="busted-tag">${busted ? 'BUSTED' : 'WRECKED'}</b>` : fmtTime(t)}</td>` +
            `<td class="cup">${cup.points.get(nameOf(v)) || 0}${out ? '' : `<small>+${cup.gained.get(nameOf(v))}</small>`}</td></tr>`
        )
        .join('');
    this._showRewards(pos, final ? { position: cupPos, points: cup.bonus(cupPos) } : null);
    this.updates.raceOver(); // (a new version waiting for this race to end: its countdown now)
  }

  // ------------------------------------------------------------- rewards
  /**
   * Bank the race's points and itemise them on the results screen.
   * cup: { position, points } when this race ended a cup.
   */
  /**
   * The race just banked, as the API needs it to bank it the same way
   * (economy/settle.js readReport): what happened in it, never what it paid.
   * Only the awards won on the way go: the finish's own (place, streak, cup,
   * challenges, stars) the API works out from the player's progress.
   */
  _raceReport(pos, cup) {
    const race = this.race;
    const rw = this.rewards;
    const busted = race?.busted;
    const wrecked = !busted && race?.wrecked;
    const timeUp = !busted && !wrecked && !!race?.timeUp;
    return {
      track: this.track?.layout?.id,
      laps: this.laps,
      payLaps: rw.laps,
      difficulty: rw.difficulty,
      online: !!this.net,
      starter: !!rw.starter,
      first: !!race?.first,
      outcome: busted ? 'busted' : wrecked ? 'wrecked' : timeUp ? 'timeUp' : 'finish',
      position: pos,
      seconds: this.player.finishTime || race?.time || 0,
      fine: busted ? busted.fine || 0 : 0,
      tally: Object.fromEntries([...rw.tally].filter(([kind]) => RACE_KINDS.includes(kind))),
      stats: rw.stats(pos),
      cup: cup ? { position: cup.position, points: cup.points } : null,
      boss: race?.boss ? { won: !!race.boss.won } : null,
      auto: this.player.livery?.id, // (only for show: the crew's page, api/src/routes/wallet.js tellCrew)
    };
  }

  _showRewards(pos, cup = null) {
    const pr = this.profile;
    const before = pr.points;
    // caught by the police: no race points, no challenge progress (it isn't a finish), the fine
    const busted = this.race?.busted;
    const wrecked = !busted && this.race?.wrecked;
    const timeUp = !busted && !wrecked && !!this.race?.timeUp; // (online: the race called before the line, the points made in it kept)
    const streak = pr.recordRace(pos);
    if (!busted && !wrecked && !timeUp) this._easeRace('finished', pos); // (caught or wrecked: _raceLeft has it)
    this._starterSetup(); // (a new player's next race: its laps and rivals, progress/starter.js)
    const chalBefore = this.challenges.rows();
    const chal = busted || wrecked || timeUp ? { fresh: [] } : this.challenges.record({ ...this.rewards.stats(pos), cup: cup ? 1 : 0 });
    // the track's three-star goals (progress/stars.js): single player, a race finished
    let stars = null;
    if (STARS_ON && !busted && !wrecked && !timeUp && !this.net && this.track?.layout?.id && !this.track.layout.event) {
      const id = this.track.layout.id;
      const p = this.player;
      const diff = this.starDiff;
      const goals = starGoals(id, this.laps, diff);
      const st = { ...this.rewards.stats(pos), time: p.finishTime || this.race?.time || 0 };
      const met = starsMet(goals, st);
      const fresh = this.profile.addStars(id, met, diff);
      stars = { goals, met, fresh, diff, points: fresh * (STAR_PAY[diff] ?? STAR_PAY.normal), have: starCount(this.profile.starBits(id, diff)), stats: st, place: pos };
    }
    this.lastStars = stars;
    this._resultStars(stars);
    const sum = this.race?.boss
      ? this._bossSum(this.race.boss)
      : busted
      ? this.rewards.busted(busted.taken, cup)
      : wrecked || timeUp
        ? this.rewards.wreckedOut(cup, timeUp ? 'Out of time — no finishing bonus' : undefined)
        : this.rewards.finish(pos, streak, { challenges: chal, cup, first: !!this.race?.first, stars, week: !this.net && !this.race?.starter && this.track?.layout?.id === this._weekTrack() });
    if (this.race?.first && !busted && !wrecked && !timeUp) track('first_race_finish', { position: pos, secs: Math.round(this.race.time) });
    this._postLap(); // (this week's leaderboard: net/ranks.js)
    pr.add(sum.total);
    pr.raceDone(this._raceReport(pos, cup)); // (where the API keeps the coins: it banks the race by the same rules)
    const list = $('rwList');
    list.innerHTML = '';
    sum.lines.forEach((l, i) => {
      const li = document.createElement('li');
      li.style.setProperty('--i', i);
      if (l.kind === 'streak' || l.kind === 'challenge' || l.kind === 'cup' || l.kind === 'week') li.className = 'streak';
      const minus = l.points < 0 || l.kind === 'fine'; // (a fine of 0: nothing was left to take)
      if (minus) li.className = l.lost ? 'lost' : 'fine';
      const name = document.createElement('span');
      name.textContent = l.label;
      if (l.count > 1 && l.kind !== 'streak') {
        const small = document.createElement('small');
        small.textContent = '×' + l.count;
        name.appendChild(small);
      }
      const val = document.createElement('b');
      val.textContent = minus ? '−' + fmtPts(Math.abs(l.points)) : '+' + fmtPts(l.points);
      if (l.lost && !l.points) {
        // (wrecked: nothing taken, just no finishing bonus)
        li.className = 'lost';
        val.textContent = '—';
      }
      // (on a short screen the smaller ones gather into one line: ui/resultsFit.js)
      li.dataset.points = l.points;
      if (RESULT_KEEP.has(l.kind)) li.dataset.keep = '1';
      li.append(name, val);
      list.appendChild(li);
    });
    const diff = { easy: 'Easy', normal: 'Normal', hard: 'Hard' }[sum.difficulty] || '';
    $('rwMult').textContent = this.net
      ? 'Online race'
      : sum.starter
        ? busted ? 'Starter race · no fine' : 'Starter race · full coins'
        : sum.event ? `${diff} · Doomsday`
        : busted ? `${diff} police` : sum.mult === 1 ? `${diff} rivals` : `${diff} rivals ×${sum.mult}`;
    const n = streak.streak % STREAK_WINS || (streak.streak ? STREAK_WINS : 0);
    $('rwStreak').innerHTML = 'WIN STREAK' + Array.from({ length: STREAK_WINS }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('');
    $('garageBtn').classList.toggle('has-dot', pr.affordableUpgrades(this.player.livery.id).length > 0);

    // count the total up, then the balance (towards the next goal), then offer an upgrade
    const total = $('rwTotal');
    const goal = this.goals.results;
    total.textContent = '0';
    const next = pr.nextGoal(this.player.livery.id);
    goal.set(next, before);
    // (once the total is in: how many more races like this one the next unlock is, its line kept free
    // from the start so nothing moves; and what tomorrow brings)
    const eta = this.net ? '' : goalEta(next, before + sum.total, sum.total);
    goal.eta(eta, { wait: true });
    // the next stop on the route, where there is one: BUY & RACE once there are enough coins
    const route = this._resultRoute(before + sum.total);
    goal.el.classList.toggle('hidden', !!route);
    $('rwTomorrowText').textContent = tomorrowText(pr.tomorrowOffer());
    const startAt = performance.now() + sum.lines.length * 110 + 250;
    const dur = 1100;
    let lastTick = 0;
    const token = (this.rewardAnim = {});
    this._resultChallenges(chalBefore, chal.fresh, sum.lines.length * 110 + 1450); // once the total has counted up
    // the rewarded-ad offer (CrazyGames only, once the total is in, not online)
    const dbl = $('rwDouble');
    dbl.classList.add('hidden');
    dbl.classList.remove('done');
    dbl.disabled = false;
    $('rwDoubleText').textContent = '×2';
    this.lastRace = { total: sum.total, doubled: false, token };
    fitPanel(this.resultsPanel); // (it was sized as it opened, with the last race's rewards)
    // (after an arrest: what it cost, the fine net of any cup bonus)
    const shown = busted ? sum.total - sum.fine : sum.total;
    const step = (now) => {
      if (this.rewardAnim !== token || this.state !== 'results') return;
      const t = Math.min(1, Math.max(0, (now - startAt) / dur));
      const e = 1 - (1 - t) ** 3;
      total.textContent = (shown < 0 ? '−' : '') + fmtPts(Math.abs(shown) * e);
      goal.update(before + sum.total * e);
      if (t > 0 && t < 1 && now - lastTick > 70) {
        lastTick = now;
        this.audio.tick();
      }
      if (t < 1) requestAnimationFrame(step);
      else {
        goal.eta(eta);
        if (sum.total > 0) this.audio.coins(5);
        if (sum.total > 0 && !this.net && !busted && !wrecked && CG.canOfferRewarded) dbl.classList.remove('hidden');
        // (a breath after the coins land: the pop-ups, then Rani's tour or her word on a win,
        // which the user found coming late, 2026-12-10: "she should come immediately after the
        // result or calculations done")
        setTimeout(() => {
          if (this.rewardAnim !== token || this.state !== 'results') return;
          const offer = () => {
            if (this.rewardAnim !== token || this.state !== 'results') return;
            this._offerUpgrade();
            this.offerDone = token; // (what follows waits for this: Rani's tour)
          };
          // Rani's word on a win first, then the upgrade pop-up (the user's ask, 11 Dec: she
          // never came when UPGRADE NOW took the player to the garage). Not when her tour is
          // due (its hello says it), nor with anything else up: then she comes after, as before
          if (this.winNote && !this._tourDue() && !this.tour?.active && this._quiet() && this.guide.cheer(offer, this.winLines)) {
            this.winNote = false;
            return;
          }
          offer();
        }, 350);
      }
    };
    requestAnimationFrame(step);
  }

  /**
   * After a race: pop up the upgrades (or the next track, or the new auto)
   * the player can now afford. After a single-player race finished by a
   * player who isn't signed in, the sign-in reminder takes this pop-up's
   * place when it's due (ui/account/prompt.js sets signInPrompt).
   */
  _offerUpgrade() {
    const race = this.race;
    const finished = !this.net && !!race && !race.busted && !race.wrecked && !race.timeUp;
    if (finished && this.signInPrompt?.()) return;
    const pr = this.profile;
    const lv = this.player.livery;
    // (BUY & RACE on the route card: one thing to decide at a time)
    if (this.routeOffer?.ready) return;
    const ups = pr.affordableUpgrades(lv.id);
    const unlock = this.net ? null : pr.affordableUnlock(); // unlocking happens in the main menu
    const track = null; // (the next track: the results' route card offers it)
    if (!ups.length && !unlock && !track) return;
    const go = $('upPopGo');
    const stats = $('upPopStats');
    delete go.dataset.unlock;
    delete go.dataset.track;
    delete go.dataset.tab;
    if (ups.length) {
      $('upPopTitle').textContent = 'UPGRADE READY!';
      const also = track || unlock;
      const fighting = ups.every((k) => k === 'gun' || k === 'armour');
      // shot to pieces: its armour is what keeps an auto going (with the repair kits on the way)
      const armour = !!this.race?.wrecked && ups.includes('armour');
      $('upPopText').textContent = armour ? `More ARMOUR and your ${lv.name} takes more to wreck` : `Your ${lv.name} can get ${fighting ? 'tougher' : 'faster'}` + (also ? ` — and ${also.name} is ready to unlock` : '');
      if (armour) go.dataset.tab = 'guns';
      go.textContent = 'UPGRADE NOW';
      stats.hidden = false;
      // (three of the five: what can be bought first; after a wreck, the armour)
      const first = (k) => (armour && k === 'armour' ? 2 : 0) + (ups.includes(k) ? 1 : 0);
      const shown = [...UPGRADES].sort((a, b) => first(b.key) - first(a.key)).slice(0, 3);
      stats.innerHTML = shown.map(({ key, label, part }, i) => {
        const n = pr.level(lv.id, key);
        const cost = pr.upgradeCost(lv.id, key);
        const ok = ups.includes(key);
        const price = cost == null ? 'MAXED' : `<svg class="coin"><use href="#i-coin"/></svg>${fmtPts(cost)}`;
        return `<div class="ups${ok ? ' ok' : ''}" style="--i:${i}"><div class="ups-icon"><svg><use href="#${ICON[key]}"/></svg></div><b>${label}</b><small>${part}</small><span>LV ${n}${cost == null ? '' : ' → ' + (n + 1)}</span><span>${price}</span></div>`;
      }).join('');
    } else if (track) {
      $('upPopTitle').textContent = 'NEW TRACK!';
      $('upPopText').textContent = `You have enough coins to unlock ${track.name} (${fmtPts(track.price)})`;
      go.textContent = 'SEE IT';
      go.dataset.track = track.id;
      stats.hidden = true;
    } else {
      $('upPopTitle').textContent = 'NEW AUTO!';
      $('upPopText').textContent = `You have enough coins to unlock ${unlock.name} (${fmtPts(unlock.price)})`;
      go.textContent = 'SEE IT';
      go.dataset.unlock = unlock.id;
      stats.hidden = true;
    }
    $('upPop').classList.remove('hidden');
    this.audio.popup();
  }

  /** The track's three star goals on the results: each met (now or before) or not. */
  _resultStars(stars) {
    const el = $('rwStars');
    el.classList.toggle('hidden', !stars);
    if (!stars) return;
    const had = this.profile.starBits(this.track.layout.id, stars.diff);
    // (each goal: its star, a few words, and how far this race got, in a bar and a number)
    el.innerHTML = stars.goals.map((g, i) => {
      const on = (had >> i) & 1;
      const now = goalMet(g, stars.stats);
      const fresh = (stars.met >> i) & 1 && on;
      const pr = goalProgress(g, stars.stats, stars.place, this.vehicles.filter((v) => !v.police).length || 8);
      return `<li class="${on ? 'on' : ''}${now ? ' now' : ''}${fresh ? ' fresh' : ''}" style="--i:${i}"><i aria-hidden="true"></i><b>${g.short}</b><u class="rs-bar"><s style="width:${((now ? 1 : pr.k) * 100).toFixed(0)}%"></s></u><em>${pr.text}</em></li>`;
    }).join('');
    el.setAttribute('aria-label', `Stars on ${DIFF_NAME[stars.diff] || 'Normal'}: ${starCount(had)} of 3`);
  }

  /**
   * The results' route card: the next track of this city (or, all of them
   * owned, the next city), its price against the coins, BUY & RACE when there
   * are enough. Single player. Returns what it offers, or null.
   */
  _resultRoute(balance) {
    const card = $('resRoute');
    this.routeOffer = null;
    const busted = this.race?.busted;
    // (not after the Doomsday fight: REMATCH is its way on, race/doomsday.js)
    if (this.net || !this.profile || this.race?.boss || this._xmasRace()) {
      card.classList.add('hidden');
      return null;
    }
    const pr = this.profile;
    const city = this.settings.city;
    const id = pr.nextTrack(city);
    let offer = null;
    if (id) {
      const t = TRACKS[trackIndex(id)];
      const cost = pr.trackCost(id);
      const setup = this._routeSetup(id);
      const sub = setup ? `${setup.laps} lap${setup.laps === 1 ? '' : 's'} · ${setup.difficulty[0].toUpperCase()}${setup.difficulty.slice(1)}` : TRACK_BLURB[id] || '';
      offer = { kind: 'track', id, name: t.short, cost, sub, photo: trackPhoto(id) };
    } else {
      const next = CITIES.find((c) => !pr.ownsCity(c.id) && countryOf(c.id) === countryOf(city)) || CITIES.find((c) => !pr.ownsCity(c.id));
      if (next) offer = { kind: 'city', id: next.id, name: next.name, cost: pr.cityCost(next.id), sub: `${cityLadder(next.id).length} track${cityLadder(next.id).length > 1 ? 's' : ''}`, photo: `img/cities/${next.id}.jpg` };
    }
    card.classList.toggle('hidden', !offer);
    if (!offer) return null;
    offer.ready = balance >= offer.cost && !busted;
    this.routeOffer = offer;
    $('rrKicker').textContent = offer.kind === 'city' ? 'NEXT CITY' : ROUTE.includes(offer.id) ? 'NEXT ON YOUR ROUTE' : 'NEXT TRACK';
    $('rrName').textContent = offer.name;
    $('rrSub').textContent = offer.sub;
    $('rrPh').style.backgroundImage = `url(${offer.photo})`;
    $('rrHave').textContent = fmtPts(balance);
    $('rrPrice').textContent = ` / ${fmtPts(offer.cost)}`;
    $('rrBar').style.width = `${Math.min(100, (100 * balance) / offer.cost).toFixed(1)}%`;
    const buy = $('rrBuy');
    buy.classList.toggle('hidden', !offer.ready);
    buy.firstChild.textContent = offer.kind === 'city' ? 'BUY CITY' : 'BUY & RACE';
    $('rrBuySub').textContent = `−${fmtPts(offer.cost)}`;
    card.classList.toggle('ready', offer.ready);
    $('againBtn').classList.toggle('quiet', offer.ready);
    return offer;
  }

  /** BUY & RACE on the results: the next track bought, and raced at once (a city: bought, and the home shows it). */
  async _routeBuy() {
    const offer = this.routeOffer;
    if (!offer?.ready || this.state !== 'results') return;
    this.audio.init();
    if (offer.kind === 'city') {
      if (!this.profile.unlockCity(offer.id)) return this.audio.denied();
      this.audio.unlockFanfare();
      await this.enterMenu();
      this._cityUnlocked(offer.id);
      return;
    }
    if (!this.profile.unlockTrack(offer.id)) return this.audio.denied();
    this.audio.unlockFanfare();
    this.buyPick = null;
    this.params.delete('track'); // (what they bought is raced, not a ?track= pin)
    this.settings.track = offer.id;
    this._saveSettings();
    this._starterSetup();
    this.clearNotes();
    this.notify({ icon: 'unlock', title: 'TRACK UNLOCKED!', text: offer.name, duration: 2.6 });
    this.trackTalk = true; // (Ustaad's word on a new track: on the grid, ui/guide.js)
    this.startRace({ fresh: true });
  }

  /**
   * The "new update" card, once the home screen is free (after the daily
   * bonus, never on the way into a friend's room). Tests that ask for no
   * pop-ups get none; ?news=1 shows it anyway.
   */
  _maybeNews(tries = 0) {
    if (!this.news || this.pendingRoom || this.instantRoom || this.crewLink) return this._newsDone();
    const force = this.params.get('news') === '1';
    if (!force && (this.params.get('view') || this.params.get('nodaily'))) return this._newsDone();
    // (never over Rani's tour, nor while it's still to come: a later visit to the home has it,
    // the user's call of 10 Dec)
    const later = () => {
      this.newsLater = true;
      this._newsDone();
    };
    if (this._tourHolds()) return later();
    this.newsLater = false;
    clearTimeout(this.newsTimer);
    this.newsTimer = setTimeout(() => {
      this.newsTimer = 0;
      if (this._tourHolds()) return later();
      if (this.state !== 'menu' || this.settingsUI.isOpen || !$('daily').classList.contains('hidden')) return this._newsDone();
      // (a banner already up, e.g. a greeting, has the top of the screen: after it, and after
      // any queued behind it: the card in the gap between two looked messy, the user, 10 Dec)
      if (($('notify').classList.contains('show') || this.noteTimer) && tries < 8) return this._maybeNews(tries + 1);
      // a player whose progress the admin reset is told so first (ui/account/notice.js), and the card waits for that box
      if (this.newsWaits) {
        this.newsHeld = true;
        const held = this.newsWaits(() => {
          this.newsHeld = false;
          this._maybeNews(tries);
        });
        if (held) return;
        this.newsHeld = false;
      }
      // a player back for another visit who isn't signed in: the sign-in box
      // comes first, and the card once it has been closed (ui/account/prompt.js;
      // its code may still be on its way: a few moments for it)
      const signInBox = !force && !!this.accounts && !this.accounts.signedIn && this.profile.races > 0;
      if (signInBox && !this.beforeNews && tries < 8) return this._maybeNews(tries + 1);
      if (signInBox && this.beforeNews) {
        this.newsHeld = true;
        const held = this.beforeNews(() => {
          this.newsHeld = false;
          this._showNews(force);
        });
        if (held) return;
        this.newsHeld = false;
      }
      this._showNews(force);
    }, tries ? 800 : 600);
  }

  /** The card itself, if the home screen is still up (with the card up, what waits for it goes when it does: the NewsCard's onClose). */
  _showNews(force) {
    if (this.state !== 'menu' || !this.news.maybeShow({ force })) return this._newsDone();
    // (a banner still up after the card has waited its turn goes now; the rest wait behind the card)
    if (this.noteNow && !this.noteHeld) {
      clearTimeout(this.noteTimer);
      this.noteTimer = 0;
      this.noteNow = null;
      $('notify').classList.remove('show');
      this.hud?.restack();
    }
  }

  /**
   * Run fn once the "new update" card is out of the way: at once if none is
   * coming, else when it goes (_maybeNews, then the card's onClose).
   */
  _afterNews(fn) {
    if (!this.newsTimer && !this.newsHeld && !this._newsUp()) return fn();
    (this.afterNews ||= []).push(fn);
  }

  /** The "new update" card up, or still fading out: the banners wait for it. */
  _newsUp() {
    return !!this.news?.visible || !!this.newsGoing;
  }

  /**
   * The card's onClose: once it has faded (news.js, 0.2 s), what waited for it,
   * then the banners held back meanwhile.
   */
  _newsGone() {
    this.newsGoing = true;
    clearTimeout(this.newsGoneTimer);
    this.newsGoneTimer = setTimeout(() => {
      this.newsGoing = false;
      this._newsDone();
      if (this.notes.length && !this.noteTimer && !this.noteHeld && !this.coachHold) this._nextNote();
    }, 260);
  }

  _newsDone() {
    const waiting = this.afterNews || [];
    this.afterNews = null;
    for (const fn of waiting) fn();
  }

  /** The gift calendar (Profile.GIFTS), once per calendar day. */
  _maybeDaily() {
    const offer = this.profile.dailyOffer();
    // nothing between a player and the room their friends are waiting in; nor between a new
    // player and their first race (one click to a race: CrazyGames asks for that), their
    // first gift waits for the menu after it
    if (!offer || !this.profile.races || this.params.get('view') || this.params.get('nodaily') || this.pendingRoom || this.instantRoom || this.crewLink) return;
    // (nor over Rani's tour, nor before it: hers is the first word a player back for another
    // visit hears; the gift comes once the tour's over, skipped, or after the race it ends on)
    if (this._tourHolds()) return;
    $('dailyDays').innerHTML = GIFTS.map((_, i) => {
      const g = this.profile.giftOn(i + 1);
      const cls = i + 1 < offer.day ? 'done' : i + 1 === offer.day ? 'today' : i + 1 === offer.day + 1 ? 'next' : '';
      const tag = cls === 'done' ? '<svg class="gc-ok"><use href="#i-check"/></svg>' : cls === 'next' ? '<em>TOMORROW</em>' : '';
      return `<li class="${cls}"><span>DAY ${i + 1}</span>${giftFace(g)}${tag}</li>`;
    }).join('');
    $('dailySub').textContent = `DAY ${offer.day} OF ${GIFTS.length}`;
    $('dailyAmt').textContent = offer.kind === 'auto' ? `CLAIM ${(LIVERIES.find((l) => l.id === offer.auto)?.name || 'AUTO').toUpperCase()}` : offer.kind === 'n2o' ? 'CLAIM N₂O START' : `CLAIM +${fmtPts(offer.points)}`;
    $('daily').classList.remove('hidden');
    // Rani with it (the user's ask): beside the panel if there's room, in the balloon if not
    this.guide.note(offer.kind === 'auto' ? 'dailyAuto' : 'daily', { anchor: $('daily').querySelector('.daily-panel'), screen: $('daily') });
  }

  _claimDaily() {
    this.audio.init();
    const offer = this.profile.claimDaily();
    $('daily').classList.add('hidden');
    this.guide.hideNote();
    this.challenges.markSeen();
    this._renderChallenges();
    if (!offer) return;
    if (offer.kind === 'auto') {
      // (the new auto out on the home screen)
      const idx = LIVERIES.findIndex((l) => l.id === offer.auto);
      if (idx >= 0) {
        this.settings.livery = idx;
        this._saveSettings();
        this._arrangeShowroom();
        this.notify({ icon: 'unlock', title: 'A FREE AUTO!', text: `${LIVERIES[idx].name} is yours`, duration: 3 });
      }
      this._showLivery();
      this._bestText();
      this._refreshWallet(true);
      this.audio.coins(9);
    } else if (offer.kind === 'n2o') {
      this.notify({ icon: 'unlock', title: 'N₂O START', text: 'Your next race starts with a full tank', duration: 3 });
      this.audio.coins(5);
    } else {
      this._flyCoins($('dailyClaim'), $('walletPts').parentElement, () => {
        this._refreshWallet(true);
        this._showLivery();
        this._bestText();
      });
      this.audio.coins(9);
    }
    setTimeout(() => {
      this._bootNotes();
      this._joinPendingRoom();
    }, 1200);
  }

  /** The free box's chip on the home: OPEN once one waits, else the time till the next. */
  _boxTick() {
    const left = this.profile.boxLeft();
    const chip = $('walletBox');
    const t = left ? boxTime(left) : 'OPEN';
    chip.classList.toggle('ready', !left);
    if ($('walletBoxT').textContent !== t) {
      $('walletBoxT').textContent = t;
      chip.setAttribute('aria-label', left ? `Next free box in ${t}` : 'Open your free box');
    }
  }

  /** The free box (Profile.openBox), every four hours: coins into the wallet, or an N₂O start. */
  _openBox() {
    this.audio.init();
    const chip = $('walletBox');
    const left = this.profile.boxLeft();
    if (left) {
      this.audio.click();
      this.clearNotes();
      this.notify({ icon: 'gift', title: 'FREE BOX', text: `The next one opens in ${boxTime(left)}`, duration: 2.2 });
      return;
    }
    const got = this.profile.openBox();
    if (!got) return;
    track('free_box', { kind: got.kind, points: got.points });
    chip.classList.remove('opening');
    void chip.offsetWidth;
    chip.classList.add('opening');
    this._boxTick();
    this.clearNotes();
    if (got.kind === 'n2o') {
      this.notify({ icon: 'gift', title: 'FREE BOX: N₂O START', text: 'Your next race starts with a full tank', duration: 3 });
      this.audio.coins(5);
    } else {
      this._flyCoins(chip, $('walletPts').parentElement, () => this._refreshWallet(true));
      this.notify({ icon: 'gift', title: `FREE BOX: +${fmtPts(got.points)}`, text: 'Another one in 4 hours', duration: 2.6 });
      this.audio.coins(7);
    }
    this.reminders?.plan();
  }

  /** Results: the player chose a rewarded ad to double the race's points. */
  async _doubleRewards() {
    const btn = $('rwDouble');
    const race = this.lastRace;
    if (!race || race.doubled || btn.disabled || this.rewardAnim !== race.token) return;
    btn.disabled = true;
    this.audio.init();
    this.audio.click();
    const { ok } = await CG.rewardedAd({
      onStart: () => this.audio.setHidden(true),
      onEnd: () => this.audio.setHidden(document.hidden),
    });
    if (this.rewardAnim !== race.token || this.state !== 'results') return; // already moved on
    if (!ok) {
      btn.classList.add('hidden');
      this.notify({ icon: 'target', title: 'NO AD RIGHT NOW', text: 'Your coins are safe — try again after another race', duration: 2.6 });
      return;
    }
    race.doubled = true;
    const pr = this.profile;
    const from = pr.points;
    pr.add(race.total);
    btn.classList.add('done');
    $('rwDoubleText').textContent = 'DOUBLED';
    this.audio.coins(9);
    const total = $('rwTotal');
    const t0 = performance.now();
    const step = (now) => {
      if (this.rewardAnim !== race.token || this.state !== 'results') return;
      const t = Math.min(1, (now - t0) / 900);
      const e = 1 - (1 - t) ** 3;
      total.textContent = fmtPts(race.total * (1 + e));
      this.goals.results.update(from + race.total * e);
      if (t < 1) requestAnimationFrame(step);
      else {
        // (nearer the next unlock now: races like this one, undoubled)
        this.goals.results.eta(goalEta(this.goals.results.goal, pr.points, race.total));
        $('garageBtn').classList.toggle('has-dot', pr.affordableUpgrades(this.player.livery.id).length > 0);
        setTimeout(() => this.rewardAnim === race.token && this.state === 'results' && this._offerUpgrade(), 500);
      }
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------ daily challenges
  /** The menu card and the phone chip / pop-up: today's three, and the next goal. */
  _renderChallenges() {
    const ch = this.challenges;
    if (!this.goals) return;
    ch.refresh(); // past midnight: the new three
    const html = chalRows(ch.rows());
    $('chalList').innerHTML = html;
    $('chalPopList').innerHTML = chalRows(ch.rows(), { go: true }); // (missions: a GO on each)
    const left = resetText();
    $('chalReset').textContent = `NEW IN ${left}`;
    const all = ch.doneCount === ch.list.length;
    const sweep = all ? 'ALL DONE — NEW ONES TOMORROW!' : `ALL 3 DONE: +${fmtPts(SWEEP_BONUS)} BONUS`;
    $('chalSweep').textContent = sweep;
    $('chalPopSweep').textContent = sweep;
    $('chalSweep').classList.toggle('all', all);
    $('chalPopSweep').classList.toggle('all', all);
    $('chalPopSub').textContent = `NEW IN ${left}`;
    $('chalChipN').textContent = `${ch.doneCount}/${ch.list.length}`;
    $('chalChip').classList.toggle('has-dot', ch.unseen);
    const goal = this.profile.nextGoal(LIVERIES[this.settings.livery].id);
    this.goals.menu.set(goal, this.profile.points);
    this.goals.pop.set(goal, this.profile.points);
  }

  _openChallenges() {
    this.audio.init();
    this.audio.click();
    this.challenges.markSeen();
    this._renderChallenges();
    $('chalPop').classList.remove('hidden');
  }

  _closeChallenges() {
    this.audio.click();
    $('chalPop').classList.add('hidden');
  }

  /** Mid-race: say so when this race completes a challenge (it pays at the finish). */
  /** A rival wrecked by the player: the star goals card back a moment, its bar moved on (till the goal is met). */
  _starCheck() {
    if (!STARS_ON || this.net || this.state !== 'race' || !this.rewards || !this.track?.layout?.id || this.track.layout.event) return; // (an event's race has no stars)
    const n = this.rewards.counts.autos;
    if (n === this.starWrecks) return;
    this.starWrecks = n;
    const id = this.track.layout.id;
    const goals = starGoals(id, this.laps, this.starDiff);
    const i = goals.findIndex((g) => g.id === 'wreck');
    const bits = this.profile.starBits(id, this.starDiff);
    if (i < 0 || (bits >> i) & 1 || n > goals[i].need) return;
    this.starCard.show(goals, bits, this.rewards.stats(), { hold: n >= goals[i].need ? 3.2 : 2.4, focus: i });
    if (n >= goals[i].need) this.audio.coins?.(4);
  }

  _challengeCheck() {
    if (this.state !== 'race' || !this.rewards || !this.chalCalled) return;
    for (const i of this.challenges.wouldComplete(this.rewards.stats())) {
      if (this.chalCalled.has(i)) continue;
      this.chalCalled.add(i);
      const c = this.challenges.list[i];
      this.notify({ icon: 'target', cls: 'chal', title: 'CHALLENGE COMPLETE!', text: `${c.text} — +${fmtPts(c.reward)} at the finish`, duration: 3 });
    }
  }

  /**
   * The results screen's challenges: drawn as they stood before the race,
   * then moved on to where the race left them (the bars fill, the ones it
   * completed flash).
   */
  _resultChallenges(before, fresh, delay) {
    const ch = this.challenges;
    const after = ch.rows();
    const list = $('rwChalList');
    const sameDay = before.length === after.length && before.every((c, i) => c.id === after[i].id);
    list.innerHTML = chalRows(sameDay ? before : after);
    $('rwChalDots').innerHTML = chalDots(sameDay ? before : after);
    $('rwChalReset').textContent = `NEW IN ${resetText()}`;
    if (!sameDay) return;
    const token = this.rewardAnim;
    setTimeout(() => {
      if (this.rewardAnim !== token || this.state !== 'results') return;
      list.querySelectorAll('.chal-row').forEach((li, i) => {
        const c = after[i];
        li.style.setProperty('--p', (c.progress / c.goal).toFixed(3));
        li.querySelector('.chal-prog').textContent = `${c.progress}/${c.goal}`;
        if (fresh.includes(i)) {
          li.classList.add('done', 'fresh');
          li.querySelector('.chal-ic use').setAttribute('href', '#i-check');
        }
      });
      $('rwChalDots').innerHTML = chalDots(after);
      if (fresh.length) this.audio.popup();
    }, delay);
  }

  /** A handful of coins flying from one element to another. */
  _flyCoins(fromEl, toEl, done) {
    const a = fromEl.getBoundingClientRect ? fromEl.getBoundingClientRect() : fromEl; // (or a rect)
    const b = toEl.getBoundingClientRect();
    const x0 = a.left + a.width / 2 - 15;
    const y0 = a.top + a.height / 2 - 15;
    const n = 8;
    for (let i = 0; i < n; i++) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      c.setAttribute('class', 'fly-coin');
      c.innerHTML = '<use href="#i-coin"/>';
      c.style.left = `${x0}px`;
      c.style.top = `${y0}px`;
      c.style.setProperty('--sx', `${(Math.random() - 0.5) * 140}px`);
      c.style.setProperty('--sy', `${-40 - Math.random() * 80}px`);
      c.style.setProperty('--dx', `${b.left + 18 - x0}px`);
      c.style.setProperty('--dy', `${b.top + b.height / 2 - 15 - y0}px`);
      c.style.setProperty('--d', `${i * 45}ms`);
      c.addEventListener('animationend', () => c.remove(), { once: true });
      document.body.appendChild(c);
    }
    setTimeout(done, 800 + n * 45);
  }

  // -------------------------------------------------------------- garage
  /** The upgrade garage: the player's auto side-on, a card on each part. */
  /** tab: 'guns' or 'drive' to open on (otherwise the one with something to buy). */
  openGarage(tab = null) {
    const lv = LIVERIES[this.settings.livery];
    if (!this.profile.owns(lv.id)) return;
    // (straight from the Doomsday fight's results: the home's city first, _leaveEventWorld)
    if (this.track?.layout?.event) {
      this.audio.init();
      this._leaveEventWorld().then(() => this.openGarage(tab));
      return;
    }
    this.audio.init();
    this.audio.click();
    this.state = 'garage';
    this.guide.hideNote();
    this.comms?.setMode('away');
    this.paused = false;
    this.autopilot = null;
    this.finishCine.end();
    CG.gameplayStop();
    ['menu', 'pause', 'results', 'upPop', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    $('soundHint').classList.add('hidden');
    this.clearNotes(); // banners would sit on the garage title
    this.hud.show(false);
    this.speedRing.mesh.visible = false;
    this.audio.silenceEngines();
    this.audio.startMusic('menu');
    this.crashes.reset();
    this.police.reset();
    this.combat.reset();
    this.policeHud.set(null);
    this.hud.signalCue(null);
    this.particles.clear();
    this.skids.clear();
    this.trails.clear();
    this.cornerGuide.clear();
    this.beam.mesh.visible = false;
    this.post.params.speedBlur = this.post.params.speedLines = this.post.params.aberration = 0;
    this._arrangeShowroom();
    this.garageT = 0;
    // (the tab with something to buy: the weapons one when only the guns or armour can be had)
    const ups = this.profile.affordableUpgrades(lv.id);
    if (tab) this.garage.setTab(tab);
    else if (ups.length && ups.every((k) => k === 'gun' || k === 'armour')) this.garage.setTab('guns');
    else if (ups.length) this.garage.setTab('drive');
    this.garage.open(lv);
  }

  updateGarage(dt) {
    const v = this.fleet[this.settings.livery];
    this.garageT += dt;
    // side-on from the auto's left (model +X), so its nose points to the left
    // of the screen, with a slow sway so it doesn't look like a still
    const a = v.heading + Math.PI / 2 - 0.3 + Math.sin(this.garageT * 0.35) * 0.1;
    const cam = this.camera;
    this._frameAuto(v, a, 46, this._garageRegion());
    this._showroomPose(v, dt);
    for (const veh of this.vehicles) veh.syncModel(dt);
    this.charms.update(dt, this.vehicles, cam);
    this.world.update(dt, cam, v.pos);
    this.pickups.update(dt, [], this.time, cam);
    this.particles.update(dt);
    // project each part for the leader lines
    cam.updateMatrixWorld();
    v.model.root.updateMatrixWorld(true);
    const anchors = {};
    for (const key of this.garage.keys) {
      const w = this._partWorld(v, key, this._tmpA || (this._tmpA = new THREE.Vector3()));
      w.project(cam);
      anchors[key] = { x: (w.x * 0.5 + 0.5) * this.width, y: (-w.y * 0.5 + 0.5) * this.height, visible: w.z < 1 };
    }
    this.garage.layout(anchors);
  }

  // ------------------------------------------------------- showroom camera
  /**
   * Frame the auto inside a free region of the screen (CSS px rect, whatever
   * the menu or garage UI leaves uncovered), on any screen shape: the camera
   * backs off until the auto fits, then the projection is shifted
   * (setViewOffset) so the auto sits in the middle of that region rather
   * than the middle of the screen.
   */
  _frameAuto(v, yaw, fov, region) {
    const cam = this.camera;
    const W = this.width;
    const H = this.height;
    const D = this._frameDist(region, fov);
    const cx = v.pos.x;
    const cy = v.pos.y + 0.95;
    const cz = v.pos.z;
    cam.position.set(cx + Math.sin(yaw) * D, cy + 0.55 + D * 0.08, cz + Math.cos(yaw) * D);
    // (never down in the ground: a mountain road's slopes, while it eases between views)
    const ground = this.world.groundAt?.(cam.position.x, cam.position.z);
    if (ground !== undefined && Number.isFinite(ground)) cam.position.y = Math.max(cam.position.y, ground + 1.0);
    cam.lookAt(cx, cy, cz);
    if (cam.fov !== fov) cam.fov = fov;
    const ox = W / 2 - (region.l + region.r) / 2;
    const oy = H / 2 - (region.t + region.b) / 2;
    cam.setViewOffset(W, H, ox, oy, W, H); // also updates the projection
  }

  /** How far from the auto the showroom camera stands for the auto to fill region (m). */
  _frameDist(region, fov) {
    const H = this.height;
    const rw = Math.max(80, region.r - region.l);
    const rh = Math.max(80, region.b - region.t);
    // the auto is ~3.2 m long and ~2.2 m tall seen three-quarter on
    const pxPerM = Math.min((0.82 * rh) / 2.3, (0.86 * rw) / 3.4, H / 4.4);
    const tanH = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    return THREE.MathUtils.clamp(H / (pxPerM * 2 * tanH), 4.5, 18);
  }

  /**
   * Which way the showroom camera looks at the auto from (a world yaw). Round
   * and round it as a rule; but where something stands in the way on some
   * sides (a mountain road's snow banks and the hillside: world.groundAt,
   * track.bankTop), to and fro across the widest arc it has a clear view
   * from, so it never sits behind a bank or inside the slope.
   */
  _showroomYaw(v, D, dt) {
    const base = v.heading + this.showroomAngle;
    if (!this.world.groundAt) return base;
    const place = `${this.track.layout.id}|${v.pos.x.toFixed(1)}|${v.pos.z.toFixed(1)}`;
    const key = `${place}|${D.toFixed(1)}`;
    if (this._arcKey !== key) {
      this._arcKey = key;
      this._arc = this._clearArc(v, D);
    }
    const arc = this._arc;
    if (!arc) {
      this.showYaw = undefined;
      return base;
    }
    // (sweeping 80% of the arc at about the orbit's own pace)
    const half = arc.w * 0.4;
    this.showSway = (this.showSway || 0) + (dt * 0.18) / Math.max(0.3, half);
    const want = arc.mid + Math.sin(this.showSway) * half;
    // (eased there: a resize or another arc never jumps; a new place starts there)
    if (this.showYaw === undefined || this._showPlace !== place) this.showYaw = want;
    else {
      const d = Math.atan2(Math.sin(want - this.showYaw), Math.cos(want - this.showYaw));
      this.showYaw += d * Math.min(1, dt * 2.5);
    }
    this._showPlace = place;
    return this.showYaw;
  }

  /** The widest arc (world yaw: { mid, w }) the showroom camera sees the auto clear from at D m; null if clear all round, or nothing worth it. */
  _clearArc(v, D) {
    const BINS = 72;
    const step = (Math.PI * 2) / BINS;
    const clear = [];
    for (let b = 0; b < BINS; b++) clear.push(this._showroomClear(v, b * step, D));
    if (clear.every(Boolean)) return null;
    // (the runs of clear bins, round the circle)
    let best = null;
    for (let b = 0; b < BINS; b++) {
      if (!clear[b] || clear[(b - 1 + BINS) % BINS]) continue;
      let n = 0;
      while (n < BINS && clear[(b + n) % BINS]) n++;
      if (!best || n > best.n) best = { b, n };
    }
    // (a sliver is no view to sway across: round and round as before)
    if (!best || best.n * step < THREE.MathUtils.degToRad(25)) return null;
    return { mid: (best.b + (best.n - 1) / 2) * step, w: (best.n - 1) * step };
  }

  /** Does the showroom camera at yaw, D m out, see the auto: above the ground, and over the ground and the banks between? */
  _showroomClear(v, yaw, D) {
    const g = this.world.groundAt;
    const t = this.track;
    const ax = v.pos.x;
    const az = v.pos.z;
    const ay = v.pos.y;
    const px = ax + Math.sin(yaw) * D;
    const pz = az + Math.cos(yaw) * D;
    const py = ay + 0.95 + 0.55 + D * 0.08;
    if (g(px, pz) > py - 1.0) return false;
    const pj = (this._clearPj ||= { index: 0, s: 0, d: 0, y: 0 });
    // (the sight lines to its middle and to its roof: both must be clear)
    for (const ty of [0.75, 1.7]) {
      let hint = v.proj?.index ?? -1;
      for (let k = 1; k < 24; k++) {
        const f = k / 24;
        const x = ax + (px - ax) * f;
        const z = az + (pz - az) * f;
        const y = ay + ty + (py - ay - ty) * f;
        if (g(x, z) > y - 0.15) return false;
        if (!t.bankTop) continue;
        t.project(x, z, hint, pj);
        hint = pj.index;
        const e = Math.abs(pj.d) - t.hwAt(pj.index);
        if (e < 0.3 || e > 4.5) continue;
        const crest = (pj.d < 0 ? t.bankTop.L : t.bankTop.R)[pj.index];
        if (crest && t.y[pj.index] + crest > y - 0.1) return false;
      }
    }
    return true;
  }

  /** Rect of an element (CSS px) or null when it is not laid out. */
  _rect(id) {
    const el = typeof id === 'string' ? $(id) : id;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  }

  /** Screen space the home screen leaves for the auto. */
  _menuRegion() {
    const W = this.width;
    const H = this.height;
    // (ui/home.js writes the space the route leaves)
    const st = $('menu').style;
    const r = ['l', 'r', 't', 'b'].map((k) => parseFloat(st.getPropertyValue(`--region-${k}`)));
    if (r.every(Number.isFinite) && r[1] - r[0] > 40 && r[3] - r[2] > 40) return { l: r[0], r: r[1], t: r[2], b: r[3] };
    const panel = this._rect(document.querySelector('.home-sidebar'));
    if (W / H <= 0.8) {
      const logo = this._rect(document.querySelector('.home-top'));
      const dock = this._rect(document.querySelector('.home-dock'));
      const menuStyle = $('menu').style;
      const top = parseFloat(menuStyle.getPropertyValue('--home-preview-top'));
      const bottom = parseFloat(menuStyle.getPropertyValue('--home-preview-bottom'));
      return { l: 12, r: W - 12, t: Number.isFinite(top) ? top : (logo?.bottom ?? 140) + 12, b: Number.isFinite(bottom) ? bottom : (dock?.top ?? H * 0.5) - 10 };
    }
    // The homepage controls occupy the left column at every screen size.
    return { l: panel ? Math.min(panel.right + 8, W * 0.65) : W * 0.4, r: W - 8, t: 20, b: H - 20 };
  }

  /** Screen space the multiplayer panel leaves for the auto. */
  _lobbyRegion() {
    const W = this.width;
    const H = this.height;
    const panel = this._rect(document.querySelector('.lobby-panel'));
    // portrait: above the panel; landscape: to its right
    if (W / H <= 0.8) return { l: 0, r: W, t: 16, b: panel ? panel.top + 12 : H * 0.45 };
    // (wide screens: the room chat is docked on the right)
    const dock = document.body.classList.contains('chat-docked') ? this._rect('chat') : null;
    return { l: panel ? panel.right : W * 0.4, r: dock ? Math.max(dock.left - 8, (panel?.right || 0) + 120) : W, t: 20, b: H - 20 };
  }

  /** Screen space the upgrade cards leave for the auto. */
  _garageRegion() {
    const W = this.width;
    const H = this.height;
    const top = this._rect(document.querySelector('.gar-top'));
    const t = top ? top.bottom + 8 : 70;
    const cardGrid = document.querySelector('.gar-cards');
    const grid = this._rect(cardGrid);
    if (grid && getComputedStyle(cardGrid).display === 'grid') {
      return { l: 12, r: W - 12, t, b: Math.max(t + 80, grid.top - 22) };
    }
    const cards = [...document.querySelectorAll('.up-card')].map((c) => this._rect(c)).filter(Boolean);
    if (this.width / this.height < 0.8) {
      const b = cards.length ? Math.min(...cards.map((r) => r.top)) - 34 : H * 0.5;
      return { l: 0, r: W, t: t + 26, b }; // room above for the part names
    }
    const bottom = this._rect(document.querySelector('.gar-bottom'));
    const left = cards.filter((r) => r.left < W / 2);
    const right = cards.filter((r) => r.left >= W / 2);
    return {
      l: left.length ? Math.max(...left.map((r) => r.right)) + 10 : 0,
      r: right.length ? Math.min(...right.map((r) => r.left)) - 10 : W,
      t,
      b: bottom ? bottom.top - 6 : H - 60,
    };
  }

  /** World position of the part a garage card points at. */
  _partWorld(v, key, out) {
    const m = v.model;
    if (key === 'handling') return m.frontWheel.getWorldPosition(out);
    return v.localToWorld(PART_ANCHORS[key], out);
  }

  /** A little hop after an upgrade or unlock (showroom only). */
  _showroomPose(v, dt) {
    // (the auto on show never dissolves at the lens: the showroom camera stands within a couple of
    // metres of its front wheel, and the dither crawling over it read as a flickering tyre)
    v.model.lens.value = 0;
    if (!this.showroomHop) return;
    this.showroomHop = Math.max(0, this.showroomHop - dt * 2.2);
    const h = this.showroomHop;
    v.pos.y = v.track.frameAt(9).y + Math.sin((1 - h) * Math.PI) * 0.35 * h;
    v.renderPos.copy(v.pos);
  }

  _onUpgraded(key) {
    const v = this.fleet[this.settings.livery];
    this.audio.upgrade();
    this.showroomHop = 1;
    const at = this._partWorld(v, key, new THREE.Vector3());
    const col = { topSpeed: new THREE.Color(2.2, 0.9, 0.4), accel: new THREE.Color(0.4, 1.6, 2.2), handling: new THREE.Color(0.5, 2.2, 0.8), gun: new THREE.Color(2.2, 0.5, 0.3), armour: new THREE.Color(1.4, 1.6, 2.2) }[key];
    this.particles.burst(at, col, 50);
    this.particles.sparks(at, 10);
    const sc = at.clone().project(this.camera);
    const label = UPGRADES.find((st) => st.key === key).label;
    this.garage.pop(`${label} UP!`, (sc.x * 0.5 + 0.5) * this.width, (-sc.y * 0.5 + 0.5) * this.height - 20);
    if (this.profile.level(v.livery.id, key) === MAX_LEVEL) this.notify({ icon: 'unlock', title: `${label} MAXED!`, text: `${v.livery.name} is fully tuned in ${label.toLowerCase()}`, duration: 2.6 });
  }

  // --------------------------------------------------------- online races
  /**
   * The portal's settings, now and whenever they change (CrazyGames): its own
   * mute (muteAudio), and chat switched off (disableChat: a younger player, or
   * their own choice there), which takes every kind of chat away, voice too
   * (CommsUI.setAllowed).
   */
  _platformSettings(st) {
    this.audio.setPlatformMuted(!!st.muteAudio);
    this.chatAllowed = !st.disableChat;
    this.comms?.setAllowed(this.chatAllowed);
  }

  /**
   * Racing friends over the network (see src/net/ and server/). In a room
   * the game has a 'lobby' state (the showroom behind the room screen); a
   * race runs through the usual countdown → race → finished → results
   * states with `this.net` set: only the player's own auto is simulated
   * here, friends' autos follow the poses their browsers stream.
   */
  _initMultiplayer(url) {
    const mp = (this.mp = new Multiplayer(url));
    // (an event's auto online only with its winner's pass: server/app/prizes.py)
    mp.passFor = (id) => this.profile?.passFor(id) || null;
    mp.ownedTracks = () => this.profile.allOwnedTracks(); // (a host's Random race is on one of them)
    $('mpBtn').classList.remove('hidden');
    // the Online screen's banner keeps its room only where one can be shown (styles.css .lobby-ad).
    // Never an ad-sounding class on a screen: ad blockers' generic rules (EasyList ##.has-ad)
    // hid the whole Online screen when this was 'has-ad' (a player's email, 22 Dec 2026)
    $('lobby').classList.toggle('has-foot', !!SLOTS.lobby && ownSite());
    // the "new update" card (chat and voice chat): only where there is multiplayer to try
    this.news = new NewsCard({ mode: linkMode(ownSite() || localSite(), location.hostname), onClose: () => this._newsGone() });
    // (our own site: the Android app on Google Play, on Android phones and on computers; Indonesia's card had computers until 22 Dec)
    offerAndroidTest(this.news, { mode: linkMode(ownSite() || localSite(), location.hostname), fromApp: () => document.documentElement.classList.contains('from-app') });
    this.chat = new ChatLog();
    this.voice = new VoiceChat(mp, { onChange: (what) => this._onVoice(what), audioCtx: () => this.audio.ctx });
    // blocking and reporting other racers (the ⋯ menu): whoever is blocked is silent too
    this.blocking = new Blocking(mp, { onChange: () => this._onBlocks() });
    this.voice.hushedBy = (pid) => this.blocking.has(pid);
    this.playerMenu = new PlayerMenu({
      mp,
      blocking: this.blocking,
      click: () => this.audio.click(),
      onReport: (reason) => track('player_report', { reason }),
      note: (text) => this.comms.note(text),
    });
    this.lobby = new LobbyUI(mp, {
      store,
      audio: this.audio,
      goWord: () => this._goWord(),
      livery: () => this._netLivery(),
      onCycleAuto: (dir) => this.cycleOwned(dir),
      onBack: () => this.enterMenu(),
      link: (pin) => this._roomLink(pin),
      onJoined: (resumed) => this._onJoined(resumed),
      ownsCity: (id) => this.profile.ownsCity(id),
      onLockedCity: (id) => this.cityUnlockUI.open(id),
      ownsTrack: (id) => this.profile.ownsTrack(id),
      onLockedTrack: (id, button) => this.cityUnlockUI.openTrack(id, button),
      voice: this.voice,
      onMute: (pid) => this._muteFriend(pid),
      blocking: this.blocking,
      onPlayer: (pid) => this.playerMenu.open(pid),
      // (game.beforeOnline: the Android app's chat rules, the first time online, src/app/chatRules.js)
      beforeOnline: () => this.beforeOnline?.() ?? true,
      // the first screen showing: its banner (our own site only; none where the panel had no room for it)
      onEntry: () => {
        this.prizeNet?.sync();
        if ($('lobby').querySelector('.lobby-panel').dataset.foot !== 'off') showAd($('lobbyAd'), SLOTS.lobby);
        showAd($('lobbyAdTop'), SLOTS.lobby);
      },
    });
    // the Online screen up but not drawn (an ad blocker's rule hid it, as ##.has-ad did on 22 Dec):
    // a box says so, and how to fix it (ui/screenHelp.js)
    this.screenHelp = new ScreenHelp({
      shown: () => this.state === 'lobby' && this.lobby.visible,
      parts: () => {
        const view = ['lobbyEntry', 'lobbyRoom'].map((id) => $(id)).find((el) => !el.classList.contains('hidden'));
        return [$('lobby'), $('lobby').querySelector('.lobby-panel'), view].filter(Boolean);
      },
      onBack: () => this.enterMenu(),
    });
    this.comms = new CommsUI({
      mp,
      chat: this.chat,
      voice: this.voice,
      hud: this.hud,
      audio: this.audio,
      lobby: this.lobby,
      autoOf: (pid) => this.net?.byPid.get(pid) || null,
      flash: (text) => this.lobby.flash(text, 'warn'),
      blocking: this.blocking,
      onPlayer: (pid, who) => this.playerMenu.open(pid, who),
    });
    this.comms.setAllowed(this.chatAllowed !== false); // (the portal's word on chat, if it has given one)
    // on CrazyGames, rooms show the player's username (friends recognise it)
    this.accountReady = CG.username().then((name) => {
      if (!name) return;
      this.cgUser = name; // (Rani's hello on CrazyGames: _ownName)
      this.lobby.setAccountName(name);
    });
    // a friend's invite accepted while the game is already open: that room
    CG.onJoinRoom((params) => {
      const pin = inviteRoom(params);
      if (this.mp.room?.pin === pin) return; // already there
      if (!isPin(pin) && this.mp.inRoom) {
        // don't pull anyone out of their room (or race) for a broken invite
        this.notify({ icon: 'friends', title: 'INVITE', text: 'That invite isn’t a room PIN — ask your friend for theirs', duration: 3.5 });
        return;
      }
      if (this.mp.inRoom) this.mp.leave();
      this._openInvite(pin);
    });
    mp.on('room', (room) => this._onRoom(room))
      .on('status', (st) => this._onNetStatus(st))
      .on('prepare', (m) => this._onPrepare(m))
      .on('go', (m) => {
        if (this.net?.id === m.race) this.net.goAt = m.at;
      })
      .on('state', (pid, d) => this.net?.drivers.get(pid)?.push(d, this.mp.serverNow()))
      .on('bots', (m) => this._onNetBots(m))
      .on('horn', (pid) => {
        const v = this.net?.byPid.get(pid);
        if (v && !v.absent && this.state !== 'results') this._rivalHorn(v);
      })
      .on('crash', (pid, by, d) => this.crashes.onNet(pid, by, d))
      .on('cops', (pid, d) => this.police.onNet(pid, d))
      .on('gun', (pid, to, d) => this.combat.onNet(pid, to, d))
      .on('finish', (m) => this._onNetFinish(m))
      .on('results', (m) => this._onNetResults(m))
      .on('left', (pid, reason) => this._onNetLeft(pid, reason))
      .on('kicked', () => this._netExit('The host removed you from the room', true))
      .on('update', (m) => this.updates.server(m))
      .on('lost', () => (this.updates.serverUpdating ? this.updates.server({ now: true }) : this._netExit('Lost the connection to the room — join again with the PIN')))
      .on('error', (err) => this.lobby.flash(err.message))
      .on('welcome', (m) => {
        this.comms.onWelcome(m);
        this.blocking.onWelcome(m.room); // (after the chat: the keys go back, the server says who is blocked)
      })
      .on('chat', (m) => this.comms.onChat(m))
      .on('chatno', (c, why) => this.comms.onRefused(c, why))
      .on('blocked', (m) => this.blocking.onBlocked(m))
      .on('reported', (m) => this.playerMenu.onReported(m))
      .on('chatoff', () => this.comms.onChatOff())
      .on('rtc', (pid, d) => this.voice.onRtc(pid, d))
      .on('ice', (servers) => this.voice.onIce(servers));
  }

  /** Someone was blocked or unblocked: their chat goes (or comes back), and the racers list says so. */
  _onBlocks() {
    this.comms.onBlocks();
    if (this.lobby.visible) this.lobby.render();
  }

  /** Voice chat changed (joined, a friend connected, a mic muted, someone talking…). */
  _onVoice(what) {
    if (what === 'talk') return this.comms.talk();
    this.comms.renderVoice();
    if (what !== 'blocked' && this.lobby.visible) this.lobby.render();
  }

  /** Mute (or unmute) a friend, here only: their chat disappears and their voice goes quiet. */
  _muteFriend(pid) {
    const muted = !this.voice.mutedPids.has(pid);
    this.voice.muteFriend(pid, muted);
    this.audio.click();
    this.lobby.render();
    this.comms.renderLog();
    const name = this.mp.player(pid)?.name || 'That racer';
    this.lobby.flash(muted ? `${name} is muted: you won’t see their chat or hear them` : `${name} is unmuted`, 'warn');
  }

  /**
   * The multiplayer screen, from the menu (or an invite link, with its PIN).
   * opts.create: open a new room at once (CrazyGames instant multiplayer).
   */
  openLobby(pin = '', opts) {
    if (!this.mp) return;
    this.audio.init();
    this.audio.click();
    this.enterLobby();
    if (!this.mp.inRoom) this.lobby.openEntry(pin, opts);
  }

  enterLobby() {
    if (!this.mp) return this.enterMenu();
    if (RACING.has(this.state) || this.state === 'results') this.clearNotes();
    this._toShowroom('lobby');
    const room = this.mp.room;
    if (room) this._applyLook(room.settings.time, room.settings.weather === 'rain');
    // Play Online, the room's race on without this player (over the line, back from
    // the garage, back after a dropped connection): a seat in the next race now,
    // not once everyone still in this one is over the line (the user's rule)
    if (room?.public && room.phase !== 'lobby' && this.mp.supports('next')) this._moveOn();
    this.lobby.show(true);
    this.screenHelp?.watch();
    this.updates?.raceOver();
  }

  /**
   * The results' NEXT RACE (BACK TO ROOM with friends), or its countdown run
   * out: the room's screen, and in Play Online the next race from there.
   */
  _toNextRace(auto = false) {
    if (this.state !== 'results') return;
    if (!auto) this.audio.click();
    this.enterLobby();
  }

  /**
   * Play Online: on to the next race while the room's race goes on without this
   * player. The server seats them in a room waiting for its race, or a new one
   * (its welcome takes the page across: the Play Online screen shows who is in
   * and the clock). Refused or unanswered (a new version of the server on its
   * way), they stay for this room's next race, as before.
   */
  async _moveOn() {
    if (this.mp.moving) return;
    const going = this.mp.next().catch(() => {}); // (refused or unanswered: this room's next race, then)
    if (this.lobby.visible) this.lobby.render(); // ("Finding a race…")
    await going;
    if (this.lobby.visible) this.lobby.render();
  }

  /**
   * Opened from an invite link: straight into that room. Launched as a
   * CrazyGames instant multiplayer game: straight into a new room, so
   * friends can join at once.
   */
  async _joinPendingRoom() {
    if (!this.booted || !$('daily').classList.contains('hidden')) return;
    const pin = this.pendingRoom;
    const instant = this.instantRoom;
    if (!pin && !instant) return;
    this.pendingRoom = null;
    this.instantRoom = false;
    await this.accountReady; // join under the CrazyGames username
    if (pin) this._openInvite(pin);
    else this.openLobby('', { create: true });
  }

  /** Into the room an invite points at, or say why not (an old or broken invite). */
  _openInvite(pin) {
    if (isPin(pin)) this.openLobby(pin);
    else {
      this.openLobby();
      this.lobby.notice('That invite isn’t a room PIN — ask your friend for their 4-digit PIN', 'err');
    }
  }

  _roomLink(pin) {
    const cg = CG.inviteLink({ room: pin }); // on CrazyGames, a link to the game page
    if (cg) return cg;
    const url = new URL(location.origin + location.pathname);
    url.searchParams.set('room', pin);
    return url.href;
  }

  /** Keep ?room=PIN in the address bar while in a room, so a reload comes back. */
  _roomUrl(pin) {
    try {
      const url = new URL(location.href);
      if (pin) url.searchParams.set('room', pin);
      else url.searchParams.delete('room');
      if (url.href !== location.href) history.replaceState(history.state, '', url);
    } catch {
      /* sandboxed iframe */
    }
  }

  _onJoined(resumed) {
    // came back after a reload while a race was on: that race is lost to us
    if (resumed && this.mp.player(this.mp.me)?.inRace && !this.net) this.mp.retire();
  }

  _onRoom(room) {
    if (room) {
      this.lastPin = room.pin; // to offer it again if the connection is lost
      this.lastPublic = !!room.public; // (a Play Online room has no PIN to offer: search again)
      this.onOwnRoom?.(room); // (RACE TOGETHER: the crew hears of it, ui/crew/)
    }
    // into a room: the music goes to its multiplayer level (low, for voice chat); out of it, back
    if (!!room !== !!this.musicInRoom) {
      this.musicInRoom = !!room;
      const s = this.settings;
      this.audio.setVolume('music', room ? s.musicVolMp : s.musicVol, { unmute: false });
      this.settingsUI?.refresh();
    }
    this.voice.reconcile(room); // (out of the room: out of voice)
    if (!room) {
      this.comms.reset();
      this.blocking.reset();
      this.playerMenu.close();
    } else {
      this.comms.pruneGone(room); // (Play Online: whoever has left took what they said with them)
      this.comms.layout();
      this.comms.renderVoice();
      this._watchLost(room);
    }
    // (a Play Online room: nothing to invite anyone into, nor to come back to by its address)
    this._platformRoom(room?.public ? null : room);
    document.body.classList.toggle('mp', !!room);
    this._roomUrl(room && !room.public ? room.pin : null);
    if (this.lobby.visible) this.lobby.render();
    // the host's time of day and weather show in everyone's showroom
    if (room && this.state === 'lobby' && room.phase === 'lobby') this._applyLook(room.settings.time, room.settings.weather === 'rain');
    this._gridSync();
  }

  /**
   * On the grid with no word of the lights: `go` is said once, and a browser
   * whose connection was down just then, or that was still building the city
   * when the race ended, waited here for good (the user, 22 Dec 2026: one laptop
   * raced, the other sat on "Waiting for the others…"). The room says how the
   * race stands: on already (off we go, late) or over (back to the room).
   */
  _gridSync() {
    const net = this.net;
    const room = this.mp.room;
    if (!net || !room || net.goAt || this.state !== 'countdown') return;
    // (`go` always comes before the room's own word of it, and a race's `prepare` before
    // the room's: an older race in the room is only news still on its way)
    if (room.race > net.id || (room.race === net.id && room.phase === 'lobby')) this._raceGone('It ended before you got to the start');
    // (goAt: a server from before 22 Dec doesn't say; the lights go now, then)
    else if (room.race === net.id && room.phase === 'racing') net.goAt = room.goAt || this.mp.serverNow();
  }

  /** The room's race is over without this player: back to the room. */
  _raceGone(text) {
    this.enterLobby();
    this.clearNotes();
    this.notify({ icon: 'friends', title: 'RACE OVER', text, duration: 4 });
  }

  /**
   * Tell CrazyGames which room the player is in, so friends can join from
   * its UI: joinable while the room waits in the lobby and has a free seat.
   */
  _platformRoom(room) {
    const joinable = !!room && room.phase === 'lobby' && room.players.length < room.max;
    const key = room ? `${room.pin}:${joinable}` : null;
    if (key === this.platformRoomKey) return;
    if (room) CG.updateRoom(room.pin, joinable, { room: room.pin });
    else CG.leftRoom();
    this.platformRoomKey = key;
  }

  _onNetStatus(st) {
    if (this.lobby.visible) this.lobby.render();
    this.voice.onStatus(st);
    if (!this.net) return;
    const racing = this.state === 'race' || this.state === 'countdown';
    if (st === 'reconnecting' && racing) this.hud.toast('RECONNECTING…');
    if (st !== 'online') return;
    if (racing && !this.mp.player(this.mp.me)?.inRace) {
      // back from another app (or a long drop) and the race went on without
      // this player: there is nobody left to race, so back to the room
      this._raceGone('The race ended while you were away');
    } else if (racing) {
      this.hud.toast('BACK ONLINE');
      // (on the grid, but said so with the connection down: the others are waiting to hear it)
      if (this.state === 'countdown' && !this.net.goAt) this.mp.loaded(this.net.id);
    }
    // crossed the line with the connection down: the server still has to hear
    // of it, or the room waits and lists a DNF (it ignores one it already has)
    // (not while the next city is built: that finish was the last race's; before the first race, no player yet)
    else if (this.state !== 'loading' && this.player?.finished) this.mp.finish(this.net.id, this.player.finishTime, this.player.bestLap);
  }

  /**
   * Out of Play Online (quit mid-race, or Leave after one): out of the room
   * altogether, back on the Multiplayer screen (not the room: they're done with
   * it), to search again or play with friends.
   */
  _quitPlayOnline() {
    this.audio.click();
    this.mp.leave();
    this.enterLobby();
    this.lobby.notice('');
  }

  /** Kicked, or the connection could not be won back. */
  _netExit(text, toMenu = false) {
    const pin = this.lastPublic ? '' : this.lastPin;
    if (this.lastPublic && !toMenu) text = text.replace(/ — join again with the PIN$/, ' — tap FIND RACE to race again');
    if (toMenu) this.enterMenu();
    else {
      this.enterLobby();
      this.lobby.openEntry();
      if (pin) $('mpPin').value = pin;
    }
    this.clearNotes();
    this.notify({ icon: 'friends', title: toMenu ? 'REMOVED' : 'OFFLINE', text, duration: 4 });
  }

  /** In the lobby: switch to the next auto you own. */
  cycleOwned(dir) {
    const n = LIVERIES.length;
    let i = this.settings.livery;
    for (let k = 0; k < n; k++) {
      i = (i + dir + n) % n;
      if (this.profile.owns(LIVERIES[i].id) && this._netLivery(i) === LIVERIES[i].id) break;
    }
    this.settings.livery = i;
    this._saveSettings();
    this._arrangeShowroom();
    this.audio.init();
    this.audio.horn(0.6);
    this.mp.setLivery(this._netLivery(i));
    this.lobby.render();
  }

  /**
   * The auto to race online: the one picked, but an event's prize only with its pass (the
   * race server seats nobody in one without it: Dilli Classic, as everyone would see it).
   */
  _netLivery(i = this.settings.livery) {
    const lv = LIVERIES[i] || LIVERIES[0];
    return lv.reward && !this.profile?.passFor(lv.id) ? LIVERIES[0].id : lv.id;
  }

  /** The host pressed START: build the track and line up on the grid. */
  async _onPrepare(m) {
    if (!this.mp?.inRoom) return;
    this.cityUnlockUI?.close();
    if (this.raceSetupUI?.isOpen) this.raceSetupUI.close();
    // whatever this player was looking at, the race is on
    this.clearNotes();
    ['menu', 'lobby', 'pause', 'results', 'upPop', 'daily', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    this.garage.close();
    this.rewardAnim = null;
    this._endNetRace();
    this.net = { id: m.race, goAt: 0, drivers: new Map(), byPid: new Map(), results: null, waitT: 0, nextSend: 0 };
    this._applyLook(m.time, m.weather === 'rain');
    await this.loadTrack(trackIndex(m.track));
    if (this.net?.id !== m.race) return; // left the room while the city was built
    this._beginNetRace(m);
    this.mp.loaded(m.race);
    this._gridSync(); // (what happened in the room while the city was built)
  }

  _beginNetRace(m) {
    const net = this.net;
    const me = this.mp.me;
    const lvIdx = (id) => Math.max(0, LIVERIES.findIndex((lv) => lv.id === id));
    const mine = m.players.find((pl) => pl.pid === me);
    const p = (this.player = this.fleet[mine ? lvIdx(mine.livery) : this.settings.livery]);
    const taken = new Set([p]);
    net.byPid.set(me, p);
    p.pid = me;
    for (const pl of m.players) {
      if (pl.pid === me) continue;
      const v = this._raceAuto(lvIdx(pl.livery), taken);
      taken.add(v);
      v.name = pl.name;
      v.pid = pl.pid;
      v.remote = true;
      v.isPlayer = true; // a person: picks up every N2O canister it drives through
      v.stats = v.livery.stats; // (their upgrades live in their own browser)
      v.skill = 1;
      v.gripMul = 1;
      net.byPid.set(pl.pid, v);
      net.drivers.set(pl.pid, new RemoteDriver(v, this.track));
    }
    for (const v of this._allAutos()) v.model.root.visible = taken.has(v);
    this.vehicles = m.grid.map((pid) => net.byPid.get(pid)).filter(Boolean);
    net.grid = m.grid; // (the start line's places: see _backToStart)
    this.ai = new Map();
    this.autopilot = null;
    this.finishCine.end();
    p.remote = false;
    p.isPlayer = true;
    p.name = 'You';
    p.stats = this.profile.statsFor(p.livery.id); // with the player's upgrades
    p.skill = 1;
    p.gripMul = 1;
    this.laps = this.track.sprint ? 1 : m.laps;
    // Play Online: the bots this browser drives for the room (told while the city was built)
    if (this.netBots?.race === m.race) this._driveBots(this.netBots.own);
    this._startGrid(this.vehicles, this.laps, 'normal');
  }

  /**
   * Play Online: the police caught a bot this browser drives: back on the start
   * line with every lap to race again, as anyone online is (_backToStart), and
   * the room is told it was busted (its police's last word, Police._caught).
   */
  botBusted(v) {
    this.police.dropBotChase(v);
    const race = this.race;
    if (!this.net || !race || !v?.netBot) return;
    if (v.crash) v.endCrash();
    this.combat.mend(v);
    const at = this._startSpot(this.crashes._pidOf(v), v);
    v.place(at.s, at.d);
    v.lapsDone = 0;
    v.lapStart = race.time;
    v.lapTimes = [];
    v.lapBlind = false;
    v.nitroActive = false;
    v.wrongWay = 0;
    v.policeHeld = false;
    const drv = this.ai.get(v);
    if (drv) Object.assign(drv, { ramT: 0, stuckTime: 0, backUp: 0, attack: null, nudgeT: 0 });
    if (this.state === 'race') this.notify({ icon: 'siren', cls: 'cop', title: `${(v.name || 'A racer').toUpperCase()} BUSTED!`, text: 'Caught by the police — back to the start', duration: 2.6 });
    this.botSay(v, 'busted');
  }

  /**
   * Play Online: a bot this browser drives says something now and then (quick
   * chat, never typed), as people do: after flipping the player, a hard bump,
   * going past, being wrecked or busted. By its character, a few times a race
   * at most; the server has it say a word at the start and the finish too.
   */
  botSay(v, event) {
    if (!this.net || !v?.netBot || !this.mp?.supports('chat')) return;
    const lines = BOT_LINES[event];
    if (!lines) return;
    const now = performance.now();
    if (now - (v.netChatAt ?? -1e9) < BOT_CHAT_GAP || (v.netChats || 0) >= BOT_CHAT_MAX) return;
    if (Math.random() > (BOT_SAY[event] ?? 0.2) * (personaOf(v.persona).chatty ?? 1)) return;
    const [k, i] = lines[Math.floor(Math.random() * lines.length)];
    v.netChatAt = now;
    v.netChats = (v.netChats || 0) + 1;
    const pid = this.crashes._pidOf(v);
    const race = this.net.id;
    setTimeout(() => {
      if (this.net?.id === race && v.netBot) this.mp.chat({ t: 'chat', k, i, as: pid });
    }, 400 + Math.random() * 1600);
  }

  /** Play Online: the server says which of the room's bots this browser drives (at the start, or taking over). */
  _onNetBots(m) {
    this.netBots = m;
    if (this.net?.id === m.race && this.net.byPid.size) this._driveBots(m.own);
  }

  /**
   * Drive these bots ([{ pid, skill }]) here: the single-player AI at the wheel,
   * streamed to the room with our own pose (_sendPose); any we drove and no
   * longer do go back to being drawn from the room's poses. They look like
   * every other racer here too (name tags: v.netBot).
   */
  _driveBots(own) {
    const net = this.net;
    const mine = new Map((Array.isArray(own) ? own : []).map((b) => [b.pid, b]));
    for (const [pid, v] of net.byPid) {
      if (v === this.player) continue;
      const bot = mine.get(pid);
      if (bot && !v.netBot) {
        v.netBot = true;
        v.remote = false;
        v.isPlayer = false; // (a rival's mind: AIDriver)
        // (its character: how it races, and how far its auto has been upgraded)
        const persona = personaOf(bot.persona);
        v.persona = bot.persona || 'simple';
        v.stats = tunedStats(v.livery, persona.tuned ?? 0);
        v.absent = false;
        v.netFinSent = !!v.finished; // (over the line already: the room knows)
        const midRace = (this.race?.time || 0) > 0 && this.state !== 'countdown';
        if (midRace) {
          v.lapBlind = true; // (part-way round a lap: no time for it)
          v.lapStart = this.race.time;
        }
        net.drivers.delete(pid);
        const skill = ['easy', 'normal', 'hard'].includes(bot.skill) ? bot.skill : 'normal';
        const drv = new AIDriver(v, this.track, this.racing, Math.random, skill);
        drv.applyPersona({ ...persona, skill });
        drv.laps = this.track.sprint ? 1 : this.laps;
        drv.t = Math.max(0, this.race?.time || 0);
        this.ai.set(v, drv);
      } else if (!bot && v.netBot) {
        v.netBot = false;
        v.remote = true;
        v.isPlayer = true;
        v.skill = 1;
        v.gripMul = 1;
        this.ai.delete(v);
        if (!v.gone) net.drivers.set(pid, new RemoteDriver(v, this.track));
      }
    }
  }

  /** An auto of livery `idx` not in `taken` (a second one is built if needed). */
  _raceAuto(idx, taken) {
    const base = this.fleet[idx];
    if (!taken.has(base)) return base;
    let v = this.extraAutos.find((a) => a.livery === base.livery && !taken.has(a));
    if (!v) {
      v = this._buildVehicle(base.livery, LIVERIES.length + this.extraAutos.length);
      this.extraAutos.push(v);
    }
    v.track = this.track;
    return v;
  }

  /** Online the lights follow the server clock, so they go green together. */
  _netCountdown(dt) {
    const net = this.net;
    if (!net.goAt) {
      this.race.countdown = 99; // until everyone has built the city
      net.waitT += dt;
      // (more than a moment: GET READY in the middle, who for, and the seconds to the lights)
      if (net.waitT > GRID_WAIT_SHOW) this.hud.gridWait(this._gridText());
      return;
    }
    this.hud.gridWait(null); // (the lights are coming: the 3-2-1 has the middle)
    this.race.countdown = (net.goAt - this.mp.serverNow()) / 1000 + 0.9;
  }

  /**
   * On the grid, waiting for someone still building the city: who (a friends'
   * room names them; Play Online doesn't, a bot is never waited for) and the
   * seconds to the lights at the latest (the server's `goBy`: a few in Play
   * Online, after which anyone still on the way starts late).
   */
  _gridText() {
    const room = this.mp.room;
    const names = (room?.loading || []).filter((pid) => pid !== this.mp.me).map((pid) => this.mp.player(pid)?.name).filter(Boolean);
    const who = names.length ? `Waiting for ${nameList(names)}` : 'Waiting for the others';
    const secs = room?.phase === 'loading' && room.goBy ? Math.ceil((room.goBy - this.mp.serverNow()) / 1000) : 0;
    return secs > 0 ? `${who} · ${secs}` : `${who}…`;
  }

  /** Stream the player's auto to the others (see RemoteDriver.POSE), and the bots this browser drives. */
  _sendPose() {
    const net = this.net;
    const p = this.player;
    const now = this.mp.serverNow();
    if (net.sentFrozen && !p.frozen) net.nextSend = 0; // (the lights went green: the others see us go at once)
    if (now < net.nextSend) return;
    net.nextSend = Math.max((net.nextSend || now) + (p.frozen ? POSE_EVERY_IDLE : POSE_EVERY) * 1000, now);
    net.sentFrozen = p.frozen;
    // (the pose is the last physics step's, a little before this frame)
    const at = now - this.acc * 1000;
    let bots = null;
    for (const [pid, v] of net.byPid) {
      if (!v.netBot || v.gone) continue;
      (bots ||= []).push([pid, this._poseOf(v, at)]);
    }
    this.mp.sendState(this._poseOf(p, at), bots);
  }

  /** One auto's pose at time `at` (RemoteDriver.POSE's numbers). */
  _poseOf(v, at) {
    const dts = v.netSentAt ? (at - v.netSentAt) / 1000 : 0;
    const yawRate = dts > 0.001 && dts < 1 ? wrapAngle(v.heading - v.netSentHeading) / dts : 0;
    v.netSentAt = at;
    v.netSentHeading = v.heading;
    const r = (x, k = 100) => Math.round(x * k) / k;
    const flags = (v.controls.throttle > 0 ? FLAG.throttle : 0) | (v.controls.brake > 0 ? FLAG.brake : 0) | (v.nitroActive ? FLAG.nitro : 0) | (v.driftAmt > 0.5 ? FLAG.drift : 0) | (v.air ? FLAG.air : 0);
    return [
      Math.round(at),
      r(v.pos.x),
      r(v.pos.y),
      r(v.pos.z),
      r(v.heading, 1000),
      r(v.vx),
      r(v.vz),
      r(v.speed),
      r(yawRate, 1000),
      r(v.steerSmooth),
      r(v.slip, 1000),
      flags,
      r(v.progress, 10),
      v.lapsDone,
    ];
  }

  _onNetFinish(m) {
    const v = this.net?.byPid.get(m.p);
    if (!v) return;
    v.finishTime = m.time; // (the server's copy: every screen lists the same time)
    if (v === this.player) {
      if (this.state === 'results') this._renderNetResults();
      return;
    }
    v.finished = true;
    if (m.best) v.bestLap = m.best;
    v.lapsDone = this.laps;
    // (a friends' room calls the race a while after the winner: when, on the server's clock;
    // Play Online has no such moment, everyone races their laps to the end)
    if (Number.isFinite(m.ends)) this.net.endsAt = m.ends;
    if (this.state === 'race' || this.state === 'countdown' || this.state === 'finished') {
      const left = this.state === 'race' && this.net.endsAt ? Math.round((this.net.endsAt - this.mp.serverNow()) / 1000) : 0;
      const text = `${v.name} takes ${m.place}${ordinal(m.place)} place${left > 0 ? ` — ${left} s left to finish` : ''}`;
      this.notify({ icon: 'flag', title: 'FINISHED!', text, duration: left > 0 ? 3.4 : 2.6 });
    }
    if (this.state === 'results') this._renderNetResults();
  }

  _onNetResults(m) {
    const net = this.net;
    if (!net || m.race !== net.id) return;
    net.results = m;
    for (const row of m.rows) {
      const v = net.byPid.get(row.pid);
      if (!v || v === this.player) continue;
      if (row.status === 'finished' && row.time != null && !v.finished) {
        v.finished = true;
        v.finishTime = row.time;
        v.lapsDone = this.laps;
      }
      if (row.best) v.bestLap = row.best;
      v.dnf = row.status === 'dnf';
    }
    // the race is over before we crossed the line: over for us too (never driven on
    // into the next race, which the room starts by itself in Play Online)
    if (m.final) this._netTimeUp();
    if (this.state === 'results') this._renderNetResults();
  }

  /**
   * The server called the race before this player crossed the line (a friends'
   * room a minute after the winner; Play Online, where everyone races their laps,
   * only once they stopped racing or the race ran past its cap): TIME UP, a moment
   * to see it, then the leaderboard, as after the line.
   */
  _netTimeUp() {
    const p = this.player;
    const race = this.race;
    if (!race || p.finished || !['countdown', 'race', 'busted', 'wrecked'].includes(this.state)) return;
    race.timeUp = true;
    race.busted = race.wrecked = null; // (caught or wrecked meanwhile: no fine, no points lost, just out of time)
    this.netMenu = false;
    $('pause').classList.add('hidden');
    // (stopped already, or tumbling: straight to the leaderboard)
    if (this.state !== 'race' || p.crash) return this._showResults();
    this.state = 'finished';
    this.finishTimer = 0;
    this.hud.countdown('TIME UP!', false);
    this.autopilot = new AIDriver(p, this.track, this.racing, Math.random, 'easy');
  }

  /**
   * A racer left the race: quit, left the room, their seat gone with their
   * connection, or (Play Online) over the line and on to the next race. Off the
   * road either way; said only for someone still racing (a finisher's time
   * stays on the board).
   */
  _onNetLeft(pid, reason) {
    const net = this.net;
    const v = net?.byPid.get(pid);
    if (!v || v === this.player || v.gone) return;
    this.police.dropGhosts(pid); // (whatever police they had go with them)
    v.gone = true;
    v.absent = true;
    v.model.root.visible = false;
    net.drivers.delete(pid);
    if (!v.finished && !v.outNoted) this._racerOut(v, reason === 'retired' ? 'retired' : 'left');
    if (this.state === 'results') this._renderNetResults();
  }

  /**
   * Someone out of the race (why: 'left', 'retired', 'lost'): said once for
   * them, in one banner with everyone else who goes at about the same moment
   * (a whole room quitting at once is one banner, not seven in a row).
   */
  _racerOut(v, why) {
    const net = this.net;
    v.outNoted = true;
    (net.outs ||= []).push({ name: v.name, why });
    clearTimeout(net.outTimer);
    net.outTimer = setTimeout(() => this._flushOuts(net), OUT_BATCH_MS);
  }

  _flushOuts(net) {
    const outs = net.outs || [];
    net.outs = [];
    // (only while this player is out on the road: after the line the board says it)
    if (net !== this.net || !outs.length || !['countdown', 'race', 'busted', 'wrecked'].includes(this.state)) return;
    const p = this.player;
    const others = this.vehicles.filter((v) => v !== p);
    // (nobody left to race: gone, over the line, or their connection lost and not back)
    const away = (v) => v.gone || v.finished || (v.outNoted && this.mp.player(v.pid)?.online === false);
    this.notify(departureNote(outs, { alone: others.every(away), beaten: others.some((v) => v.finished), pub: !!this.mp.room?.public }));
  }

  /**
   * A racer's connection gone mid-race (the room says they're offline: the page
   * closed without a word, the phone's network lost): said as a leave is, once;
   * their auto is off the road meanwhile (RemoteDriver), and back if they are.
   */
  _watchLost(room) {
    const net = this.net;
    if (!net || room.race !== net.id || room.phase === 'lobby') return;
    for (const pl of room.players) {
      if (pl.online || !pl.inRace) continue;
      const v = net.byPid.get(pl.pid);
      if (v && v !== this.player && !v.gone && !v.finished && !v.netBot && !v.outNoted) this._racerOut(v, 'lost');
    }
  }

  /** The online leaderboard: live, as friends cross the line. */
  _renderNetResults() {
    const net = this.net;
    const p = this.player;
    const final = !!net.results?.final;
    // a racer whose poses stopped (connection lost) isn't counted as still racing
    const racing = this.race.standings.filter((v) => !v.finished && !v.gone && !v.dnf && !v.absent).length;
    $('resultSub').textContent = final || !racing ? net.phrase || '' : `${racing} still racing…`;
    const status = (v) => {
      if (v.finished) return fmtTime(v.finishTime);
      if (v.gone) return 'LEFT';
      if (final || v.dnf) return 'DNF';
      if (v.absent) return 'OFFLINE';
      return `LAP ${Math.min(this.laps, v.lapsDone + 1)}/${this.laps}`;
    };
    const rows = this.race.standings;
    const me = rows.indexOf(p);
    $('resultsTable').classList.remove('cup-on');
    $('resultsTable').innerHTML =
      '<tr class="head"><td></td><td>RACER</td><td>BEST LAP</td><td>TIME</td></tr>' +
      rows
        .map(
          (v, i) =>
            (i === me && me > 3 ? '<tr class="gap"><td></td><td>⋯</td><td></td><td></td></tr>' : '') +
            `<tr class="${v === p ? 'me' : i >= 3 ? 'extra' : ''}${v.finished ? '' : ' live'}"><td>${i + 1}</td><td><span class="swatch" style="background:${v.livery.body}"></span>${esc(v === p ? 'You' : v.name)}<small class="livery"> · ${esc(v.livery.name)}</small></td><td>${fmtTime(v.bestLap)}</td><td>${status(v)}</td></tr>`
        )
        .join('');
  }

  /** Online race over for this player (back to the room, or out of it). */
  _endNetRace() {
    if (!this.net) return;
    clearTimeout(this.net.outTimer); // (racers who left as it ended: nothing more to say)
    this.hud.gridWait(null);
    this.net = null;
    this.netBots = null;
    this.ai = new Map(); // (the bots this browser drove)
    for (const v of this._allAutos()) {
      v.remote = false;
      v.pid = null;
      v.gone = v.absent = v.dnf = v.outNoted = false;
      v.netBot = v.netFinSent = v.lapBlind = v.policeHeld = false;
      v.netSentAt = 0;
      v.netChats = 0;
      v.netAhead = null;
    }
  }

  // ------------------------------------------------------------ debug
  /** Debug hook: let the AI drive the player's auto (used for play-testing). */
  debugAutopilot(difficulty = 'hard') {
    if (this.player) this.autopilot = new AIDriver(this.player, this.track, this.racing, Math.random, difficulty);
  }

  /** Debug hook: what the ground is at lateral offset d from track sample i ('road', 'kerb'…). */
  debugGround(i, d) {
    surfaceAt(this.track, i, d);
    return SURF.kind;
  }

  /** How far a roofed sample is from the nearest open one (m along the road): how deep into a tunnel. */
  _roofDepth(i) {
    const t = this.track;
    if (t._roofDepthFor !== t.roofed) {
      const N = t.N;
      const d = new Float32Array(N).fill(1e9);
      // (two sweeps round the lap, each way: the distance to the nearest sample without a roof)
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < 2 * N; k++) {
          const j = pass ? (2 * N - 1 - k) % N : k % N;
          if (!t.roofed[j]) d[j] = 0;
          else {
            const prev = pass ? (j + 1) % N : (j - 1 + N) % N;
            d[j] = Math.min(d[j], d[prev] + t.ds);
          }
        }
      }
      t._roofDepth = d;
      t._roofDepthFor = t.roofed;
    }
    return t._roofDepth[i] ?? 0;
  }

  // ------------------------------------------------------------- the Doomsday event
  /** The fight with Dr. D (race/doomsday.js): from the event's sheet, REMATCH, or a restart. */
  // ------------------------------------------------------------- Jingle Rush (race/christmas.js)
  /** This race is the Christmas event's own (single player, on Park Street): not a friend's room on it. */
  _xmasRace() {
    return !this.net && this.track?.layout?.event === 'christmas';
  }

  /**
   * RACE PARK STREET (ui/christmas.js): the Christmas event's race, single player, while it's
   * on by a server's clock. Park Street at night, three laps at least, at the player's own
   * difficulty and in their own auto, every pickup a gift (race/gifts.js), and at midnight,
   * as the leader starts the last lap, snow (_xmasMidnight). No cup: it's a race of its own.
   */
  async startChristmas() {
    if (this.adPending || this.net || this.xmasWait) return;
    this.audio.init();
    this.xmasWait = true;
    await this.xmasUI.clockReady;
    if (!this.xmasUI.canRace && !clockHeard()) await this.xmasUI.resync(); // (offline at the start: once more)
    this.xmasWait = false;
    if (!this.xmasUI.canRace) {
      // (over while the player was on it: RACE AGAIN takes them home, where the card has gone)
      if (this.state !== 'menu') this.enterMenu();
      else this.xmasUI.refresh();
      return;
    }
    if (this.boss) this._endBoss();
    if (!this.profile.owns(LIVERIES[this.settings.livery].id)) {
      this.xmasUI.close();
      if (this.state !== 'menu') this.enterMenu();
      this.unlockSelected();
      return;
    }
    this.audio.click();
    this.adPending = true;
    if (this.racesPlayed) {
      CG.gameplayStop();
      await CG.midgameAd({
        onStart: () => this.audio.setHidden(true),
        onEnd: () => this.audio.setHidden(document.hidden),
      });
    }
    this.xmasUI.close();
    ['menu', 'pause', 'results', 'upPop', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    if (!$('daily').classList.contains('hidden')) {
      $('daily').classList.add('hidden');
      this.guide.hideNote();
    }
    this.garage.close();
    const idx = trackIndex(CHRISTMAS.track);
    this.raceLoading = true;
    try {
      await this.loadTrack(idx);
    } finally {
      this.raceLoading = false;
    }
    this.lastRaceTrack = idx;
    this.adPending = false;
    this._applyLook(this.settings.time, false); // (night, dry: its layout's env.time and env.dry)
    const laps = christmasLaps(this.settings.laps);
    conversion('raceStart', { laps, difficulty: this.settings.difficulty, ease: this._easeLevel() });
    track('xmas_start', { difficulty: this.settings.difficulty, laps, won: CHRISTMAS.autos.filter((a) => this.profile.owns(a.id)).length });
    this._beginRace({ laps });
  }

  /** The grid's banner on Park Street (a friend's room on it too): the race, and the first lap's name. */
  _xmasIntro(friends = '') {
    const first = lapName(1, this.laps);
    this.notify({ icon: 'road', title: first ? `LAP 1 · ${first}` : CHRISTMAS.name, text: `Park Street under the Christmas lights${friends}`, duration: 3.4 });
  }

  /**
   * Each frame on Park Street, after the laps are counted: the clock strikes twelve when the
   * leader starts the last lap (online too: friends' laps come from their own browsers), and
   * the player's own last lap brings out Santa's sack.
   */
  _xmasTick() {
    const race = this.race;
    if (!race || this.boss || this.laps < 2) return;
    if (!race.midnight) {
      let lead = 0;
      for (const v of this.vehicles) if (!v.absent && !v.police) lead = Math.max(lead, v.lapsDone || 0);
      // (a moment after the player's own crossing: never over their FINAL LAP! call-out, which sits where 12:00 does)
      if (lead >= this.laps - 1 && !(race.time - (race.xmasLapAt ?? -9) < 2.4)) this._xmasMidnight();
    }
    const p = this.player;
    if (!race.sackOut && p && !p.finished && p.lapsDone === this.laps - 1) {
      race.sackOut = true;
      this.gifts.showSack();
    }
  }

  /** Midnight on Park Street: the bells strike twelve, 12:00 over the road, and it snows till the flag. */
  _xmasMidnight() {
    this.race.midnight = true;
    this.race.midnightAt = this.race.time;
    this.world.setMagicSnow?.(true);
    this.audio.churchBells?.(12);
    setTimeout(() => this.state === 'race' && this.track?.layout?.event === 'christmas' && this.audio.rooster?.(), 5600); // (Kolkata's roosters never did know the time)
    let el = this.midnightEl;
    if (!el) {
      el = this.midnightEl = document.createElement('div');
      el.className = 'xmas-midnight';
      el.innerHTML = '12:00<small>MIDNIGHT · MERRY CHRISTMAS</small>';
      document.getElementById('hud')?.append(el);
    }
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    this.haptics.pulse(0.2, 0.3, 160);
    track('xmas_midnight', { lap: (this.player?.lapsDone ?? 0) + 1, laps: this.laps });
  }

  /**
   * A gift opened (race/gifts.js): its paper torn open (the pickup itself is given by its own
   * loop: the nitro, the weapon, the repair). paper: its colour ('nitro' | 'weapon' | 'repair' |
   * 'gold' | 'sack'). Gold and the sack are the event's own: coins, and the sack's N₂O and
   * rocket. What was inside is said ONCE: the pickup's call-out, or for gold and the sack the
   * points pop (+ the sack's card), never a second line saying the same. Each day the player
   * opens one counts for Taara (single player only).
   */
  _giftOpened(ev, paper) {
    const v = ev.vehicle;
    const me = v === this.player;
    this.gifts.open(ev.pos, paper, me ? null : this.particles);
    if (!me) return;
    this.audio.jingle?.();
    if (!this.net && this.race && !this.race.giftDay) {
      this.race.giftDay = true; // (once a race is enough: the day is what counts)
      const { goals, fresh } = recordGift(loadGoals());
      if (fresh) saveGoals(goals);
    }
    const racing = this.state === 'race' && !v.finished;
    if (paper === 'gold') {
      if (racing) this.rewards.gift();
      this.audio.pickup();
      this.haptics.pulse(0, 0.4, 70);
      if (!racing) this.hud.toast('GOLD GIFT!', 'gift'); // (racing, the points pop says GOLD GIFT)
      this.particles.burst(ev.pos, new THREE.Color(2.2, 1.7, 0.4), 40);
    } else if (paper === 'sack') {
      if (racing) this.rewards.sack();
      v.nitro = 1;
      if (!v.remote) this.combat.pickup(v, 'rocket', 1, true); // (quiet: the card below says it)
      this.audio.pickup();
      this.audio.churchBells?.(2, 0.5);
      this.haptics.pulse(0.3, 0.6, 180);
      this.notify({ icon: 'unlock', title: 'FULL N₂O + A ROCKET', text: 'Ho ho ho! Straight out of the sack', duration: 2.8 }); // (the points pop names the sack)
      this.post.params.flashColor.setRGB(1, 0.85, 0.4);
      this.post.params.flash = 0.25;
      this.particles.burst(ev.pos, new THREE.Color(2.4, 1.8, 0.5), 60);
      track('xmas_sack', { lap: this.laps });
    }
  }

  /**
   * The results of the event's race: the times (no cup), what the race did for the three
   * autos' goals, and any won. RACE AGAIN races Park Street again. Busted, it's a lump of coal.
   */
  _xmasResults(rows, pos, { busted, wrecked, timeUp, caught, shot }) {
    const out = !!(busted || wrecked);
    const finished = !out && !timeUp;
    const before = loadGoals();
    const { goals } = recordRace(before, { finished, position: pos, difficulty: this.settings.difficulty });
    saveGoals(goals);
    const won = this._xmasAward(goals, { ms: (this.player.finishTime || this.race?.time || 0) * 1000, diff: this.settings.difficulty });
    const names = won.map((id) => CHRISTMAS.autos.find((a) => a.id === id)?.name).filter(Boolean);
    $('resultKicker').textContent = `${CHRISTMAS.name} · PARK STREET`;
    if (busted) $('resultSub').textContent = `${caught} · a lump of coal`;
    else if (wrecked) $('resultSub').textContent = shot;
    else if (names.length) $('resultSub').textContent = `${names.join(' and ')} — yours! Find ${names.length > 1 ? 'them' : 'it'} in the garage`;
    else if (pos === 1) $('resultSub').textContent = 'Park Street ka asli Auto Raja — Merry Christmas!';
    else $('resultSub').textContent = pos <= 3 ? 'Shabaash — Merry Christmas!' : 'Merry Christmas!';
    if (won.length) CG.happytime();
    const nameOf = (v) => (v === this.player ? 'You' : v.name);
    const me = rows.findIndex((r) => r.v === this.player) + 1;
    const table = $('resultsTable');
    table.classList.remove('cup-on');
    table.innerHTML =
      '<tr class="head"><td></td><td>RACER</td><td>TIME</td></tr>' +
      rows
        .map(
          ({ v, t }, i) =>
            (i === me - 1 && me > 4 ? '<tr class="gap"><td></td><td>⋯</td><td></td></tr>' : '') +
            `<tr class="${v === this.player ? 'me' : i >= 3 ? 'extra' : ''}"><td>${i + 1}</td><td><span class="swatch" style="background:${v.livery.body}"></span>${nameOf(v)}</td><td>${out && v === this.player ? `<b class="busted-tag">${busted ? 'BUSTED' : 'WRECKED'}</b>` : fmtTime(t)}</td></tr>`
        )
        .join('') +
      names.map((n) => `<tr class="me"><td>★</td><td>${n}</td><td>YOURS</td></tr>`).join('');
    const again = $('againBtn');
    again.textContent = 'RACE AGAIN';
    const where = document.createElement('small');
    where.className = 'again-track';
    where.textContent = 'Park Street';
    again.append(where);
    track('xmas_finish', { outcome: busted ? 'busted' : wrecked ? 'wrecked' : timeUp ? 'timeUp' : 'finish', position: pos, difficulty: this.settings.difficulty, laps: this.laps, won: won.join(',') || 'none' });
    this._showRewards(pos);
    this.updates.raceOver();
  }

  /**
   * Every auto whose goal `goals` has met and the player hasn't got yet: theirs now
   * (Profile.award), and the win sent to the API for its pass (net/prizes.js). fight: the
   * race it was won in ({ ms, diff }; the API takes 10 s to 15 min). Returns the ids given.
   */
  _xmasAward(goals, { ms = 60_000, diff = this.settings.difficulty } = {}) {
    if (!this.xmasUI?.canRace) return []; // (only while it's on: the prizes' window, progress/prizes.js)
    const given = [];
    for (const id of goalsMet(goals)) {
      if (!this.profile.award(id)) continue;
      given.push(id);
      this.prizeNet?.claim(id, { ms: Math.min(900_000, Math.max(10_000, Math.round(ms))), diff });
    }
    return given;
  }

  /** The sheet opened: a goal met in a race left early (Taara's third day, say) gives its auto now. */
  _xmasCatchUp() {
    const won = this._xmasAward(loadGoals());
    if (!won.length) return;
    const names = won.map((id) => CHRISTMAS.autos.find((a) => a.id === id)?.name).filter(Boolean);
    this.audio.unlockFanfare?.();
    this.notify({ icon: 'unlock', title: 'CHRISTMAS AUTO WON!', text: `${names.join(' and ')} — find ${names.length > 1 ? 'them' : 'it'} in the garage`, duration: 3.6 });
  }

  async startDoomsday() {
    if (this.adPending || this.net || this.doomWait) return;
    this.audio.init();
    // (the server's date first, then only while it's open: the 17th to the 22nd, race/doomsday.js;
    // a phone's clock set forward opens nothing)
    this.doomWait = true;
    await this.doomUI.clockReady;
    if (!this.doomUI.canFight && !clockHeard()) await this.doomUI.resync(); // (offline at the start: once more)
    this.doomWait = false;
    if (!this.doomUI.canFight) {
      this.doomUI.refresh();
      return;
    }
    if (!this.profile.owns(LIVERIES[this.settings.livery].id)) {
      this.doomUI.close();
      if (this.state !== 'menu') this.enterMenu();
      this.unlockSelected();
      return;
    }
    this.audio.click();
    this.adPending = true;
    if (this.racesPlayed) {
      CG.gameplayStop();
      await CG.midgameAd({
        onStart: () => this.audio.setHidden(true),
        onEnd: () => this.audio.setHidden(document.hidden),
      });
    }
    this.doomUI.close();
    ['menu', 'pause', 'results', 'upPop', 'chalPop'].forEach((id) => $(id).classList.add('hidden'));
    if (!$('daily').classList.contains('hidden')) {
      $('daily').classList.add('hidden');
      this.guide.hideNote();
    }
    this.garage.close();
    const idx = trackIndex(DOOMSDAY.track);
    await this.loadTrack(idx);
    this.lastRaceTrack = idx;
    this.adPending = false;
    track('doomsday_start', { difficulty: this.doomDiff, won_before: this.profile.owns(DOOMSDAY.reward) ? 1 : 0 });
    this._beginBoss();
  }

  /** The grid for the fight: Dr. D and the player, nobody else; the clock set. */
  _beginBoss() {
    const s = this.settings;
    const diff = this.doomDiff;
    this.audio.loadDoom?.(); // (the event's recorded sounds: the bolts' hit, the portals)
    this._applyLook(s.time, s.weather === 'rain'); // (dry: the menu's rain stays behind)
    this.player = this.fleet[s.livery];
    const lv = LIVERIES.find((l) => l.id === DOOMSDAY.reward);
    // (his own auto, built once: the player may be driving the one won off him)
    if (!this.bossAuto) {
      this.bossAuto = this._buildVehicle(lv, 616);
      this.extraAutos.push(this.bossAuto);
    }
    const bv = this.bossAuto;
    bv.track = this.track;
    bv.absent = false;
    bv.gone = false;
    this.vehicles = [this.player, bv];
    for (const v of this._allAutos()) v.model.root.visible = false;
    for (const v of this.vehicles) {
      v.remote = false;
      v.model.root.visible = true;
    }
    bv.name = 'Dr. D';
    bv.isPlayer = false;
    this.player.name = 'You';
    this.player.isPlayer = true;
    this.player.stats = this.profile.statsFor(this.player.livery.id);
    this.player.skill = 1;
    this.player.gripMul = 1;
    // (his auto about as quick as the player's, a touch quicker: the leash does the rest, Boss.js)
    const st = rivalStats(lv.stats, this.player.livery.stats, this.player.stats, diff);
    bv.stats = { ...st, topSpeed: st.topSpeed * 1.04, accel: st.accel * 1.04 };
    this.ai = new Map();
    const drv = new AIDriver(bv, this.track, this.racing, Math.random, diff);
    drv.laps = 999;
    this.ai.set(bv, drv);
    this.autopilot = null;
    this.finishCine.end();
    this.boss?.dispose();
    this.throneCine.end();
    this.boss = new Boss(this, bv, drv, diff);
    // (him in front, the player beside him: the fight starts under the Iron Gate)
    this._startGrid([bv, this.player], 999, diff, {});
    this.race.boss = { clock: doomsdayClock(diff), won: false, lost: false, endT: 0, firstWin: false };
    this.world.doomClock?.set(this.race.boss.clock);
    this.doomUI.hudOn(true);
    this.doomUI.update(this.race.boss, this.boss);
  }

  /**
   * As the fight starts (the user, 12 Dec): the first time, Rani says what it's for and Ustaad
   * how, the lights held under the panel (guideLines.js DOOM_INTRO); after that, a banner.
   * ?doomintro=1 has them say it again.
   */
  _bossIntro(difficulty) {
    const clock = doomsdayClock(difficulty);
    const fmt = `${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`;
    if (this.params.get('doomintro') === '1') store('doomIntro', null);
    if (!store('doomIntro') && !this.autopilot && this.params.get('guide') !== 'off' && this.guide.show(DOOM_INTRO)) {
      store('doomIntro', 1);
      return;
    }
    this.notify({ icon: 'target', title: 'DEFEAT DR. D', text: `Hard · ${fmt} to wreck him`, duration: 3.4 });
  }

  /** Each frame of the fight: Dr. D (Boss.js), the clock, the end of it (won, or out of time). */
  _bossStep(dt, realDt = dt) {
    const race = this.race;
    const b = race?.boss;
    const boss = this.boss;
    if (!b) return;
    boss.update(dt);
    const p = this.player;
    if (this.state === 'race' && !b.won && !b.lost) {
      b.clock = Math.max(0, b.clock - dt);
      if (boss.down) {
        // wrecked: the clock stops; the race over once his slow-motion shot is
        b.won = true;
        b.left = b.clock;
        track('doomsday_win', { difficulty: boss.difficulty, left: Math.round(b.clock), world: boss.world });
      } else if (b.clock <= 0) {
        // out of time: he laughs and is gone through a portal
        b.lost = true;
        race.timeUp = true;
        boss.escapeNow();
        this.hud.countdown('TIME UP!', false, 'wreck');
        track('doomsday_lose', { difficulty: boss.difficulty, damage: Math.round(boss.damage * 100), world: boss.world });
      }
    }
    this.world.doomClock?.set(b.clock);
    if ((b.won || (b.lost && boss.gone)) && !p.finished && this.state === 'race') {
      b.endT += realDt;
      if (b.endT > (b.won ? 1.4 : 1.0) && !this.crashes.wreckCine.active) {
        // (won in the Collision: his wreck comes down on his throne first, race/ThroneCine.js)
        // (and lost there: he drops out of his portal onto it, race/ThroneCine.js 'lose')
        const throne = boss.world === 3 && !this.throneCine.done && (this.throneCine.active || this.throneCine.start(boss, b.won ? 'win' : 'lose'));
        if (!throne) {
          p.finished = true;
          p.finishTime = race.time;
        }
      }
    }
    this.doomUI.update(b, boss);
  }

  /** Out of the fight (back to the home, or another race): Dr. D and his HUD put away. */
  _endBoss() {
    if (!this.boss) return;
    this.throneCine.end();
    this.boss.dispose();
    this.boss = null;
    this.doomUI?.hudOn(false);
    const bv = this.bossAuto;
    if (bv) {
      bv.model.root.visible = false;
      bv.absent = false;
      bv.frozen = false;
    }
  }

  /**
   * The Doomsday fight's difficulty: Hard, always (the user, 13 Dec: "it's Dr. D, it is supposed
   * to be hard"; the sheet says so). It was Normal or Hard, picked on the sheet, from 11 Dec;
   * an old settings.doomDiff is ignored. The races' own difficulty untouched.
   */
  get doomDiff() {
    return 'hard';
  }

  /** Dr. D's Iron Twins (race/Boss.js): two more of his autos, built once, kept out of sight till wanted. */
  bossTwins() {
    if (!this.twinAutos) {
      const lv = LIVERIES.find((l) => l.id === DOOMSDAY.reward);
      this.twinAutos = [617, 618].map((seed) => {
        const tv = this._buildVehicle(lv, seed);
        tv.model.root.visible = false;
        tv.absent = true;
        this.extraAutos.push(tv);
        return tv;
      });
    }
    return this.twinAutos;
  }

  /**
   * Through Dr. D's portal (race/Boss.js, BossGate.js): the fight's next world
   * built behind the last frame at the portal's window, held and pushed in,
   * instead of the loading screen, the player landing on its road
   * at their speed and him a way ahead; the clock, everyone's health and
   * weapons as they were (the clock stands still while it builds).
   */
  async _riftTo(id) {
    const boss = this.boss;
    const race = this.race;
    const idx = trackIndex(id);
    if (!boss || !race?.boss || this._rifting || idx < 0) return;
    // (its world built ahead: swapped in at once, right after Dr. D's step, _riftSwap)
    if (this.world.parkedFor(id)) {
      this._riftNow = id;
      return;
    }
    this._rifting = true;
    const p = this.player;
    const layout = TRACKS[idx];
    // the crossing: the frame with the auto at the portal's window, held on the screen (taken
    // just after it is drawn, frame()) and pushed in while the next world is built under it
    const style = boss.gate?.gate?.style || 'stone';
    await new Promise((r) => (this._crossSnap = () => (this.doomUI.cross(this.renderer.domElement, style), r())));
    this.audio.bossCross?.();
    this.haptics?.pulse?.(0.6, 0.8, 260);
    if (this.boss !== boss || this.race !== race) {
      this._rifting = false;
      this.doomUI.crossed();
      return;
    }
    const speed = Math.max(18, Math.abs(p.speed));
    const nitro = p.nitro;
    try {
      await this.loadTrack(idx, { quiet: true });
    } catch (e) {
      console.warn(`${layout.short} did not build`, e);
    }
    const tr = this.track;
    const s0 = 6;
    for (const [v, s, d, sp] of [[p, s0, 0, speed], [boss.v, s0 + 38, Math.random() < 0.5 ? -2 : 2, speed + 2]]) {
      v.place(s, d);
      const fr = tr.frameAt(s);
      v.vx = Math.sin(fr.heading) * sp;
      v.vz = Math.cos(fr.heading) * sp;
      v.speed = sp;
      v.lapsDone = 0;
      v.lapStart = race.time;
      v.syncModel(0.016);
    }
    p.nitro = nitro;
    const drv = new AIDriver(boss.v, tr, this.racing, Math.random, boss.difficulty);
    drv.laps = 999;
    this.ai = new Map([[boss.v, drv]]);
    boss.drv = drv;
    boss.enterWorld(layout.world || 2);
    // (an autopilot driving the player, a wreck's or a test's: on this road now)
    if (this.autopilot) this.autopilot = new AIDriver(p, tr, this.racing, Math.random, this.autopilot.difficulty || 'easy');
    // (the last world's rounds in the air, its debris, its skid marks: left behind)
    this.combat.clearFlying?.();
    this.world.solids?.reset();
    this.wreckage.clear();
    this.particles.clear();
    this.skids.clear();
    this.trails.clear();
    this.cornerGuide.clear();
    this.pickups.reset();
    this.weaponPickups.reset();
    this.repairs.reset();
    this._applyLook(this.settings.time, false);
    this.chase.snap(p);
    this.acc = 0;
    this.state = 'race';
    this._rifting = false;
    this.doomUI.hudOn(true);
    // (two frames of the new world drawn under the held one, then it lets go onto them: the
    // same spot, the same way, the auto as it was)
    requestAnimationFrame(() => requestAnimationFrame(() => this.doomUI.crossed()));
    this.hud.countdown(layout.name, true);
    track('doomsday_portal', { difficulty: boss.difficulty, left: Math.round(race.boss.clock), to: id });
  }

  /**
   * Fallen into a gap in the road (Track.void, the Collision's broken slabs: Vehicle._vertical):
   * seen falling for a moment, then put back on the far slab at a crawl, as far round the lap as
   * that is (the time lost is the price). Never online (no gaps in an online track).
   */
  _voidRescue(dt) {
    const tr = this.track;
    for (const v of this.vehicles) {
      if (!v.fallen || v.remote || v.crash) {
        v.fallT = 0;
        continue;
      }
      v.fallT = (v.fallT || 0) + dt;
      const me = v === this.player;
      if (v.fallT < (me ? 1.1 : 0.5)) continue;
      v.fallT = 0;
      // the gap it went into: the one whose far side is nearest ahead of where it is
      let gap = tr.voids[0];
      let best = Infinity;
      for (const g of tr.voids) {
        const ahead = tr.deltaS(v.proj.s, g.s1);
        const k = ahead >= -40 ? Math.abs(ahead) : Infinity;
        if (k < best) {
          best = k;
          gap = g;
        }
      }
      const s = tr.wrapS(gap.s1 + 5);
      const hw = tr.hwAt(tr.indexAt(s)) - 1.4;
      const progress = v.progress + tr.deltaS(v.proj.s, s);
      v.place(s, THREE.MathUtils.clamp(v.proj.d, -hw, hw));
      v.progress = progress;
      const fr = tr.frameAt(s);
      const sp = 14;
      v.vx = Math.sin(fr.heading) * sp;
      v.vz = Math.cos(fr.heading) * sp;
      v.speed = sp;
      v.syncModel(0.016);
      if (me) {
        this.chase.snap(v);
        const pp = this.post?.params;
        if (pp) {
          pp.flashColor.setRGB(1, 0.22, 0.28);
          pp.flash = Math.max(pp.flash || 0, 0.7);
        }
        this.audio.bossCross?.();
        this.haptics?.pulse?.(0.8, 0.6, 300);
        this.hud.toast?.('THE COLLISION · SPEED OVER THE GAPS', 'wreck');
      }
    }
  }

  /**
   * Through a portal into a world built ahead (World.buildParked, behind the race's loading
   * screen): swapped in within this step, the camera at the window's plane (Boss._gateStep).
   * The window has been showing that world live from where the camera would be there
   * (race/PortalView.js), so the crossing changes nothing on the screen (the user, 12 Dec: "full
   * smooth and with no flash ... without any gap and without any other color change"): the
   * player's auto, the chase camera and the motion blur's memory are carried by the portal's move,
   * Dr. D comes out where he was drawn through it, the world goes up with its own sky and shade
   * map. No loading, no held frame, no flash; the clock running on.
   */
  _riftSwap(id) {
    const boss = this.boss;
    const race = this.race;
    const p = this.player;
    const idx = trackIndex(id);
    const gt = boss?.gate;
    if (!boss || !race?.boss || idx < 0 || !this.world.parkedFor(id)) return;
    const layout = TRACKS[idx];
    const old = this.track;
    const speed = Math.max(18, Math.abs(p.speed));
    const nitro = p.nitro;
    // the portal's move (no portal up, a test's or a debug call's crossing: from where the player is, as before)
    const pv = (this.portalView ||= new PortalView(this));
    const carried = !!gt && (pv.gt === gt && pv.snap ? true : pv.aim(gt));
    const M = carried ? pv.M.clone() : null;
    const dYaw = pv.dYaw;
    const out = carried && gt.in ? pv.bossOut(boss.v) : null;
    const past = gt ? THREE.MathUtils.clamp(old.deltaS(gt.s, p.proj.s), 0, 14) : 0;
    const across = p.proj.d;
    const bossSpeed = Math.max(speed + 2, Math.abs(boss.v.speed));
    this.world.unpark(id);
    this.trackIdx = idx;
    this.track = this.world.track;
    this._trackReady(layout);
    const tr = this.track;
    const go = (v, s, d, sp, turn = 0) => {
      v.place(s, d);
      const fr = tr.frameAt(s);
      v.heading = v.prevHeading = v.renderHeading = fr.heading + turn;
      v.vx = Math.sin(v.heading) * sp;
      v.vz = Math.cos(v.heading) * sp;
      v.speed = sp;
      v.syncModel(0.016);
    };
    if (M) p.carry(M, dYaw, tr);
    else {
      const s0 = 6 + past;
      const hw = tr.hwAt(tr.indexAt(s0)) - 1.2;
      go(p, s0, THREE.MathUtils.clamp(across, -hw, hw), speed);
    }
    // (Dr. D: where the window showed him, or a way ahead)
    if (out) go(boss.v, tr.wrapS(out.s), THREE.MathUtils.clamp(out.d, -tr.hwAt(tr.indexAt(tr.wrapS(out.s))) + 1.2, tr.hwAt(tr.indexAt(tr.wrapS(out.s))) - 1.2), bossSpeed, out.dHeading);
    else go(boss.v, tr.wrapS(p.proj.s + 38), Math.random() < 0.5 ? -2 : 2, bossSpeed);
    for (const v of [p, boss.v]) {
      v.lapsDone = 0;
      v.lapStart = race.time;
    }
    p.nitro = nitro;
    const drv = new AIDriver(boss.v, tr, this.racing, Math.random, boss.difficulty);
    drv.laps = 999;
    this.ai = new Map([[boss.v, drv]]);
    boss.drv = drv;
    boss.enterWorld(layout.world || 2);
    if (this.autopilot) this.autopilot = new AIDriver(p, tr, this.racing, Math.random, this.autopilot.difficulty || 'easy');
    // (the last world's rounds in the air, its debris, its skid marks: left behind)
    this.combat.clearFlying?.();
    this.world.solids?.reset();
    this.wreckage.clear();
    this.skids.clear();
    this.trails.clear();
    this.cornerGuide.clear();
    // (the smoke and the flames round the auto go through with it, as the window showed them)
    if (M) this.particles.carry?.(M);
    else this.particles.clear();
    this.pickups.reset();
    this.weaponPickups.reset();
    this.repairs.reset();
    this._applyLook(this.settings.time, false);
    if (M) {
      // the same shot, mid-move; the motion blur's memory the window's view's
      this.chase.carry(M, dYaw);
      this.post.loadView(pv.view);
    } else {
      this.chase.snap(p);
      const pp = this.post?.params;
      if (pp) {
        pp.flashColor.setRGB(0.45, 1, 0.6);
        pp.flash = Math.max(pp.flash || 0, 0.6);
      }
    }
    pv.aim(null);
    this.audio.bossCross?.();
    this.haptics?.pulse?.(0.45, 0.6, 220);
    // (where you are now, said quietly: the boss bar names the world too)
    this.hud.toast?.(layout.name, 'gun');
    track('doomsday_portal', { difficulty: boss.difficulty, left: Math.round(race.boss.clock), to: id, seamless: 2 });
  }

  /** The fight's results: won (his auto, the coins) or lost (coins for the damage done), REMATCH. */
  _showBossResults() {
    const race = this.race;
    const b = race.boss;
    const boss = this.boss;
    const won = !!b.won;
    b.firstWin = won && this.profile.award(DOOMSDAY.reward);
    // (recorded by the API for good, with the pass that lets the winner drive it online; sent
    // again later if it can't be now: net/prizes.js)
    if (won) this.prizeNet?.claim(DOOMSDAY.reward, { ms: Math.round((doomsdayClock(boss.difficulty) - (b.left ?? b.clock)) * 1000), diff: boss.difficulty });
    const wrecked = !won && race.wrecked;
    // (Rani's word on beating him, last of all on the results as on any win: _showRewards)
    this.winNote = won && !this.net && !this.autopilot && this.params.get('guide') !== 'off';
    this.winLines = DOOM_WIN_LINES;
    this.quietT = 0;
    $('resultTitle').textContent = won ? 'DR. D DEFEATED!' : 'THE WORLD FELL';
    $('resultSub').textContent = won
      ? b.firstWin
        ? 'His auto is yours — find Dr. D in the garage'
        : 'Beaten again, with time to spare'
      : wrecked
        ? 'Wrecked by Dr. D — rematch!'
        : 'He escaped through a portal — rematch!';
    $('resultKicker').textContent = `DOOMSDAY · ${WORLD_NAMES[boss.world] || WORLD_NAMES[1]}`;
    $('results').classList.toggle('busted', !won);
    $('results').classList.remove('hidden');
    showAd($('resultsAd'), SLOTS.results);
    this.audio.stopMusic();
    const left = won ? b.left ?? b.clock : 0;
    const pct = Math.round(boss.damage * 100);
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    const table = $('resultsTable');
    table.classList.remove('cup-on');
    const you = (n, right) => `<tr class="me"><td>${n}</td><td><span class="swatch" style="background:${this.player.livery.body}"></span>You</td><td>${right}</td></tr>`;
    const him = (n, right) => `<tr><td>${n}</td><td><span class="swatch" style="background:#1d5a35"></span>Dr. D</td><td>${right}</td></tr>`;
    // (a loss: he's the one who got away, first; what you did to him beside you)
    table.innerHTML =
      '<tr class="head"><td></td><td>THE FIGHT</td><td></td></tr>' +
      (won
        ? you(1, `${fmt(left)} left`) + him(2, '<b class="busted-tag">WRECKED</b>')
        : him(1, 'ESCAPED') + you(2, `${pct}% damage · <b class="busted-tag">${wrecked ? 'WRECKED' : 'TIME UP'}</b>`)) +
      (b.firstWin ? '<tr class="me"><td>★</td><td>Dr. D\'s auto</td><td>YOURS</td></tr>' : '');
    const again = $('againBtn');
    again.textContent = 'REMATCH';
    $('resRoute')?.classList.add('hidden');
    this._showRewards(won ? 1 : 2);
    this.updates.raceOver();
  }

  /**
   * The fight's coins: won, whatever the race paid on the way (RaceRewards) and the fight's own;
   * lost, nothing at all (the user, 13 Dec: "no need to give any coins if the player loses").
   */
  _bossSum(b) {
    const boss = this.boss;
    const won = !!b.won;
    const base = this.rewards.wreckedOut(null, '');
    if (!won) return { ...base, lines: [{ kind: 'lost', label: 'Dr. D got away · no coins', count: 1, points: 0, lost: true }], total: 0, event: true };
    // (his auto, when it's won, is in the table: no '+0' line for it here; the
    // only one wrecked is him, so the usual 'Rivals wrecked' reads as his wreck)
    const lines = base.lines.filter((l) => l.kind !== 'lost').map((l) => (l.kind === 'wreck' ? { ...l, label: 'Wrecked his auto' } : l));
    const pay = doomsdayPay(true, b.firstWin);
    lines.unshift({ kind: 'cup', label: b.firstWin ? 'Dr. D defeated' : 'Dr. D defeated again', count: 1, points: pay });
    return { ...base, lines, total: base.total + pay, event: true };
  }

  /**
   * A burning city's fires (Doom City's ruins and the Iron Gate's braziers: world.fireSpots):
   * flames, and smoke off the big ones, on the few nearest the camera, 15 times a second.
   */
  _cityFires(dt) {
    const spots = this.world.fireSpots;
    if (!spots?.length) return;
    this._fireT = (this._fireT || 0) + dt;
    if (this._fireT < 1 / 15) return;
    const step = this._fireT;
    this._fireT = 0;
    const cam = this.camera.position;
    const near = [];
    for (const f of spots) {
      const d2 = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2;
      if (d2 < 280 * 280) near.push([d2, f]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const p = (this._fireP ||= new THREE.Vector3());
    const still = (this._fireV ||= new THREE.Vector3());
    for (let k = 0; k < Math.min(8, near.length); k++) {
      const f = near[k][1];
      this.particles.flame(p.set(f.x, f.y, f.z), f.k, null, f.size);
      if (f.smoke && Math.random() < step * 2) this.particles.smokePuff(p.set(f.x, f.y + 2.5, f.z), still, true);
    }
  }

  /** Debug hook: override URL params at runtime, e.g. __game.setView({ s: 300 }) */
  setView(v) {
    for (const [k, val] of Object.entries(v)) this.params.set(k, String(val));
  }

  debugCamera(t) {
    const p = this.params;
    const view = p.get('view') || 'track';
    const cam = this.camera;
    if (view === 'auto') {
      const a = this.fleet[+(p.get('i') || 0)];
      const ang = +(p.get('ang') || 2.4) + (p.get('spin') ? t * 0.5 : 0);
      const dist = +(p.get('dist') || 5);
      cam.position.set(a.pos.x + Math.sin(a.heading + ang) * dist, a.pos.y + +(p.get('h') || 1.8), a.pos.z + Math.cos(a.heading + ang) * dist);
      cam.lookAt(a.pos.x, a.pos.y + 0.9, a.pos.z);
      return a.pos;
    }
    if (view === 'free') {
      cam.position.set(+p.get('x'), +p.get('y'), +p.get('z'));
      cam.lookAt(+p.get('tx'), +p.get('ty'), +p.get('tz'));
      return cam.position;
    }
    if (view === 'top') {
      cam.position.set(+(p.get('x') || 0), +(p.get('h') || 900), +(p.get('z') || 150));
      cam.lookAt(+(p.get('x') || 0), 0, +(p.get('z') || 150) - 1);
      return cam.position;
    }
    const s = +(p.get('s') || this.track.length - 30);
    const d = +(p.get('d') || 0);
    const h = +(p.get('h') || 3.2);
    const look = +(p.get('look') || 25);
    const fr = this.track.frameAt(s);
    cam.position.set(fr.x + fr.rx * d, fr.y + h, fr.z + fr.rz * d);
    const fl = this.track.frameAt(s + look);
    cam.lookAt(fl.x + fl.rx * d, fl.y + h * 0.45, fl.z + fl.rz * d);
    return cam.position;
  }
}
