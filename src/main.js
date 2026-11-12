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

// The About / Privacy / Terms pages only exist on autorush.autos and on a
// local dev server (public/); on a portal build the menu's footer links would
// 404, so they are dropped there.
if (!ownSite() && !localSite()) document.getElementById('siteLinks')?.remove();
// The dot on "Support" goes once the support page has been opened (page.js).
try {
  if (localStorage.getItem('autorush.supportSeen')) document.querySelector('#siteLinks .support-dot')?.remove();
} catch {
  // storage blocked: the dot stays
}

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
