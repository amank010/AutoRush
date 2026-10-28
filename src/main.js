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
import { ownSite } from './core/ads.js';
import { inject } from '@vercel/analytics';

// Only on our own Vercel deployment: everywhere else (CrazyGames' CDN, itch,
// a local build) the script 404s and puts an error in the console, which is
// exactly the kind of thing portal QA flags.
if (/(^|\.)autorush\.autos$|\.vercel\.app$/.test(location.hostname)) inject();

// The About / Privacy / Terms pages only exist on autorush.autos; on a portal
// build the menu's footer links would 404, so they are dropped there.
if (!ownSite()) document.getElementById('siteLinks')?.remove();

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
