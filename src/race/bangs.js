import { countryOf } from '../track/cities.js';

/** The comic-book bangs, in the country's own tongue: an auto going over, a blast, a wreck. */
const BANGS = {
  in: { crash: ['DHADAAM!', 'DHISHOOM!', 'KHATAAK!', 'DHAMAKA!'], blast: ['DHAMAKA!', 'BOOM!', 'DHADAAM!'], wreck: ['DHAMAKA!', 'DHADAAM!', 'KABOOM!'] },
  id: { crash: ['GUBRAK!', 'BRAK!', 'JEDER!', 'DUAR!'], blast: ['DUAR!', 'BOOM!', 'JEDER!'], wreck: ['DUAR!', 'GUBRAK!', 'KABOOM!'] },
  th: { crash: ['KHROM!', 'PANG!', 'PLANG!', 'TUUM!'], blast: ['TUUM!', 'BOOM!', 'PRIANG!'], wreck: ['TUUM!', 'KHROM!', 'KABOOM!'] },
};

/** A word for it (kind: 'crash' | 'blast' | 'wreck') on this track. */
export function bang(track, kind) {
  const words = (BANGS[countryOf(track?.layout?.city)] || BANGS.in)[kind];
  return words[Math.floor(Math.random() * words.length)];
}
