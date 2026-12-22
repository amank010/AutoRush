/**
 * Names and lines players type (a crew's name, its about line, a member's
 * name): tidied, and refused if they hold abuse. The race server's chat
 * filter (server/app/chatfilter.py) in JavaScript, with the same words and
 * the same care: disguises (sh!t, f.u.c.k, fuuuck, f u c k) are caught,
 * innocent words that contain one (class, Scunthorpe) are not. Chat masks a
 * bad word; a name with one is refused, so its writer picks another.
 */

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i', '+': 't', '€': 'e', '¡': 'i' };

const WORDS =
  'ass asses arse arses dick dicks cock cocks cum fag fags twat twats tits pussy pussies retard retards retarded rape raped rapist kys stfu fck fuk fuq fucc phuck dumbass jackass slag ' +
  'bc mc bkl bsdk bsdke mkc tmkc mcbc bhencho benchod chut chutiye gand gaand lund loda lodu lauda laude lavda lavde lawda lawde lowda randi randiya randwa raand harami haramkhor haraamkhor kutiya ' +
  'kuttiya chodu chudai jhant jhaant jhantu jhaat jhatu jhaatu chinal hijra hijde hijda betichod ' +
  'लंड लौड़ा लौडा लोडा गांड गाँड हरामी हरामखोर कुतिया झाट चोद चुदाई चूत रंडी';
const WORDS_EXACT = 'nigger niggers nigga niggas niggaz';
const STEMS =
  'fuck shit bitch cunt asshole bastard dickhead faggot slut whore wanker madarchod maderchod madarchot madharchod behenchod bhenchod ' +
  'bahenchod behanchod bhosd bhosad bhosri chutiy chutia chootiy gandu gaandu motherchod ' +
  'मादरचोद मादरचोत बहनचोद बहनचोत भेनचोद भैनचोद बहनचो चूतिया चुतिया चूतिये चुतिये भोसड़ भोसड गांडू गाँडू';
const ALLOW = 'scunthorpe shiitake shiitakes mishit mishits';
/** Whole words that are fine in a name although chat hides them: a company's initials (MC, BC) are its own. */
const NAME_OK = new Set(['bc', 'mc']);

const squeeze = (word, keep) => word.replace(/(.)\1+/gu, (run, c) => c.repeat(Math.min([...run].length, keep)));

/** What a word is under its disguise: lower case, no accents on Latin letters, digits and symbols read as letters, separators gone. */
function skeleton(word) {
  const out = [];
  for (const ch of word.toLowerCase().normalize('NFKD')) {
    if (ch in LEET) out.push(LEET[ch]);
    else if (/\p{Mn}/u.test(ch)) {
      if (!(out.length && out.at(-1).charCodeAt(0) < 128)) out.push(ch);
    } else if (/[\p{L}\p{M}\p{N}]/u.test(ch)) out.push(ch);
  }
  return out.join('');
}

const list = (text) => text.split(' ').filter(Boolean);
const words2 = new Set([...list(WORDS), ...list(WORDS_EXACT)].map((w) => squeeze(skeleton(w), 2)));
const words1 = new Set(list(WORDS).map(skeleton).filter((s) => s === squeeze(s, 1)));
const stems1 = list(STEMS).map((w) => squeeze(skeleton(w), 1));
const allow1 = new Set(list(ALLOW).map((w) => squeeze(skeleton(w), 1)));

/** One word (no spaces in it), disguised or not. */
export function isBad(word) {
  const raw = skeleton(word);
  if (!raw || NAME_OK.has(raw)) return false;
  if (words2.has(squeeze(raw, 2))) return true;
  const one = squeeze(raw, 1);
  if (words1.has(one)) return true;
  if (allow1.has(one)) return false;
  return stems1.some((stem) => one.includes(stem));
}

/** Whether a line holds a bad word, spaced-out letters (f u c k) too. */
export function hasBad(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (words.some((w) => isBad(w) || w.split(/[^\p{L}\p{M}\p{N}@$!+]+/u).some(isBad))) return true;
  let run = '';
  let n = 0;
  for (const w of [...words, '--']) {
    const s = skeleton(w);
    if ([...s].length === 1) {
      run += s;
      n++;
      continue;
    }
    if (n >= 3 && isBad(run)) return true;
    run = '';
    n = 0;
  }
  return false;
}

/** Typed text made safe to show: letters, digits and everyday punctuation of any script, single-spaced, at most `max` characters. */
export function tidy(raw, max) {
  if (typeof raw !== 'string') return '';
  const kept = raw
    .slice(0, max * 4)
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(/[^\p{L}\p{M}\p{N} &'’.,:;!?()+\-–_#@/|*₹$%\u200c\u200d]/gu, '')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1') // (stacked marks: "zalgo" text)
    .replace(/ +/g, ' ')
    .trim();
  return [...kept].slice(0, max).join('').trim();
}

/** A web address, an email address or a phone number: none of them belong in a name or an about line. */
export const hasContact = (text) => /:\/\/|www\.|\S@\S+\.\S|(?:\d[\s().-]?){8,}|\b(?:t\.me|wa\.me|bit\.ly|discord\.gg)\b/i.test(text);

/** What a name is looked up by: "T.C.S. Pvt" and "tcs pvt" are the same. */
export const keyOf = (name) => squeeze(String(name).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ''), 3);
