/* global __ACCOUNTS__ */ // false in the portal builds (vite.config.js)
import '@fontsource/bangers';
import '@fontsource/teko/400.css';
import '@fontsource/teko/600.css';
import '@fontsource/teko/700.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
// (Bengaluru's signs: Kannada, in Baloo 2's sibling; its files load only when a Bengaluru track is built)
import '@fontsource/baloo-tamma-2/700.css';
import '@fontsource/baloo-tamma-2/800.css';
// (Rani and Ustaad's Tamil and Telugu: ui/guide.css; a browser fetches a script's file only when it shows)
import '@fontsource/baloo-thambi-2/tamil-700.css';
import '@fontsource/baloo-tammudu-2/telugu-700.css';
// (Barlow: the sentence font of the 2026-12-09 theme, ui/theme.css)
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import './styles.css';
import './ui/theme.css';
import './ui/home.css';
import './ui/results.css';
import './ui/touch.css';
import './ui/comeback.css';
import './ui/guide.css';
import { HomeLayout } from './ui/home.js';
import * as arsenal from './weapons/arsenal.js';
import { RIVAL, RUBBER, MATCH } from './vehicles/AIDriver.js';
import { POLICE, POLICE_TUNE } from './race/Police.js';
import { Game } from './Game.js';
import { CG } from './core/crazygames.js';
import { ownSite, localSite } from './core/ads.js';
import { linkMode, setupSiteLinks } from './core/siteLinks.js';
import { store, onStore } from './core/storage.js';
import { accountsAvailable } from './account/availability.js';

// The menu's links to How to play, Tracks, Support…: as they are on our own
// site, pointed at autorush.autos on itch.io, gone on other portals.
// A visit that came from the Android app (public/page.js keeps the flag for
// the browser tab): no way to the Support page here either, as in the app
// itself (Google Play's Payments policy). styles.css hides the links.
try {
  if (/[?&]utm_source=android_app(&|$)/.test(location.search)) sessionStorage.setItem('autorush.fromApp', '1');
  if (sessionStorage.getItem('autorush.fromApp')) document.documentElement.classList.add('from-app');
} catch {
  // storage blocked: nothing to hide
}
setupSiteLinks(document.getElementById('siteLinks'), linkMode(ownSite() || localSite(), location.hostname));

// The CrazyGames SDK has to be ready before anything reads a save or asks for
// an ad, but not before the city starts building: the game waits on `sdkReady`
// only when it needs it. It resolves instantly (and harmlessly) off-platform.
const sdkReady = CG.init();

// Google sign-in and cloud saves (account/, and the API in api/): on our own
// site only. A signed-in player's progress comes down from their account
// while the city is built; the game waits for it only before reading its
// saves. If it can't start, the game plays on with this device's saves.
let accounts = null;
if (__ACCOUNTS__ && accountsAvailable()) {
  accounts = import('./account/index.js')
    .then(({ startAccounts }) => startAccounts({ store, onStore, savesReady: sdkReady }))
    .catch((err) => {
      console.warn('[account] not started:', err);
      return null;
    });
}

const game = new Game(document.getElementById('game'), sdkReady, { accounts });
new HomeLayout();
// Console handle for debugging and the browser tests (built with VITE_DEBUG=1).
// Never in a release build: it would let anyone hand their auto to the AI
// (__game.debugAutopilot()), online races included.
if (import.meta.env.DEV || import.meta.env.VITE_DEBUG) {
  window.__game = game;
  // (the balance tables, live, for tuning sims: the rivals', the guns')
  window.__tune = { ...arsenal, RIVAL, RUBBER, MATCH, POLICE, ...POLICE_TUNE };
}
// (from the moment it's up: progress merged in from another device makes the game re-read its saves)
accounts?.then((service) => service && (service.onMerged = () => game.reloadProgress()));

// the account button and box (fetched while the city is built: the "new update"
// card waits for the box at the start, Game._maybeNews)
const accountUI = __ACCOUNTS__ && accounts ? import('./ui/account/index.js') : null;
accountUI?.catch(() => {}); // (reported below, if it comes to mounting it)
game.init().then(
  () => {
    // the account button in the home screen's top right corner
    if (!__ACCOUNTS__ || !accounts) return;
    accounts
      .then(async (service) => {
        if (!service) return;
        const { mountAccountUI } = await accountUI;
        const account = mountAccountUI(service, game);
        // and crews, which need an account (ui/crew/): the menu's Crew
        const { mountCrewUI } = await import('./ui/crew/index.js');
        mountCrewUI(service, game, account);
      })
      .catch((err) => console.warn('[account] button not shown:', err));
  },
  (err) => {
    console.error(err);
    const t = document.getElementById('loadText');
    if (t) t.textContent = 'Something went wrong: ' + err.message;
  }
);
