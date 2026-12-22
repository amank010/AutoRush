/**
 * Crews (22 Dec 2026): players' own groups, a company's people, a college, a
 * bunch of friends. What the game (ui/crew/) and the API (api/src/routes/
 * crews.js) both go by: how big a crew gets, who may do what, the crest's
 * parts, and the week's goal. Everything a crew counts comes from races the
 * API settled itself (api/src/routes/wallet.js), never from the game's word.
 */

/** The most players in a crew. */
export const CREW_MAX = 100;
export const NAME_MIN = 3;
export const NAME_MAX = 28;
export const TAG_MIN = 2;
export const TAG_MAX = 4;
export const ABOUT_MAX = 140;
/** A member's own name in the crew (only the crew sees it; everyone else sees their made-up one, progress/nick.js). */
export const MEMBER_NAME_MAX = 20;

/** What kind of crew it is: { id, label }. */
export const KINDS = [
  { id: 'company', label: 'Company' },
  { id: 'college', label: 'College' },
  { id: 'friends', label: 'Friends' },
  { id: 'city', label: 'City' },
  { id: 'other', label: 'Other' },
];
/** Who can join: anyone, anyone a leader says yes to, or only through the invite link. */
export const JOIN_BY = [
  { id: 'open', label: 'Anyone', short: 'OPEN' },
  { id: 'ask', label: 'Ask first', short: 'ASK TO JOIN' },
  { id: 'invite', label: 'Invite link only', short: 'INVITE ONLY' },
];

/** A member's part, highest first. The leader made the crew (or was handed it); co-leaders help run it. */
export const ROLES = ['leader', 'co', 'member'];
export const ROLE_LABEL = { leader: 'LEADER', co: 'CO-LEADER', member: '' };
/** Whether `role` runs the crew: lets people in, takes them out, changes its details. */
export const runs = (role) => role === 'leader' || role === 'co';
/** Whether someone with role `mine` may take `theirs` out of the crew. */
export const mayRemove = (mine, theirs) => (mine === 'leader' && theirs !== 'leader') || (mine === 'co' && theirs === 'member');

/** The crest: a shape in two colours with the crew's tag on it. Kept as places in these lists: only ever add at the end. */
export const CREST_SHAPES = ['shield', 'round', 'diamond', 'hex', 'plate', 'star'];
export const CREST_COLORS = ['#ff3d8b', '#ff8a1f', '#ffd21f', '#e5322d', '#7b4bff', '#2f6bff', '#22b8e6', '#fff3dc', '#1c1530', '#8c1d40'];
/** Whether two of the crest's colours tell apart (the tag must read on its shape). */
export const crestOk = ({ shape, c1, c2 }) => Number.isInteger(shape) && !!CREST_SHAPES[shape] && Number.isInteger(c1) && !!CREST_COLORS[c1] && Number.isInteger(c2) && !!CREST_COLORS[c2] && c1 !== c2;

/** Coins one race can add to a crew's week at most (a long Hard race pays about 6,000; an event's prize money is far more). */
export const RACE_POINTS_CAP = 10_000;

/**
 * The week's goal: the crew finishes this many races together before Monday
 * (5 each, never under 15 nor over 200, so a big crew with sleepers can still
 * make it), and everyone who finished GOAL_MINE of them or more gets GOAL_PAY.
 */
export const GOAL_EACH = 5;
export const GOAL_LEAST = 15;
export const GOAL_MOST = 200;
export const GOAL_MINE = 3;
export const GOAL_PAY = 2000;
export const goalTarget = (size) => Math.min(GOAL_MOST, Math.max(GOAL_LEAST, GOAL_EACH * Math.max(1, Math.floor(size) || 1)));

/** Races in all that make the crew's news. */
export const RACE_MARKS = [50, 100, 250, 500, 1000, 2500, 5000];

/** A room opened for the crew is on its page this long. */
export const CALL_MS = 20 * 60_000;

/** A tag from a crew's name: its initials, or its first letters ("Tata Motors" → TM, "Infosys" → INF). */
export function tagFrom(name) {
  const words = String(name ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (!words.length) return '';
  const tag = words.length > 1 ? words.map((w) => w[0]).join('') : words[0];
  return tag.slice(0, words.length > 1 ? TAG_MAX : 3);
}
/** A typed tag as it may be kept: capitals and digits. */
export const cleanTag = (t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, TAG_MAX);
export const tagOk = (t) => typeof t === 'string' && t.length >= TAG_MIN && t === cleanTag(t);

/** An invite code as it comes in a link (?crew=…). */
export const INVITE = /^[A-HJ-NP-Z2-9]{8}$/;
