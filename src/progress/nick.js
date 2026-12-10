/**
 * Made-up names for the weekly leaderboards (the user's pick, 9 Dec 2026):
 * nobody types a name, so no one's real name and nothing rude ever shows.
 * Made once from this device's id, kept in the save (profile.nick), so a
 * player who signs in keeps theirs on every device. The API takes only names
 * this makes (isNick).
 */

export const NICK_ADJ = ['Turbo', 'Speedy', 'Rocket', 'Lucky', 'Desi', 'Mighty', 'Swift', 'Jolly', 'Fearless', 'Rapid', 'Zippy', 'Royal', 'Cool', 'Bindaas', 'Masala', 'Golden', 'Thunder', 'Neon', 'Chatpata', 'Josh'];
export const NICK_NOUN = ['Rickshaw', 'Auto', 'Bajaj', 'Driver', 'Ustaad', 'Tiger', 'Cheetah', 'Bullet', 'Rider', 'Racer', 'Tuktuk', 'Wala', 'Express', 'Meter', 'Horn', 'Chakka', 'Comet', 'Pilot', 'Sultan', 'Raja'];

const NICK = new RegExp(`^(${NICK_ADJ.join('|')})(${NICK_NOUN.join('|')})[1-9][0-9]$`);

/** FNV-1a over a string. */
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The name for a seed (a device id): "TurboRickshaw42". */
export function makeNick(seed) {
  const h = hash(String(seed));
  return `${NICK_ADJ[h % NICK_ADJ.length]}${NICK_NOUN[Math.floor(h / 32) % NICK_NOUN.length]}${10 + (Math.floor(h / 1024) % 90)}`;
}

/** Whether a name is one makeNick could have made. */
export const isNick = (name) => typeof name === 'string' && NICK.test(name);
