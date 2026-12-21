/**
 * The account's place in the game: the button in the home screen's top right
 * corner, the dialog it opens, and the reminder that opens that dialog by
 * itself (prompt.js). main.js mounts it once the game is up (on our own site
 * only). The sign-in logic itself is account/.
 */
import './account.css';
import { LIVERIES } from '../../vehicles/liveries.js';
import { CITY_TRACKS } from '../../track/layouts/index.js';
import { track } from '../../core/gtag.js';
import { fmtPts } from '../points.js';
import { AccountButton } from './AccountButton.js';
import { AccountDialog, NOTE_KEY } from './AccountDialog.js';
import { SignInPrompt } from './prompt.js';
import { ResetNotice } from './notice.js';

/** The name a signed-in player races under online until they pick one: their first name (never part of their email). */
const onlineName = (player) => player?.givenName || player?.name?.split(/\s+/)[0] || null;

/**
 * An Analytics event (core/gtag.js: Google Analytics' recommended sign_up and
 * login, method Google). Nothing about who: no email, no account id. Debug
 * builds also keep a list for the browser tests, across a sign-in's restart.
 */
function report(name, params) {
  track(name, params);
  if (import.meta.env.DEV || import.meta.env.VITE_DEBUG) {
    try {
      const log = JSON.parse(sessionStorage.getItem('autorush.analyticsLog') || '[]');
      log.push([name, params]);
      sessionStorage.setItem('autorush.analyticsLog', JSON.stringify(log));
    } catch {
      /* no session storage */
    }
  }
}

/** The banner shown after the game restarted for an account change (bonus: the sign-in bonus it brought). */
const NOTES = {
  'signed-in': (name, bonus) => ({
    title: 'PROGRESS LOADED',
    text: `Welcome back${name ? `, ${name}` : ''}: your progress is here` + (bonus ? `, plus ${fmtPts(bonus)} bonus coins` : ''),
    ...(bonus ? { duration: 5 } : {}),
  }),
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
    onSignedIn: ({ created, bonus }) => {
      report(created ? 'sign_up' : 'login', { method: 'Google' });
      // (the bonus is in the progress already, account/: the wallet shows it)
      if (bonus) game._refreshWallet?.(true);
    },
    click: () => {
      game.audio.init();
      game.audio.click();
    },
    summary: () => {
      const p = game.profile;
      return {
        points: p.points,
        autos: [LIVERIES.filter((lv) => p.owns(lv.id)).length, LIVERIES.filter((lv) => !lv.reward || p.owns(lv.id)).length],
        tracks: [CITY_TRACKS.filter((t) => p.ownsTrack(t.id)).length, CITY_TRACKS.length],
        wins: p.wins,
      };
    },
  });
  const button = new AccountButton({ bar, onOpen: (opener) => dialog.open(opener) });
  // and now and then it comes by itself: at the start for a player back for another visit, after a race for a new one (prompt.js)
  const prompt = new SignInPrompt({ game, service, open: ({ onClose }) => dialog.open(null, { auto: true, onClose }), report });
  // and a player whose progress the admin reset for cheating is told so, once, before anything else (notice.js)
  new ResetNotice({ service, game });
  const render = () => {
    button.render({ available: service.available, player: service.player });
    // online, a signed-in player races under their first name until they pick another
    if (service.player) game.lobby?.useAccountName(onlineName(service.player));
    if (service.endedNote) say(game, service.endedNote);
    service.endedNote = null;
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
  return { button, dialog, prompt };
}

/** note: a NOTES key, with ':' and the sign-in bonus after it ('signed-in:500'). */
function say(game, note, name) {
  const [key, extra] = String(note).split(':');
  const make = NOTES[key];
  const bonus = Number.parseInt(extra, 10);
  if (make) game.notify({ icon: 'account', duration: 4, ...make(name, Number.isSafeInteger(bonus) && bonus > 0 ? bonus : 0) });
}
