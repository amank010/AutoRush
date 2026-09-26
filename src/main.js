import '@fontsource/bangers';
import '@fontsource/teko/400.css';
import '@fontsource/teko/600.css';
import '@fontsource/teko/700.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import './styles.css';
import { Game } from './Game.js';
import { inject } from '@vercel/analytics';

inject();

const game = new Game(document.getElementById('game'));
window.__game = game; // handy for debugging from the console
game.init().catch((err) => {
  console.error(err);
  const t = document.getElementById('loadText');
  if (t) t.textContent = 'Something went wrong: ' + err.message;
});
