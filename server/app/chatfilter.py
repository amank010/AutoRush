"""Typed chat: tidy a message and hide the worst words in it.

No filter is complete; this one hides the common English and Hindi abuse
(written in Latin letters or in Devanagari), including the usual disguises:
digits and symbols for letters (sh!t, b3nch0d, @ss), stretched letters
(fuuuck), dots or stars between letters (f.u.c.k) and spaced-out letters
(f u c k). It is careful with innocent words that contain a bad one or
look like one (as, class, assume, Scunthorpe, shiitake, Niger, the Hindi
"chhod do").

Quick chat (preset phrases and emoji) needs none of this: clients send an
id, never text, so nobody can be abusive with it.
"""

from __future__ import annotations

import re
import unicodedata

MAX_CHARS = 120  # one typed message, in characters
MAX_MARKS = 3  # combining marks in a row (Devanagari needs 2; more is "zalgo" text)
MASK = "*"

# digits and symbols that stand in for letters
LEET = {"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i", "+": "t", "€": "e", "¡": "i"}
# (a word may start or end with these: @ss, a$$; "!" and "+" only count inside one: sh!t, but ass!)
EDGE_START = set("@$€¡")
EDGE_END = set("@$€")

# Whole words only: they also start innocent words (class, cocktail,
# Brandi) or are only bad on their own (bc, mc).
WORDS = {
    # English
    "ass", "asses", "arse", "arses", "dick", "dicks", "cock", "cocks", "cum", "fag", "fags",
    "twat", "twats", "tits", "pussy", "pussies", "retard", "retards", "retarded", "rape", "raped",
    "rapist", "kys", "stfu", "fck", "fuk", "fuq", "fucc", "phuck", "dumbass", "jackass", "slag",
    # Hindi in Latin letters
    "bc", "mc", "bkl", "bsdk", "bsdke", "mkc", "tmkc", "mcbc", "bhencho", "benchod", "chut", "chutiye",
    "gand", "gaand", "lund", "loda", "lodu", "lauda", "laude", "lavda", "lavde", "lawda", "lawde",
    "lowda", "randi", "randiya", "randwa", "raand", "harami", "haramkhor", "haraamkhor", "kutiya",
    "kuttiya", "chodu", "chudai", "jhant", "jhaant", "jhantu", "jhaat", "jhatu", "jhaatu", "chinal",
    "hijra", "hijde", "hijda", "betichod",
    # Devanagari
    "लंड", "लौड़ा", "लौडा", "लोडा", "गांड", "गाँड", "हरामी", "हरामखोर", "कुतिया", "झाट", "चोद",
    "चुदाई", "चूत", "रंडी",
}

# Whole words, letter for letter (with one letter fewer they are a country: Niger)
WORDS_EXACT = {"nigger", "niggers", "nigga", "niggas", "niggaz"}

# Inside any word (fucking, motherfucker, bhosdiwala)
STEMS = (
    "fuck", "shit", "bitch", "cunt", "asshole", "bastard", "dickhead", "faggot", "slut", "whore",
    "wanker", "madarchod", "maderchod", "madarchot", "madharchod", "behenchod", "bhenchod",
    "bahenchod", "behanchod", "bhosd", "bhosad", "bhosri", "chutiy", "chutia", "chootiy",
    "gandu", "gaandu", "motherchod",
    "मादरचोद", "मादरचोत", "बहनचोद", "बहनचोत", "भेनचोद", "भैनचोद", "बहनचो", "चूतिया", "चुतिया",
    "चूतिये", "चुतिये", "भोसड़", "भोसड", "गांडू", "गाँडू",
)

# innocent words that contain a stem
ALLOW = {"scunthorpe", "shiitake", "shiitakes", "mishit", "mishits"}


def _squeeze(word: str, keep: int) -> str:
    """Runs of one letter longer than `keep` cut down to `keep` (fuuuck -> fuck at 1)."""
    return re.sub(r"(.)\1{%d,}" % keep, lambda m: m.group(1) * keep, word)


def _skeleton(word: str) -> str:
    """What a word is under its disguise: lower case, no accents on Latin
    letters, digits/symbols read as letters, separators gone."""
    out: list[str] = []
    for ch in unicodedata.normalize("NFKD", word.casefold()):
        if ch in LEET:
            out.append(LEET[ch])
            continue
        cat = unicodedata.category(ch)
        if cat == "Mn":
            # an accent on a Latin letter (fück) goes; Devanagari's vowel
            # signs and nukta are part of the word
            if not (out and out[-1].isascii()):
                out.append(ch)
            continue
        if cat[0] in "LMN":
            out.append(ch)
        # anything else (. - _ * ' and the like) is a separator: dropped
    return "".join(out)


# Stretched letters: "assss" is caught as "ass" (runs cut to two), and a word
# with no double letter also as itself with every run cut to one ("fuuuk" is
# "fuk"). A word with a double letter is never cut to one: "ass" would be "as".
_WORDS2 = {_squeeze(_skeleton(w), 2) for w in WORDS | WORDS_EXACT}
_WORDS1 = {s for w in WORDS if (s := _skeleton(w)) == _squeeze(s, 1)}
_STEMS1 = tuple(_squeeze(_skeleton(s), 1) for s in STEMS)
_ALLOW1 = {_squeeze(_skeleton(w), 1) for w in ALLOW}


def is_bad(word: str) -> bool:
    """One word (no spaces in it), disguised or not."""
    raw = _skeleton(word)
    if not raw:
        return False
    if _squeeze(raw, 2) in _WORDS2:
        return True
    one = _squeeze(raw, 1)
    if one in _WORDS1:
        return True
    if one in _ALLOW1:
        return False
    return any(stem in one for stem in _STEMS1)


def _letterish(ch: str) -> bool:
    return unicodedata.category(ch)[0] in "LMN"


def _core(text: str, a: int, b: int) -> tuple[int, int] | None:
    """A token's word, without the punctuation or emoji round it."""
    while a < b and not (_letterish(text[a]) or text[a] in EDGE_START):
        a += 1
    while b > a and not (_letterish(text[b - 1]) or text[b - 1] in EDGE_END):
        b -= 1
    return (a, b) if a < b else None


def mask(text: str) -> str:
    """The text with each bad word replaced by stars (punctuation round it kept)."""
    cores = [_core(text, m.start(), m.end()) for m in re.finditer(r"\S+", text)]
    bad = [c is not None and is_bad(text[c[0] : c[1]]) for c in cores]
    # letters spaced out to slip past: f u c k
    i = 0
    while i < len(cores):
        j = i
        while j < len(cores) and cores[j] and len(_skeleton(text[cores[j][0] : cores[j][1]])) == 1:
            j += 1
        if j - i >= 3 and is_bad("".join(_skeleton(text[c[0] : c[1]]) for c in cores[i:j])):
            for k in range(i, j):
                bad[k] = True
        i = max(j, i + 1)
    out = []
    last = 0
    for c, hit in zip(cores, bad):
        if hit:
            out.append(text[last : c[0]])
            out.append(MASK * max(2, min(8, c[1] - c[0])))
            last = c[1]
    out.append(text[last:])
    return "".join(out)


def clean(raw: object) -> str:
    """A typed message as it may be shown: tidy() with the worst words hidden.
    Empty if nothing is left."""
    text = tidy(raw)
    return mask(text) if text else ""


def tidy(raw: object) -> str:
    """A typed message made safe to put on a page, words untouched: printable,
    single-spaced, no direction overrides or zalgo stacks, at most MAX_CHARS
    characters. Empty if nothing is left. (Players only ever see clean();
    this is what the operator's /admin view shows.)"""
    if not isinstance(raw, str):
        return ""
    text = unicodedata.normalize("NFC", raw[: MAX_CHARS * 4])
    out: list[str] = []
    marks = 0
    for ch in text:
        if ch in "\u200c\u200d":  # joiners: Indic conjuncts and emoji sequences need them
            out.append(ch)
            continue
        if ch.isspace():
            out.append(" ")
            marks = 0
            continue
        # controls, format characters (bidi overrides), private use, unassigned
        if not ch.isprintable():
            continue
        if unicodedata.category(ch) in ("Mn", "Me"):
            marks += 1
            if marks > MAX_MARKS:
                continue
        else:
            marks = 0
        out.append(ch)
    return " ".join("".join(out).split())[:MAX_CHARS].strip()
