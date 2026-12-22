"""The bridge between the blog page and the skeleton program.

The page runs this in the browser (Pyodide). It calls the same functions as the
command-line program, and hands the page plain text and JSON. Nothing here asks
for input: every function takes JSON and returns JSON.
"""
import argparse
import contextlib
import io
import json
import os
import random
import sys
import types
from itertools import combinations

# The text blocks are laid out for this many characters per line.
os.environ.setdefault("COLUMNS", "90")

try:
    import tonal_inversion_2_0  # noqa: F401  (your own file, when it is on the page)
except ImportError:
    # Only the skeleton parts are on the page so far: give inversions.py the two
    # things it needs from the tonal file.
    _stub = types.ModuleType("tonal_inversion_2_0")
    _stub.NOTE = r"[A-G](?:[#b])?"
    _letters = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
    _accidentals = {"": 0, "#": 1, "b": -1}
    _stub.pc = lambda note: (_letters[note[0]] + _accidentals[note[1:]]) % 12
    sys.modules["tonal_inversion_2_0"] = _stub

import inversions as inv  # noqa: E402
import skeletons_rehash as sk  # noqa: E402

# What "random" means on the page: any grouping and any length that fits, but
# leaning towards these groupings and lengths. The bias is a weight: a favoured
# value is this many times as likely as one that is not. (1 = no bias at all.)
# The program's own random choices are left as they are.
FAVOURED_GROUPINGS = (2, 3)
FAVOURED_LENGTHS = (3, 6)
BIAS = 6
LOW_FRET_LIMIT = 10   # a random start note leans towards D3 (fret 10) and below
LOW_FRET_BIAS = 1.5   # how much more likely each of those frets is
RANDOM_REDRAWS = 8   # how often a random grouping and length are redrawn if none fits
# (grouping, length) pairs for which no skeleton exists (counted by brute force
# for reprobate, flagellant and penitent). Searching for one would only hang.
IMPOSSIBLE = {(3, 12)}

# The natures the page offers (the others stay in the program).
# Natures kept off the page for now: not in the menu, Randomise, Convert or seeds.
WITHHELD = ("schismatic", "penitent", "zealot", "pietist")
OFFERED = tuple(kind for kind in sk.KINDS if kind not in WITHHELD)

# The heretic is newer than the inversions program: the page adds it to that
# program's variations itself.
inv.VARIATIONS["heretic"] = inv.skeleton_variation(
    "heretic", "Raw repetition of a physical pattern, mirrored between string groups"
)
inv.VARIATIONS["gnostic"] = inv.skeleton_variation(
    "gnostic", "Exact pitch intervals repeated across string groups, mirrored between them"
)

# Which settings each kind takes.
FIELDS = {
    "reprobate": ["fret", "grouping", "length"],
    "flagellant": ["fret", "grouping", "length"],
    "penitent": ["fret", "grouping", "length"],
    "zealot": ["fret", "length"],
    "pietist": ["fret"],
    "heretic": ["fret", "grouping", "length"],
    "gnostic": ["fret", "grouping", "length"],
    "schismatic": ["fret", "length", "string", "interval"],
}

# The lengths that can exist, for the Length menu: for each nature and grouping,
# one (shortest, longest) pair per start fret 0 to 17. Counted by brute force from
# the rules in skeletons_rehash.py; the counts need redoing if those rules change.
# The zealot has no grouping (key "any"); the pietist has no length.
LENGTHS = {
    "reprobate": {
        "1": [(2, 4)] * 18,
        "2": [(2, 8)] * 18,
        "3": [(3, 11)] * 18,
    },
    "flagellant": {
        "1": [(2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 4), (2, 3)],
        "2": [(2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 8), (2, 6)],
        "3": [(3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 11), (3, 10)],
    },
    "penitent": {
        "1": [(2, 4)] * 18,
        "2": [(2, 8)] * 18,
        "3": [(3, 11)] * 18,
    },
    "heretic": {
        "2": [(2, 8)] * 18,
        "3": [(3, 11)] * 18,
    },
    "gnostic": {
        "2": [(2, 8)] * 17 + [(2, 6)],
        "3": [(3, 11)] * 17 + [(3, 10)],
    },
    "zealot": {
        "any": [(2, 10), (2, 10), (2, 10), (2, 10), (2, 10), (2, 10), (2, 10), (2, 10), (2, 10), (2, 9), (2, 9), (2, 8), (2, 7), (2, 6), (2, 6), (2, 5), (2, 4), (2, 3)],
    },
}


def _capture(function):
    """What the function prints, as text, without lines made only of '='."""
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        function()
    lines = [
        line for line in buffer.getvalue().split("\n")
        if not (line.strip() and set(line.strip()) == {"="})
    ]
    return "\n".join(lines).strip("\n")


def _blank(value):
    return None if value in (None, "") else str(value)


def _collections(state, mode):
    """The skeleton as built (mode I) and the mode asked for (None if impossible)."""
    base = inv.skeleton_collection(
        state["skeleton"], state["grouping"], state["start_fret"],
        state["shflat"], state["kind"],
    )
    return base, base.mode_of(mode)


def _mode_tip(mode):
    """The tooltip of a mode button: its numbers and its start note."""
    pattern = mode.meta.get("skeleton")
    if pattern is None:
        return inv.mode_summary(mode)
    names = sk.FLATS if mode.meta.get("shflat") == "b" else sk.SHARPS
    pitch = sk.OPEN_PITCHES[0] + mode.meta["start_fret"]
    note = names[pitch % 12] + str(pitch // 12 - 1)
    return f"{', '.join(map(str, pattern))}  (start note {note})"


def _tidy(text):
    """The tab and the notes, without the starting fret, the kind's setting
    line or the skeleton's numbers (those belong on the info page)."""
    sections, current = [], []
    for line in text.split("\n"):
        if line.strip() and set(line.strip()) == {"-"}:
            sections.append(current)
            current = []
        else:
            current.append(line)
    sections.append(current)
    kept = []
    for lines in sections:
        if lines and lines[0].startswith("Skeleton:"):
            continue
        lines = [
            line for line in lines
            if not line.startswith(("Starting fret:", "String grouping:", "Start string:"))
        ]
        if lines:
            kept.append(lines)
    width = max([len(line) for lines in kept for line in lines] + [20])
    rule = "-" * width
    return ("\n" + rule + "\n").join("\n".join(lines) for lines in kept)


def _describe(state, mode=1):
    base, col = _collections(state, mode)
    if col is None:
        return {"error": f"Mode {inv.roman(mode)} is not possible for this skeleton."}
    variation = inv.VARIATIONS[state["kind"]]
    modes = []
    if variation.list_modes:
        modes = [
            {"n": n, "roman": inv.roman(n), "pattern": _mode_tip(m)}
            for n, m in inv.possible_modes(base).items()
        ]
    return {
        "state": state,
        "mode": mode,
        "text": _tidy(_capture(lambda: inv.show_skeleton(col))),
        "modes": modes if len(modes) > 1 else [],
        "triads": variation.finds_triads,
        "compare": any(label.startswith("Compare") for label, _ in variation.actions),
    }


def kinds_info():
    """The kinds, with their description and the settings each one takes (JSON)."""
    return json.dumps([
        {
            "id": kind,
            "description": inv.VARIATIONS[kind].description,
            "fields": FIELDS[kind],
            "lengths": {
                key: [list(pair) for pair in pairs]
                for key, pairs in LENGTHS.get(kind, {}).items()
            },
        }
        for kind in OFFERED
    ])


def _random_fret():
    """A random start fret, slightly favouring D3 and lower."""
    frets = list(range(sk.MAX_FRET + 1))
    weights = [LOW_FRET_BIAS if fret <= LOW_FRET_LIMIT else 1 for fret in frets]
    return random.choices(frets, weights)[0]


def _page_defaults(grouping, length, kind=None):
    """Fill in a blank grouping and length: random, but leaning towards the
    favoured ones. Anything the person typed is left alone."""
    def pick(values, favoured):
        weights = [BIAS if favoured(v) else 1 for v in values]
        return random.choices(values, weights)[0]

    try:
        if grouping is None:
            fits = [
                g for g in sk.groupings_for(kind)
                if length is None or sk.LENGTH_RANGES[g][0] <= int(length) <= sk.LENGTH_RANGES[g][1]
            ]
            if fits:
                grouping = str(pick(fits, lambda g: g in FAVOURED_GROUPINGS))
        if length is None and grouping is not None and int(grouping) in sk.LENGTH_RANGES:
            lo, hi = sk.LENGTH_RANGES[int(grouping)]
            length = str(pick(
                [n for n in range(lo, hi + 1) if (int(grouping), n) not in IMPOSSIBLE],
                lambda n: FAVOURED_LENGTHS[0] <= n <= FAVOURED_LENGTHS[1],
            ))
    except ValueError:
        pass  # not a number: the program gives its own message
    return grouping, length


def _impossible(grouping, length):
    """A plain reason when no skeleton can exist for this grouping and length."""
    try:
        g, n = int(grouping), int(length)
    except (TypeError, ValueError):
        return None   # blank or not a number: the program says what is wrong
    if (g, n) not in IMPOSSIBLE:
        return None
    lo, hi = sk.LENGTH_RANGES[g]
    longest = max(m for m in range(lo, hi + 1) if (g, m) not in IMPOSSIBLE)
    return (
        "No skeleton of length " + str(n) + " exists with grouping " + str(g)
        + ". The longest is " + str(longest) + "."
    )


def generate(request):
    """A new skeleton. `request` is JSON: kind, fret, grouping, length, string,
    interval, shflat. A blank setting means random (or the default)."""
    params = json.loads(request)
    kind = params["kind"]
    grouping_in = _blank(params.get("grouping"))
    length_in = _blank(params.get("length"))
    fret_in = _blank(params.get("fret"))
    try:
        # A length typed by the person is tried once (the program already retries
        # inside); only a randomly drawn length is redrawn, a few times.
        for _ in range(1 if (length_in and fret_in) else RANDOM_REDRAWS):
            if "grouping" in FIELDS[kind]:
                grouping_try, length_try = _page_defaults(grouping_in, length_in, kind)
            else:  # the other natures keep the program's own random choices
                grouping_try, length_try = grouping_in, length_in
            if "grouping" in FIELDS[kind]:
                reason = _impossible(grouping_try, length_try)
                if reason:
                    return json.dumps({"error": reason})
            args = argparse.Namespace(
                fret=fret_in or str(_random_fret()),
                grouping=grouping_try or "r",
                length=length_try,
                string=_blank(params.get("string")),
                interval=_blank(params.get("interval")),
                shflat=params.get("shflat") or "#",
                rotation="1",
            )
            try:
                skeleton, grouping, start_fret = sk.generate_skeleton(args, kind)
                break
            except SystemExit as error:
                last_error = error
        else:
            raise last_error
    except SystemExit as error:
        import re
        names = {"g": "string grouping", "l": "length", "f": "start note", "i": "largest step"}
        text = re.sub(
            r"(?<![\w-])-([glfi])(?![\w-])",
            lambda match: names[match.group(1)],
            str(error),
        )
        text = text.replace("length, start note or largest step values", "length or start note values")
        return json.dumps({"error": text})
    state = {
        "kind": kind, "skeleton": skeleton, "grouping": grouping,
        "start_fret": start_fret, "shflat": args.shflat,
    }
    return json.dumps(_describe(state))


def show(request):
    """The skeleton, or one of its modes. `request` is JSON: state, mode."""
    params = json.loads(request)
    return json.dumps(_describe(params["state"], int(params.get("mode", 1))))


# Seventh chords: the steps above the root -> quality. "Simple" keeps the first three.
SEVENTHS = {
    (4, 7, 11): "major 7",
    (3, 7, 10): "minor 7",
    (4, 7, 10): "dominant 7",
    (3, 6, 10): "half-diminished 7",
    (3, 6, 9): "diminished 7",
    (3, 7, 11): "minor major 7",
    (4, 8, 11): "augmented major 7",
}
SIMPLE_SEVENTHS = ("major 7", "minor 7", "dominant 7")
SEVENTH_ORDER = list(SEVENTHS.values())


def _seventh_of(pcs):
    """(root, quality) if these four pitch classes form a seventh chord, else None.
    A diminished seventh has no single root, so its lowest pitch class is used."""
    for root in sorted(pcs):
        steps = tuple(sorted((p - root) % 12 for p in pcs if p != root))
        if steps in SEVENTHS:
            return root, SEVENTHS[steps]
    return None


INVERSIONS = ["root position", "1st inversion", "2nd inversion", "3rd inversion"]
DEGREES = ["1", "3", "5", "7"]


def _shape(pitches, root):
    """Reads how a chord is voiced, from the order of its notes.

    A closed stack is all the notes within one octave; it is in root position,
    1st inversion ... according to which chord tone is lowest, and then its notes
    are in that order (B D F#: root position; D F# B: 1st inversion).
    A drop voicing is a closed stack with some voices (counted from the top of the
    stack) lowered an octave. Its inversion is that of the stack it came from.
    Returns (kind, inversion, voices): kind is "closed", "drop" or "open";
    inversion is 0 for root position, 1 for 1st inversion ... (None for "open");
    voices are the lowered voices, e.g. (2,) for drop 2 (None unless "drop")."""
    ordered = sorted(pitches)
    tones = sorted({(p - root) % 12 for p in ordered})

    def inversion_of(stack):
        return tones.index((min(stack) - root) % 12)

    if ordered[-1] - ordered[0] <= 11:
        return "closed", inversion_of(ordered), None
    count = len(ordered)
    for size in range(1, count):
        for lowered in combinations(range(count), size):
            lifted = [p + 12 if k in lowered else p for k, p in enumerate(ordered)]
            if max(lifted) - min(lifted) > 11:
                continue
            top_down = sorted(lifted, reverse=True)
            voices = tuple(sorted(top_down.index(lifted[k]) + 1 for k in lowered))
            if 1 in voices:
                continue
            return "drop", inversion_of(lifted), voices
    return "open", None, None


def _voicing_label(pitches, root):
    """"root position", "1st inversion" ... for a closed stack. For a seventh chord a
    drop voicing is "drop 2 · 1st inversion" (the inversion of the stack it was
    dropped from) and any other spread is named by the order of its notes
    ("open 1-5-3"; 1 is the root, 3 the third, 5 the fifth, 7 the seventh).
    A triad has one drop, drop 2, which changes the order of the notes; its other
    wide voicings keep the order of the stack and are "spread · root position" ..."""
    kind, inversion, voices = _shape(pitches, root)
    if kind == "closed":
        return INVERSIONS[inversion]
    tones = sorted({(p - root) % 12 for p in pitches})
    order = "-".join(DEGREES[tones.index((p - root) % 12)] for p in sorted(pitches))
    if len(pitches) == 3:
        if kind == "drop" and voices == (2,):
            return "drop 2 \u00b7 " + INVERSIONS[inversion]
        if kind == "drop":
            return "spread \u00b7 " + INVERSIONS[inversion]
        return "spread " + order
    if kind == "drop":
        return "drop " + "+".join(str(v) for v in voices) + " \u00b7 " + INVERSIONS[inversion]
    return "open " + order


def _seventh_class(pitches):
    """"closed", "drop" or "open" (see _shape); the root does not matter here."""
    return _shape(pitches, 0)[0]


def _find_sevenths(col, params):
    """The playable seventh chords, as {(root, quality): [four-note voicings]}.
    Four notes on four different strings that spell the chord, within the stretch.
    params["classes"] says which kinds of voicing to keep: "closed", "open", "drop"."""
    classes = set(params.get("classes") or ("closed", "open", "drop"))
    plain = bool(params.get("plain"))
    found = {}
    for quad in combinations(range(len(col)), 4):
        strings = {col.data[i][0] for i in quad}
        if len(strings) < 4:
            continue
        pcs = {col.pcs[i] for i in quad}
        if len(pcs) < 4:
            continue
        fretted = [col.data[i][1] for i in quad if col.data[i][1] > 0]
        if fretted and max(fretted) - min(fretted) > sk.STRETCH:
            continue
        chord = _seventh_of(pcs)
        if not chord or (plain and chord[1] not in SIMPLE_SEVENTHS):
            continue
        if _seventh_class([inv.pitch_of(col, i) for i in quad]) not in classes:
            continue
        found.setdefault(chord, []).append(quad)
    return found


def _is_plain(col, root, trios):
    """True for a major or a minor triad, judged by its notes (not by its name)."""
    shape = {(inv.pitch_of(col, i) - root) % 12 for i in next(iter(trios))}
    return shape in ({0, 4, 7}, {0, 3, 7})


def _arranged(col, found):
    """Each chord's voicings in order: root position first, then 1st inversion ...
    (closed stacks, then drops, within each), and last the open spreads."""
    def key(root, notes):
        pitches = [inv.pitch_of(col, i) for i in notes]
        kind, inversion, voices = _shape(pitches, root)
        return (9 if inversion is None else inversion, ("closed", "drop", "open").index(kind),
                voices or (), min(pitches))

    return {
        (root, quality): sorted(voicings, key=lambda notes: key(root, notes))
        for (root, quality), voicings in found.items()
    }


def _find(col, params):
    """The playable chords (triads, or seventh chords with family "sevenths"), with
    their voicings arranged by inversion. With "plain": the simple chords only."""
    if params.get("family") == "sevenths":
        return _arranged(col, _find_sevenths(col, params))
    # Triads: "closed" is three neighbouring strings only, "open" is the other
    # triads only, "both" is all of them.
    reach = params.get("reach", "both")
    found = inv.find_triads(col, reach == "closed")
    if reach == "open":
        found = {
            key: [
                trio for trio in trios
                if max(col.data[i][0] for i in trio) - min(col.data[i][0] for i in trio) > 2
            ]
            for key, trios in found.items()
        }
        found = {key: trios for key, trios in found.items() if trios}
    if params.get("plain"):
        found = {
            key: trios for key, trios in found.items()
            if _is_plain(col, key[0], trios)
        }
    return _arranged(col, found)


def triads(request):
    """The playable triads, each with its voicings as text. `request` is JSON:
    state, mode, adjacent (true for the simple display)."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    found = _find(col, params)
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    by_name = {f"{names[root]} {quality}": (root, quality) for root, quality in found}
    ordered = [by_name[item["name"]] for item in _default_order(col, found, names)]
    return json.dumps([
        {
            "name": f"{names[root]} {quality}",
            "text": "" if params.get("family") == "sevenths"
            else inv.triad_text(col, found[(root, quality)], root, quality, names),
        }
        for root, quality in ordered
    ])


def compare(request):
    """The skeleton's pattern as every kind that accepts it (text, as JSON)."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    session = types.SimpleNamespace(col=col)
    return json.dumps({"text": _capture(lambda: inv.compare_action(session))})


def staff(request):
    """The notes of the skeleton on show, for the staff and the player (JSON)."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    notes = [
        {
            "pitch": sk.OPEN_PITCHES[string] + fret,
            "name": col.names[i],
            "string": string,
            "fret": fret,
        }
        for i, (string, fret) in enumerate(col.data)
    ]
    meta = col.meta
    if meta["kind"] in sk.MELODIC:
        # A melody is shown and played in its own order, repeats included.
        index = {place: i for i, place in enumerate(col.data)}
        places = sk.melody_positions(meta["skeleton"], meta["grouping"], meta["start_fret"])
        line = [index[place] for place in places]
    else:
        # The notes in the order the Notes line prints them: string by string.
        line = list(range(len(notes)))
    return json.dumps({"notes": notes, "line": line})


def voicings(request):
    """Each playable triad with its voicings, as lists of note numbers (JSON)."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    found = _find(col, params)
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    return json.dumps({
        f"{names[root]} {quality}": [
            sorted(trio, key=lambda i: inv.pitch_of(col, i)) for trio in trios
        ]
        for (root, quality), trios in found.items()
    })


def voicing_labels(request):
    """The name of each voicing, in the order `voicings` lists them (see
    _voicing_label). JSON: {chord name: [label, ...]}."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    found = _find(col, params)
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    return json.dumps({
        f"{names[root]} {quality}": [
            _voicing_label([inv.pitch_of(col, i) for i in notes], root) for notes in voicings
        ]
        for (root, quality), voicings in found.items()
    })


def compare_list(request):
    """The pattern as every kind that accepts it, each as a state to open (JSON)."""
    params = json.loads(request)
    state = params["state"]
    _, col = _collections(state, int(params.get("mode", 1)))
    pattern, start_fret = col.meta["skeleton"], col.meta["start_fret"]
    options = []
    for kind in sk.KINDS:
        if kind in sk.MELODIC or kind not in OFFERED:
            continue
        groupings = (None,) if kind in sk.NO_GROUPING else sorted(sk.LENGTH_RANGES)
        seen = set()
        for grouping in groupings:
            if not sk.is_curated(pattern, grouping, start_fret, kind):
                continue
            frets = sk.PLACERS[kind](pattern, grouping, start_fret)
            key = tuple(tuple(string) for string in frets)
            if key in seen:
                continue
            seen.add(key)
            options.append({
                "kind": kind,
                "grouping": grouping,
                "current": kind == state["kind"] and grouping == col.meta["grouping"],
                "state": dict(
                    state, kind=kind, skeleton=pattern,
                    grouping=grouping, start_fret=start_fret,
                ),
            })
    return json.dumps(options)

def _voicings_by_name(found, names):
    """The triads by name: their voicings, and their roots as pitch classes."""
    voicings = {
        f"{names[root]} {quality}": [list(trio) for trio in trios]
        for (root, quality), trios in found.items()
    }
    roots = {f"{names[root]} {quality}": root for (root, quality) in found}
    return voicings, roots


def _chain(col, voicings, roots, start, first):
    """The triads as a chain that begins at `start`, voicing number `first`.
    Returns a list of {name, voicing}."""
    same_way_cost = 2     # extra cost when two steps in a row go the same way
    drift_cost = 0.25     # cost per semitone the chord strays from where it began
    root_way_cost = 4     # extra cost when the roots keep going the same way

    def pitches(trio):
        return tuple(sorted(inv.pitch_of(col, i) for i in trio))

    def move(a, b):
        return sum(abs(x - y) for x, y in zip(a, b))

    # Each triad's different voicings by pitch: pitches -> a voicing number.
    options = {}
    for name, trios in voicings.items():
        shapes = {}
        for k, trio in enumerate(trios):
            shapes.setdefault(pitches(trio), k)
        options[name] = shapes
    options[start] = {pitches(voicings[start][first]): first}

    gap = {}

    def distance(a, b):
        key = (a, b) if a < b else (b, a)
        if key not in gap:
            near = min(move(x, y) for x in options[a] for y in options[b])
            # Triads on the same root (C major, C minor...) are too easy a
            # neighbour: keep them for when nothing else is left.
            same_root = a.split(" ")[0] == b.split(" ")[0]
            gap[key] = near + (100 if same_root else 0)
        return gap[key]

    def way(a, b):
        step = (roots[b] - roots[a]) % 12
        if step > 6:
            step -= 12
        return (step > 0) - (step < 0)

    def total(order):
        cost = sum(distance(a, b) for a, b in zip(order, order[1:]))
        ways = [way(a, b) for a, b in zip(order, order[1:])]
        cost += root_way_cost * sum(1 for x, y in zip(ways, ways[1:]) if x and x == y)
        return cost

    # A first order: always the nearest triad next.
    order = [start]
    rest = [name for name in voicings if name != start]
    while rest:
        nearest = min(rest, key=lambda name: (distance(order[-1], name), name))
        rest.remove(nearest)
        order.append(nearest)

    # Tidy it: keep any reversal of a stretch, or move of one triad, that helps.
    improved, passes = True, 0
    while improved and passes < 40:
        improved, passes = False, passes + 1
        best, n = total(order), len(order)
        for i in range(1, n - 1):
            for j in range(i + 1, n):
                trial = order[:i] + order[i:j + 1][::-1] + order[j + 1:]
                if total(trial) < best:
                    order, best, improved = trial, total(trial), True
        for i in range(1, n):
            for j in range(1, n):
                if i != j:
                    trial = order[:]
                    trial.insert(j, trial.pop(i))
                    if total(trial) < best:
                        order, best, improved = trial, total(trial), True

    # The voicing for each triad, chosen with the whole chain in view: small
    # moves, no long run of steps all going the same way, and no drifting away
    # from the register the chain began in.
    begin = next(iter(options[order[0]]))
    home = sum(begin) / len(begin)
    history = [{(begin, 0): (0, None)}]
    for name in order[1:]:
        layer = {}
        for shape in options[name]:
            drift = drift_cost * abs(sum(shape) / len(shape) - home)
            for (before, last), (cost, _) in history[-1].items():
                net = sum(shape) - sum(before)
                way_now = (net > 0) - (net < 0)
                extra = same_way_cost if way_now and way_now == last else 0
                trial = cost + move(before, shape) + extra + drift
                key = (shape, way_now)
                if key not in layer or trial < layer[key][0]:
                    layer[key] = (trial, (before, last))
        history.append(layer)
    key = min(history[-1], key=lambda k: history[-1][k][0])
    picks = []
    for depth in range(len(order) - 1, -1, -1):
        picks.append(key[0])
        key = history[depth][key][1]
    picks.reverse()
    return [
        {"name": name, "voicing": options[name][shape]}
        for name, shape in zip(order, picks)
    ]


def _default_order(col, found, names):
    """The order the triads first appear in: a chain from one of them, chosen at
    random each time, with its first voicing."""
    if not found:
        return []
    voicings, roots = _voicings_by_name(found, names)
    ranks = inv.QUALITY_ORDER + SEVENTH_ORDER
    first = random.choice(sorted(found, key=lambda t: (t[0], ranks.index(t[1]))))
    start = f"{names[first[0]]} {first[1]}"
    return _chain(col, voicings, roots, start, 0)


def triad_order(request):
    """The triads as a chain that starts at a chosen voicing, each with the voicing
    to use for it. JSON: a list of {name, voicing}."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    found = _find(col, params)
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    voicings, roots = _voicings_by_name(found, names)
    start = params["name"]
    wanted = set(params["voicing"])
    first = next((k for k, trio in enumerate(voicings[start]) if set(trio) == wanted), 0)
    return json.dumps(_chain(col, voicings, roots, start, first))

def seed(request):
    """The seed (a short text code) of the skeleton on show (JSON: text)."""
    params = json.loads(request)
    state = params["state"]
    mode = int(params.get("mode", 1))
    parts = [
        state["kind"],
        "x" if state["grouping"] is None else str(state["grouping"]),
        str(state["start_fret"]),
        "f" if state["shflat"] == "b" else "s",
        ".".join(str(n) for n in state["skeleton"]),
    ]
    if mode > 1:
        parts.append("m" + str(mode))
    return json.dumps({"text": "_".join(parts)})


def _parse_seed(text):
    """A seed as (state, mode). Raises ValueError with the reason if it will not do."""
    parts = text.strip().lower().lstrip("#").rstrip(".,;").split("_")
    if len(parts) not in (5, 6):
        raise ValueError("A seed looks like reprobate_3_8_s_0.1.2.4.7.8.9.13")
    kind, grouping, fret, names, pattern = parts[:5]
    if kind not in sk.KINDS:
        raise ValueError("Unknown nature: " + kind)
    if kind not in OFFERED:
        raise ValueError("The nature " + kind + " is not offered on the page")
    try:
        grouping = None if grouping == "x" else int(grouping)
        fret = int(fret)
        skeleton = [int(n) for n in pattern.split(".")]
        mode = int(parts[5].lstrip("m")) if len(parts) == 6 else 1
    except ValueError:
        raise ValueError("That seed has a number in the wrong place") from None
    if names not in ("s", "f"):
        raise ValueError("That seed has an unknown note-name letter (s or f)")
    if kind in ("zealot", "pietist"):
        grouping = None   # these two have no string grouping
    if not 0 <= fret <= sk.MAX_FRET or len(skeleton) < 2 or skeleton[0] != 0:
        raise ValueError("That seed does not describe a skeleton")
    try:
        problem = sk.curation_failure(skeleton, grouping, fret, kind)
    except (KeyError, IndexError, TypeError):
        problem = "it does not fit that nature"
    if problem:
        raise ValueError("That seed does not work: " + problem)
    state = {
        "kind": kind, "skeleton": skeleton, "grouping": grouping,
        "start_fret": fret, "shflat": "b" if names == "f" else "#",
    }
    return state, mode


def grow(request):
    """Open a skeleton from a seed (JSON: text). Returns what `show` returns,
    or an error."""
    try:
        state, mode = _parse_seed(json.loads(request)["text"])
    except ValueError as error:
        return json.dumps({"error": str(error)})
    return json.dumps(_describe(state, mode))