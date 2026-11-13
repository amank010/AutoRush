"""The typed-chat filter: what it hides, and the innocent words it must leave alone."""

import pytest

from app.chatfilter import MAX_CHARS, clean, is_bad


@pytest.mark.parametrize(
    "text",
    [
        "fuck", "FUCK", "fuuuuck", "f.u.c.k", "f*ck", "fück", "motherfucker", "fucking", "sh!t", "bullshit",
        "a$$hole", "@ss", "asssss", "bitch", "b1tch", "bastard", "cunt", "slut", "whore", "dick", "pussy",
        "bc", "BC", "mc", "bkl", "bsdk", "madarchod", "b3nch0d", "bhenchod", "behenchod", "bhosdike", "BHOSDIKE",
        "chutiya", "chootiya", "chutiye", "gandu", "gaandu", "gaaand", "lund", "lauda", "randi", "harami",
        "kutiya", "nigger", "niggga", "मादरचोद", "बहनचोद", "चूतिया", "भोसड़ी", "गांडू", "लौड़ा", "रंडी",
    ],
)
def test_bad_words_are_caught(text):
    assert is_bad(text), text


@pytest.mark.parametrize(
    "text",
    [
        "as", "class", "assume", "pass", "bass", "assassin", "Scunthorpe", "shiitake", "cocktail", "dickens",
        "grape", "drape", "Niger", "Nigeria", "snigger", "Uganda", "gandhi", "Brandi", "rand", "chhod",
        "chhodo", "chodo", "kutte", "kamina", "saala", "gg", "abc", "hello", "drift", "nitro", "bhai",
        "yaar", "चलो", "छोड़", "दोस्त", "नमस्ते", "mast", "badhiya", "shabash", "tight",
    ],
)
def test_innocent_words_are_left_alone(text):
    assert not is_bad(text), text


def test_bad_words_become_stars_and_the_rest_of_the_message_is_kept():
    assert clean("nice drift you b3nch0d!!") == "nice drift you *******!!"
    assert clean("(fuck) this") == "(****) this"
    assert clean("साले मादरचोद") == "साले *******"
    assert clean("f u c k off") == "** ** ** ** off"
    assert clean("GG bc 😂") == "GG ** 😂"


def test_text_is_tidied():
    assert clean("  wait   for\tme \n ") == "wait for me"
    assert clean("hi\u202edlrow") == "hidlrow"  # (no right-to-left override)
    assert clean("a\u0000b\u0007c") == "abc"
    assert clean("q" + "\u0301" * 20) == "q" + "\u0301" * 3  # (no zalgo stacks; q has no accented form to fold into)
    assert clean("नमस्ते दोस्तों") == "नमस्ते दोस्तों"  # (Devanagari's marks and joiners stay)
    assert clean("👨\u200d👩\u200d👧 family") == "👨\u200d👩\u200d👧 family"
    assert len(clean("x" * 1000)) == MAX_CHARS
    for nothing in ("", "   ", "\u200b\u202e", None, 42, ["hi"], {"x": 1}):
        assert clean(nothing) == ""
