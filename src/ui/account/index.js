/**
 * The account's place in the game: the button in the home screen's top right
 * corner and the dialog it opens. main.js mounts it once the game is up (on
 * our own site only). The sign-in logic itself is account/.
 */
import './account.css';
import { LIVERIES } from '../../vehicles/liveries.js';
import { TRACKS } from '../../track/layouts/index.js';
import { AccountButton } from './AccountButton.js';
import { AccountDialog, NOTE_KEY } from './AccountDialog.js';

/** The name a signed-in player races under online until they pick one: their first name (never part of their email). */
const onlineName = (player) => player?.givenName || player?.name?.split(/\s+/)[0] || null;

/**
 * The "new update" card (ui/news.js) announcing sign-in, with a SIGN IN
 * button: for players who aren't signed in, while sign-in is switched on.
 * Like every announcement it comes a few times, then stops on its date.
 */
export const SIGN_IN_NEWS = { id: 'signin-2026-11', until: '2027-01-31', shows: 3, ms: 9000 };
const SIGN_IN_CARD = {
  icons:
    '<i class="news-ico"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4.2" fill="currentColor"/><path d="M3.8 20.6c.7-4.3 4-6.9 8.2-6.9s7.5 2.6 8.2 6.9z" fill="currentColor"/></svg></i>',
  kicker: 'UPDATE',
  title: 'SAVE YOUR PROGRESS',
  action: 'SIGN IN',
  cls: 'news-signin', // (account.css: the compact look)
};

/** The banner shown after the game restarted for an account change. */
const NOTES = {
  'signed-in': (name) => ({ title: 'PROGRESS LOADED', text: `Welcome back${name ? `, ${name}` : ''}: your progress is here` }),
  'signed-out': () => ({ title: 'SIGNED OUT', text: 'Your progress is safe in your account' }),
  deleted: () => ({ title: 'ACCOUNT DELETED', text: 'Your account and its progress are gone' }),
  expired: () => ({ title: 'SIGNED OUT', text: 'Sign in again to keep saving to your account' }),
};

/** service: account/index.js AccountService. game: the running Game. */
export function mountAccountUI(service, game) {
  const bar = document.querySelector('#menu .wallet-bar');
  if (!bar) return null;
  const dialog = new AccountDialog({
    service,
    click: () => {
      game.audio.init();
      game.audio.click();
    },
    summary: () => {
      const p = game.profile;
      return {
        points: p.points,
        autos: [LIVERIES.filter((lv) => p.owns(lv.id)).length, LIVERIES.length],
        tracks: [TRACKS.filter((t) => p.ownsTrack(t.id)).length, TRACKS.length],
        wins: p.wins,
      };
    },
  });
  const button = new AccountButton({ bar, onOpen: (opener) => dialog.open(opener) });
  // the update card announces it (SIGN IN opens the box, as the button does)
  const offered = () => service.available && !service.signedIn;
  game.news?.offer(SIGN_IN_NEWS, { when: offered, content: SIGN_IN_CARD, onAction: () => dialog.open(button.el) });
  const render = () => {
    button.render({ available: service.available, player: service.player });
    // online, a signed-in player races under their first name until they pick another
    if (service.player) game.lobby?.useAccountName(onlineName(service.player));
    if (service.endedNote) say(game, service.endedNote);
    service.endedNote = null;
    // (sign-in can switch on after the start, its answer still on the way: the card may come then)
    if (offered() && game.news?.canShow) game._maybeNews?.();
  };
  service.on('change', render);
  render();

  // back from a restart for an account change: say what happened
  let note = null;
  try {
    note = sessionStorage.getItem(NOTE_KEY);
    sessionStorage.removeItem(NOTE_KEY);
  } catch {
    /* no session storage */
  }
  if (note) say(game, note, service.player?.givenName);
  return { button, dialog };
}

function say(game, note, name) {
  const make = NOTES[note];
  if (make) game.notify({ icon: 'account', duration: 4, ...make(name) });
}
