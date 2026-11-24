/**
 * Online races: the banner for racers who have just gone (left, or lost their
 * connection). Everyone who goes at about the same moment shares one banner:
 * a whole room quitting at once is one line, not seven banners in a row
 * holding the top of the screen. When nobody is left on the road but the
 * player, it says what that means for them.
 */

/** "A", "A and B", "A, B and C", "A, B and 5 more". */
export function nameList(names) {
  const n = names.length;
  if (n <= 1) return names[0] || '';
  if (n === 2) return `${names[0]} and ${names[1]}`;
  if (n === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${n - 2} more`;
}

/**
 * outs: [{ name, why }], why: 'left', 'lost' (their connection went: the page
 * closed without a word, the network gone) or 'retired' (a friend back to the
 * room). alone: nobody else is on the road now; beaten: someone is over the
 * line already (the race isn't the player's to win); pub: Play Online (a race
 * of strangers; else a friends' room). Returns a Game.notify() banner.
 */
export function departureNote(outs, { alone = false, beaten = false, pub = true } = {}) {
  const n = outs.length;
  const why = outs.every((o) => o.why === outs[0].why) ? outs[0]?.why : 'left';
  const did = why === 'lost' ? 'lost connection' : why === 'retired' ? (n === 1 ? 'is out of the race' : 'are out of the race') : pub ? 'left the race' : 'left the room';
  const text = `${nameList(outs.map((o) => o.name))} ${did}`;
  if (alone) {
    // (the last of the others: their name; several at once: what it means, short enough for a phone)
    const finish = beaten ? 'finish your laps' : 'finish your laps to win';
    if (n === 1) return { icon: 'friends', title: 'RACER LEFT', text: `${text} — ${finish}`, duration: 4 };
    return { icon: 'friends', title: 'EVERYONE ELSE LEFT', text: beaten ? 'You’re the last one racing — finish your laps' : 'The race is yours — finish your laps to win', duration: 4 };
  }
  return { icon: 'friends', title: n === 1 ? 'RACER LEFT' : `${n} RACERS LEFT`, text, duration: 3 };
}
