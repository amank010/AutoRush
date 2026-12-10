/**
 * Phone reminders, in the Android app only (the user's pick, 9 Dec 2026):
 * "Your free box is ready", at most once a day, and only once the player
 * turns it on (Settings → General). Uses Capacitor's LocalNotifications
 * plugin when the app has it (the android-app branch: npm i
 * @capacitor/local-notifications, then npx cap sync); in a browser, or an app
 * build without the plugin, it isn't offered at all.
 */

export const REMIND_ID = 4001;
const KEY = 'reminders'; // { on, last } (last: ms the last reminder was set for)
const MIN_GAP = 20 * 3600 * 1000; // at most once a day (a little slack for the box's 4 h)
const QUIET_FROM = 22; // no reminder from 10 pm…
const QUIET_TO = 10; // …to 10 am, local time: it waits till 10

/** When to remind, for a box ready at `ready` (ms): after the quiet hours, a day after the last. */
export function remindAt(ready, last = 0, now = Date.now()) {
  let at = Math.max(ready, now + 60_000, last ? last + MIN_GAP : 0);
  const d = new Date(at);
  const h = d.getHours();
  if (h >= QUIET_FROM || h < QUIET_TO) {
    if (h >= QUIET_FROM) d.setDate(d.getDate() + 1);
    d.setHours(QUIET_TO, 0, 0, 0);
    at = d.getTime();
  }
  return at;
}

export class Reminders {
  /** store: core/storage.js. boxReadyAt(): ms when the next free box can be opened. */
  constructor({ store, boxReadyAt, plugin = globalThis.Capacitor?.Plugins?.LocalNotifications }) {
    this.store = store;
    this.boxReadyAt = boxReadyAt;
    this.plugin = plugin && globalThis.Capacitor?.isNativePlatform?.() !== false ? plugin : null;
    // (put away: the next one is set for the box then waiting)
    globalThis.document?.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.plan());
  }

  /** Whether this copy of the game can remind at all (the app, with the plugin). */
  get available() {
    return !!this.plugin;
  }

  get on() {
    return !!this.store(KEY)?.on;
  }

  /** Turn them on (asks the phone's permission first) or off. Resolves to whether they are on. */
  async set(on) {
    if (!this.plugin) return false;
    if (on) {
      try {
        let perm = await this.plugin.checkPermissions();
        if (perm.display !== 'granted') perm = await this.plugin.requestPermissions();
        if (perm.display !== 'granted') on = false;
      } catch {
        on = false;
      }
    }
    this.store(KEY, { ...(this.store(KEY) || {}), on });
    if (on) await this.plan();
    else await this._cancel();
    return on;
  }

  /** Set the one reminder for the next free box (replacing any set before). */
  async plan() {
    if (!this.plugin || !this.on) return;
    const saved = this.store(KEY) || {};
    const at = remindAt(this.boxReadyAt(), saved.last && saved.last > Date.now() ? 0 : saved.last);
    try {
      await this._cancel();
      await this.plugin.schedule({
        notifications: [{ id: REMIND_ID, title: 'Your free box is ready', body: 'Coins or an N₂O start inside. Come and open it!', schedule: { at: new Date(at), allowWhileIdle: true } }],
      });
      this.store(KEY, { ...saved, on: true, last: at });
    } catch {
      /* the phone said no: nothing set */
    }
  }

  async _cancel() {
    try {
      await this.plugin?.cancel({ notifications: [{ id: REMIND_ID }] });
    } catch {
      /* nothing was set */
    }
  }
}
