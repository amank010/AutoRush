"""Bots for Play Online (Lobby.find): the racers that fill a public room's
empty seats when not enough people are searching.

The operator asked for them to look like the people in the room: a name
like the ones players pick (or the game hands out), a livery, nothing that
marks them out. Only the operator's /admin view says which seats are bots.
No browser is told, except the one that drives a bot (it runs the same AI
as single player for it and streams it to the room, see Room._own_bots),
which still shows it like everyone else.
"""

from __future__ import annotations

import random

# names that read like the players' own: the game's starting names
# (src/ui/lobby.js FUN_NAMES, which many players keep), first names, and
# the sort of handles people type; all of them at most 20 characters
NAMES = (
    "Auto Raja", "Turbo Tiwari", "Rapid Rani", "Nitro Nair", "Dhoom Dhillon",
    "Jugaad Jha", "Bullet Bansal", "Speedy Sethi", "Tez Tara", "Pom Pom Pinky",
    "Rahul", "Priya", "Arjun", "Rohit", "Sneha", "Vikram", "Ananya", "Karan",
    "Pooja", "Aditya", "Neha", "Siddharth", "Kavya", "Rohan", "Ishaan", "Meera",
    "Kabir", "Tanvi", "Yash", "Riya", "Harsh", "Nikhil", "Simran", "Varun",
    "Aarav", "Diya", "Manish", "Shreya", "Gaurav", "Payal", "Deepak", "Ankit",
    "Sakshi", "Mohit", "Nisha", "Abhishek", "Kunal", "Divya", "Saurabh", "Ritika",
    "rahul_07", "priya.k", "arjun2009", "rohit_racer", "vikas 11", "sumit gamer",
    "ankit yadav", "harshit", "lucky", "monu", "sonu bhai", "chintu", "golu",
    "bunty", "pinky", "tinku", "raju rocks", "deepu", "babloo", "pappu",
    "DesiRacer", "AutoKing", "TurboKing", "SpeedDemon", "NitroBoy", "RoadRaja",
    "DelhiDriver", "GurgaonGuy", "MumbaiMast", "DriftKing", "FastFox", "Toofan",
    "Shera", "Badshah", "Rider X", "ProRacer", "GhostRider", "Ninja", "Thunder",
    "Rocket", "Maverick", "Viper", "Blaze", "Storm",
    "Aryan_K", "Kartik S", "Ayush", "Pranav", "Dev", "Om", "Laksh", "Parth",
    "Tushar", "Vivek", "Rajat", "Naveen", "Pankaj", "Ajay", "Sunny", "Bobby",
    "Rocky", "Vicky", "Mannu", "Jassi", "Gurpreet", "Harman", "Jaspreet", "Navjot",
    "Ali", "Faizan", "Imran", "Sameer", "Zoya", "Ayaan", "Arnav", "Reyansh",
    "racer123", "speedy99", "king_007", "auto_wala", "chhotu", "bholu",
    "Raj", "Sam", "Max", "Leo", "Nick", "Ricky",
)

# how a bot drives (AIDriver's difficulty in the browser that runs it): mostly
# fair, a few slow, a few quick, as a room of strangers would be
SKILLS = (("easy", 0.35), ("normal", 0.5), ("hard", 0.15))

# who a bot is at the wheel (the operator's list: one fully upgraded, a noob,
# one who hits too much, one after every nitro, one who only fires, a plain
# one…). The browser driving it turns this into how it races (src/net/personas.js);
# a room gets a spread of them before any comes round twice.
PERSONAS = ("pro", "noob", "bully", "nitro", "gunner", "simple", "hitter", "drifter", "reckless")
# each one's skill (as SKILLS above): a pro races hard, a noob easy
PERSONA_SKILL = {"pro": "hard", "noob": "easy", "reckless": "hard", "hitter": "normal", "bully": "normal", "nitro": "normal", "gunner": "normal", "simple": "normal", "drifter": "normal"}

# quick chat the bots send (src/net/chatlog.js: PHRASES and EMOJI, by number),
# as people do: a word at the start, at the finish, after the results
PHRASE = {"gg": 0, "nice_drift": 1, "wait": 2, "lets_go": 3, "rematch": 4, "ready": 5, "sorry": 6, "catch_me": 7}
EMOJI = {"lol": 0, "fire": 1, "thumbs": 2, "wow": 3, "cool": 4, "please": 5, "clap": 6, "flag": 7}
LINES = {
    # (kind, number): q = a quick phrase, e = an emoji
    "start": (("q", PHRASE["lets_go"]), ("q", PHRASE["ready"]), ("e", EMOJI["fire"]), ("e", EMOJI["cool"]), ("q", PHRASE["catch_me"])),
    "won": (("q", PHRASE["catch_me"]), ("e", EMOJI["cool"]), ("e", EMOJI["flag"]), ("e", EMOJI["fire"]), ("q", PHRASE["gg"])),
    "done": (("q", PHRASE["gg"]), ("e", EMOJI["clap"]), ("e", EMOJI["thumbs"]), ("q", PHRASE["nice_drift"])),
    "after": (("q", PHRASE["gg"]), ("q", PHRASE["rematch"]), ("e", EMOJI["clap"]), ("e", EMOJI["lol"]), ("e", EMOJI["thumbs"])),
    "hello": (("q", PHRASE["ready"]), ("e", EMOJI["thumbs"]), ("q", PHRASE["lets_go"]), ("e", EMOJI["cool"])),
}
# how often a bot says something at each (0..1), by persona: the loud ones more
CHATTY = {"bully": 1.5, "reckless": 1.4, "hitter": 1.2, "pro": 1.1, "drifter": 1.0, "nitro": 1.0, "simple": 0.8, "gunner": 0.8, "noob": 0.7}
SAY = {"start": 0.3, "won": 0.55, "done": 0.18, "after": 0.3, "hello": 0.12}


def pick_name(taken: set[str], rng: random.Random | None = None) -> str:
    """A name nobody in the room has (case aside)."""
    rng = rng or random
    free = [n for n in NAMES if n.lower() not in taken]
    if free:
        return rng.choice(free)
    # (every one taken: the room's own " 2" suffix keeps them apart)
    return rng.choice(NAMES)


def pick_skill(rng: random.Random | None = None) -> str:
    rng = rng or random
    roll = rng.random()
    for skill, share in SKILLS:
        roll -= share
        if roll < 0:
            return skill
    return SKILLS[-1][0]


def pick_persona(taken: list[str], rng: random.Random | None = None) -> str:
    """One the room hasn't got yet, if any is left; else any."""
    rng = rng or random
    free = [p for p in PERSONAS if p not in taken]
    return rng.choice(free or list(PERSONAS))


def line(event: str, persona: str, rng: random.Random | None = None) -> tuple[str, int] | None:
    """What a bot of this persona says at `event`, if anything (None: nothing this time)."""
    rng = rng or random
    if rng.random() >= SAY[event] * CHATTY.get(persona, 1.0):
        return None
    return rng.choice(LINES[event])
