import '@fontsource/bangers';
import '@fontsource/teko/400.css';
import '@fontsource/teko/600.css';
import '@fontsource/teko/700.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import './styles.css';
import { HomeLayout } from './ui/home.js';
import { Game } from './Game.js';
import { CG } from './core/crazygames.js';
import { ownSite, localSite } from './core/ads.js';
import { linkMode, setupSiteLinks } from './core/siteLinks.js';

// The menu's links to How to play, Tracks, Support…: as they are on our own
// site, pointed at autorush.autos on itch.io, gone on other portals.
setupSiteLinks(document.getElementById('siteLinks'), linkMode(ownSite() || localSite(), location.hostname));

// The CrazyGames SDK has to be ready before anything reads a save or asks for
// an ad, but not before the city starts building: the game waits on `sdkReady`
// only when it needs it. It resolves instantly (and harmlessly) off-platform.
const sdkReady = CG.init();
const game = new Game(document.getElementById('game'), sdkReady);
new HomeLayout();
// Console handle for debugging and the browser tests (built with VITE_DEBUG=1).
// Never in a release build: it would let anyone hand their auto to the AI
// (__game.debugAutopilot()), online races included.
if (import.meta.env.DEV || import.meta.env.VITE_DEBUG) window.__game = game;
game.init().catch((err) => {
  console.error(err);
  const t = document.getElementById('loadText');
  if (t) t.textContent = 'Something went wrong: ' + err.message;
});
