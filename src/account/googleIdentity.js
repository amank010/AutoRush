/**
 * Google's own "Sign in with Google" button (Google Identity Services).
 * https://developers.google.com/identity/gsi/web/reference/js-reference
 *
 * Google's script is only fetched when a player opens the sign-in box, so
 * it never slows the game's start. The button hands back an ID token (the
 * "credential") for the API to check.
 */

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const LOAD_TIMEOUT_MS = 15_000;

let loading = null;
let initialisedFor = null;
let onCredential = null;

/** google.accounts.id, once Google's script is in. Rejects if it can't be fetched. */
export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    const fail = (message) => {
      loading = null; // (the next attempt fetches it again)
      script.remove();
      reject(new Error(message));
    };
    const timer = setTimeout(() => fail('Google sign-in took too long to load.'), LOAD_TIMEOUT_MS);
    script.onload = () => {
      clearTimeout(timer);
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else fail('Google sign-in did not start.');
    };
    script.onerror = () => {
      clearTimeout(timer);
      fail('Couldn’t reach Google. Check your connection and try again.');
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Draw Google's button into `el`. callback(credential) runs when the player
 * has picked their Google account.
 */
export async function renderGoogleButton(el, { clientId, callback, width = 280 }) {
  const id = await loadGoogleIdentity();
  onCredential = callback;
  if (initialisedFor !== clientId) {
    id.initialize({
      client_id: clientId,
      callback: (response) => onCredential?.(response.credential),
      auto_select: false,
      cancel_on_tap_outside: true,
      context: 'signin',
      ux_mode: 'popup',
      itp_support: true,
    });
    initialisedFor = clientId;
  }
  el.replaceChildren();
  id.renderButton(el, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'left', width: Math.round(Math.max(200, Math.min(400, width))) });
}

/** After signing out: Google mustn't sign the player straight back in next time. */
export function forgetGoogleChoice() {
  try {
    window.google?.accounts?.id?.disableAutoSelect();
  } catch {
    /* Google's script never loaded: nothing to forget */
  }
}
