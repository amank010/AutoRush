/**
 * A crew's invite link (?crew=CODE), or a crew the player was joining when
 * they had to sign in first: kept for this tab until it's used, over the
 * reload a sign-in can bring. ui/crew/ opens it once the home is quiet.
 */
import { INVITE } from '../progress/crewRules.js';

const KEY = 'autorush.crewWant';

/** { invite } or { id }, or null. */
export function wantedCrew(storage = tab()) {
  try {
    const w = JSON.parse(storage?.getItem(KEY) ?? 'null');
    return w && (INVITE.test(w.invite ?? '') || typeof w.id === 'string') ? w : null;
  } catch {
    return null;
  }
}

export function wantCrew(by, storage = tab()) {
  try {
    if (by) storage?.setItem(KEY, JSON.stringify(by.invite ? { invite: by.invite } : { id: by.id }));
    else storage?.removeItem(KEY);
  } catch {
    /* no storage: this page only */
  }
}

/** The link this page was opened with, kept (params: the page's own). Whether a crew is waiting now. */
export function takeCrewLink(params, storage = tab()) {
  const code = params.get('crew')?.trim().toUpperCase();
  if (code && INVITE.test(code)) wantCrew({ invite: code }, storage);
  return !!wantedCrew(storage);
}

function tab() {
  try {
    return globalThis.sessionStorage;
  } catch {
    return null;
  }
}
