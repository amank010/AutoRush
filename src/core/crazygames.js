/**
 * CrazyGames HTML5 SDK v3 — https://docs.crazygames.com/sdk/
 *
 * The SDK is loaded from their CDN by an async <script id="cg-sdk"> in
 * index.html, so it may simply not be there: self-hosted builds on
 * autorush.autos, an offline `npm run dev`, an ad blocker eating the request.
 * Every call below therefore degrades to a no-op instead of throwing, and
 * `init()` never blocks the game for more than a moment. The game builds its
 * city while init() is still running and only waits for it before reading
 * saves.
 *
 * `environment` is 'crazygames' on the platform itself, 'local' on localhost
 * and 'disabled' on any other domain. Ads only ever run in the first case; the
 * storage helpers work everywhere.
 */

const INIT_TIMEOUT = 4000; // don't let a blocked CDN hold up the loading screen
// On CrazyGames (and the SDK's local mode) the player's saves live in the SDK:
// a slow connection is worth waiting for, or the game starts from an empty
// profile. An ad blocker fails the script at once, so this only costs time
// when the SDK really is on its way.
const PLATFORM_TIMEOUT = 15000;
const ON_PLATFORM = /(^|\.)crazygames\.[a-z.]+$|^(localhost|127\.0\.0\.1)$/;
const initTimeout = () => (ON_PLATFORM.test(location.hostname) ? PLATFORM_TIMEOUT : INIT_TIMEOUT);
const NO_ADS_KEY = 'autorush.noAds';
const NO_ADS_FOR = 12 * 3600 * 1000; // after "ads disabled in Basic Launch", don't offer rewarded ads for a while
const GAMEPLAY_GAP = 1100; // ms: the SDK refuses (and logs an error for) start/stop calls under 1 s apart
// no ad to show: not a bug (https://docs.crazygames.com/sdk/video-ads/)
const ROUTINE_AD_ERRORS = new Set(['adCooldown', 'unfilled', 'adblock', 'adsDisabledBasicLaunch', 'adsDisabled']);
/**
 * Our own sites and other portals, where the SDK never initialises: waiting
 * for it there only held up every page load by INIT_TIMEOUT. (Listed rather
 * than detecting CrazyGames, so a CrazyGames domain we don't know about still
 * waits for its cloud saves.)
 */
const OFF_PLATFORM = /(^|\.)(autorush\.autos|vercel\.app|itch\.io|itch\.zone|hwcdn\.net)$/;

const sdk = () => window.CrazyGames?.SDK;

/** Resolve once the async SDK <script> has loaded or failed (or timed out). */
function scriptLoaded() {
  const el = document.getElementById('cg-sdk');
  // (already loaded without an SDK in it, or failed, e.g. blocked: its event has been and
  // gone, and waiting for it held the loading screen up the whole timeout, 15 s)
  if (sdk() || !el || el.dataset.done) return Promise.resolve();
  return new Promise((resolve) => {
    el.addEventListener('load', resolve, { once: true });
    el.addEventListener('error', resolve, { once: true });
    setTimeout(resolve, initTimeout());
  });
}

/**
 * Run an SDK call, swallowing anything the SDK throws at us. Nothing is
 * called before the SDK has initialised: off the platform (our own domain)
 * it never does, and every call would only log an error.
 */
function call(fn, fallback) {
  const s = sdk();
  if (!s || !CG.ready) return fallback;
  try {
    return fn(s);
  } catch (err) {
    console.warn('[crazygames]', err);
    return fallback;
  }
}

export const CG = {
  ready: false,
  environment: 'disabled',

  /** True on the CrazyGames platform, where ads and cloud saves are real. */
  get onPlatform() {
    return this.environment === 'crazygames';
  },

  async init() {
    if (OFF_PLATFORM.test(location.hostname)) return; // saves use localStorage
    await scriptLoaded();
    const s = sdk();
    if (!s) return;
    // ready only once init has really finished (even if that is after the
    // timeout: a slow CDN on CrazyGames still gets its saves and ads)
    let started;
    try {
      started = Promise.resolve(s.init()).then(
        () => {
          this.ready = true;
          this.environment = s.environment || 'disabled';
        },
        (err) => console.warn('[crazygames] init failed', err)
      );
    } catch (err) {
      console.warn('[crazygames] init failed', err);
      return;
    }
    await Promise.race([started, new Promise((r) => setTimeout(r, initTimeout()))]);
  },

  // ---------------------------------------------------------------- loading
  loadingStart() {
    call((s) => s.game.loadingStart());
  },

  loadingStop() {
    call((s) => s.game.loadingStop());
  },

  // --------------------------------------------------------------- gameplay
  // gameplayStart on every countdown / unpause, gameplayStop on every break
  // (pause, results, menu). The platform uses these to time its own ad breaks,
  // so they have to bracket actual driving and nothing else.
  // A quick pause and unpause would be two calls within a second: the SDK
  // only ever hears the state gameplay has settled in, at most once a second.
  gameplayStart() {
    this._setPlaying(true);
  },

  gameplayStop() {
    this._setPlaying(false);
  },

  _setPlaying(on) {
    this._want = on;
    if (this._gameplayTimer) return; // the pending call sends the latest state
    const wait = (this._gameplayAt ?? -Infinity) + GAMEPLAY_GAP - performance.now();
    if (wait > 0) {
      this._gameplayTimer = setTimeout(() => {
        this._gameplayTimer = 0;
        this._sendPlaying();
      }, wait);
    } else this._sendPlaying();
  },

  _sendPlaying() {
    if (this._want === !!this._playing) return;
    this._playing = this._want;
    this._gameplayAt = performance.now();
    if (this._playing) call((s) => s.game.gameplayStart());
    else call((s) => s.game.gameplayStop());
  },

  /** Confetti on the CrazyGames page. Wins and new best laps only. */
  happytime() {
    call((s) => s.game.happytime());
  },

  // ------------------------------------------------------------ multiplayer
  // https://docs.crazygames.com/requirements/multiplayer/ — the game tells
  // the platform which room the player is in (so friends can join from the
  // CrazyGames UI), opens straight into a room for "instant multiplayer", and
  // switches rooms when an invite is accepted mid-game.

  /** A parameter of the CrazyGames invite link the game was opened from. */
  inviteParam(name) {
    return call((s) => s.game.getInviteParam(name), null);
  },

  /** A link to this game on CrazyGames that carries `params`, or null elsewhere. */
  inviteLink(params) {
    if (!this.onPlatform) return null;
    return call((s) => s.game.inviteLink(params), null);
  },

  /** Launched from the CrazyGames "play with friends" UI: go straight into a room. */
  get isInstantMultiplayer() {
    return !!call((s) => s.game.isInstantMultiplayer, false);
  },

  /**
   * The player is in room `roomId`; `joinable` while friends can still come
   * in. The invite button (shown only while joinable) carries the same
   * parameters as the room, so a friend's click lands in it.
   */
  updateRoom(roomId, joinable, inviteParams) {
    call((s) => s.game.updateRoom({ roomId, isJoinable: joinable, inviteParams }));
    if (joinable) call((s) => s.game.showInviteButton(inviteParams));
    else call((s) => s.game.hideInviteButton());
  },

  leftRoom() {
    call((s) => s.game.hideInviteButton());
    call((s) => s.game.leftRoom());
  },

  /** fn(inviteParams): a friend's invite was accepted while the game is open. */
  onJoinRoom(fn) {
    call((s) => s.game.addJoinRoomListener(fn));
  },

  /**
   * The logged-in player's CrazyGames username, or null. Only on the
   * platform: the SDK's local mode invents a "User1" for every tab.
   */
  async username() {
    const s = sdk();
    if (!s || !this.onPlatform) return null;
    try {
      if (!s.user.isUserAccountAvailable) return null;
      const user = await s.user.getUser();
      return user?.username || null;
    } catch {
      return null;
    }
  },

  /**
   * The player's device as the platform sees it: 'desktop', 'tablet' or
   * 'mobile' (null off it). CrazyGames asks games to show touch controls by
   * this, not by sniffing for a touch screen.
   */
  get deviceType() {
    const type = call((s) => s.user?.systemInfo?.device?.type, null);
    return ['desktop', 'tablet', 'mobile'].includes(type) ? type : null;
  },

  // --------------------------------------------------------------- settings
  /** fn(settings) now and whenever the platform changes them ({ muteAudio, disableChat }). */
  onSettings(fn) {
    const now = call((s) => s.game.settings, null);
    if (now) fn(now);
    call((s) => s.game.addSettingsChangeListener(fn));
  },

  // -------------------------------------------------------------------- ads
  /**
   * Show a midgame ad and resolve once it is over (or immediately if there is
   * no ad to show). `onStart` / `onEnd` bracket the ad so the caller can mute
   * and freeze the game, as the SDK docs require.
   *
   * Resolves rather than rejects on error: a missing ad must never stop a race
   * from starting.
   */
  midgameAd({ onStart, onEnd } = {}) {
    if (!this.onPlatform) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      const done = (shown) => {
        if (settled) return;
        settled = true;
        onEnd?.();
        resolve(shown);
      };
      const ok = call(
        (s) => {
          s.ad.requestAd('midgame', {
            adStarted: () => onStart?.(),
            adFinished: () => done(true),
            adError: (err) => {
              this._adError(err);
              done(false);
            },
          });
          return true;
        },
        false
      );
      if (!ok) done(false);
      // belt and braces: if no callback ever fires, carry on anyway
      setTimeout(() => done(false), 45000);
    });
  },

  /**
   * A rewarded ad the player asked for (double the race's points). Resolves
   * { ok, code }: ok only when the ad played to the end. The same muting
   * contract as midgameAd, and it never rejects.
   */
  rewardedAd({ onStart, onEnd } = {}) {
    if (!this.canOfferRewarded) return Promise.resolve({ ok: false, code: 'unavailable' });
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok, code) => {
        if (settled) return;
        settled = true;
        onEnd?.();
        resolve({ ok, code });
      };
      const sent = call(
        (s) => {
          s.ad.requestAd('rewarded', {
            adStarted: () => onStart?.(),
            adFinished: () => done(true),
            adError: (err) => {
              this._adError(err);
              done(false, err?.code || 'other');
            },
          });
          return true;
        },
        false
      );
      if (!sent) done(false, 'other');
      setTimeout(() => done(false, 'timeout'), 60000);
    });
  },

  /** Worth offering a rewarded ad: on CrazyGames, past Basic Launch, no ad blocker seen. */
  get canOfferRewarded() {
    if (!this.onPlatform || this._noAds) return false;
    try {
      const at = +localStorage.getItem(NO_ADS_KEY);
      return !(at && Date.now() - at < NO_ADS_FOR);
    } catch {
      return true;
    }
  },

  /** An ad request failed: log real errors, and remember when ads are off. */
  _adError(err) {
    const code = err?.code;
    // cooldown / no fill / ads off are normal, not bugs
    if (!ROUTINE_AD_ERRORS.has(code)) console.warn('[crazygames] ad', err);
    if (code === 'adblock' || code === 'adsDisabledBasicLaunch') this._noAds = code;
    if (code === 'adsDisabledBasicLaunch') {
      try {
        localStorage.setItem(NO_ADS_KEY, String(Date.now()));
      } catch {
        /* storage unavailable: the session flag still holds */
      }
    }
  },

  // ---------------------------------------------------------------- storage
  // Games run inside a cross-origin iframe on CrazyGames and some browsers
  // (Safari in particular) refuse localStorage there, which would silently
  // lose every best lap. The SDK's data module writes to the player's account
  // when they are logged in and falls back to localStorage when they are not.
  /**
   * Whether saves go through the SDK, decided the first time a save is
   * touched and then kept for the session: an SDK that only finishes
   * initialising later must not replace the player's real save with the
   * empty profile this session had to start from.
   */
  _savesInSdk() {
    this._saveViaSdk ??= !!(sdk() && this.ready);
    return this._saveViaSdk;
  },

  getItem(key) {
    if (this._savesInSdk()) {
      const viaSdk = call((s) => s.data.getItem(key), undefined);
      if (viaSdk !== undefined) return viaSdk;
    }
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },

  setItem(key, value) {
    const viaSdk =
      this._savesInSdk() &&
      call((s) => {
        s.data.setItem(key, value);
        return true;
      }, false);
    if (viaSdk) return;
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage unavailable */
    }
  },
};
