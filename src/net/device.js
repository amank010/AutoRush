/**
 * This browser's own random id: 16 random bytes, made once and kept in
 * localStorage. It goes to the race server when joining a room, which keeps
 * only a hash of it and never passes it on (server/app/moderation.py): it is
 * how the players someone has blocked stay blocked in any room. It is not
 * Analytics' id and is linked to nothing else; clearing the browser's data
 * (or the app's) makes a new one, and blocks start again.
 */
const KEY = 'autorush.device';
const ID = /^[A-Za-z0-9_-]{22}$/;

/** storage: a localStorage-like object (tests pass their own). */
export function deviceId(storage = localStore()) {
  try {
    const saved = storage?.getItem(KEY);
    if (saved && ID.test(saved)) return saved;
  } catch {
    /* storage refused: a new id for this visit */
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  try {
    storage?.setItem(KEY, id);
  } catch {
    /* storage refused: blocks last for this visit only */
  }
  return id;
}

function localStore() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
