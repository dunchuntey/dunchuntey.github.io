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
import sys
import types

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

# Which settings each kind takes.
FIELDS = {
    "reprobate": ["fret", "grouping", "length"],
    "flagellant": ["fret", "grouping", "length"],
    "penitent": ["fret", "grouping", "length"],
    "zealot": ["fret", "length"],
    "pietist": ["fret"],
    "schismatic": ["fret", "length", "string", "interval"],
}

# What the length field accepts, for the hint under it.
LENGTH_HINTS = {
    "reprobate": "2-4, 2-8 or 3-12 for groupings 1, 2 or 3",
    "flagellant": "2-4, 2-8 or 3-12 for groupings 1, 2 or 3",
    "penitent": "2-4, 2-8 or 3-12 for groupings 1, 2 or 3",
    "zealot": "2 to 13",
    "schismatic": f"{sk.MELODY_LENGTHS[0]} to {sk.MELODY_LENGTHS[1]}",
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
            {"n": n, "roman": inv.roman(n), "pattern": inv.mode_summary(m)}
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
            "length_hint": LENGTH_HINTS.get(kind, ""),
        }
        for kind in sk.KINDS
    ])


def generate(request):
    """A new skeleton. `request` is JSON: kind, fret, grouping, length, string,
    interval, shflat. A blank setting means random (or the default)."""
    params = json.loads(request)
    kind = params["kind"]
    args = argparse.Namespace(
        fret=_blank(params.get("fret")) or "r",
        grouping=_blank(params.get("grouping")) or "r",
        length=_blank(params.get("length")),
        string=_blank(params.get("string")),
        interval=_blank(params.get("interval")),
        shflat=params.get("shflat") or "#",
        rotation="1",
    )
    try:
        skeleton, grouping, start_fret = sk.generate_skeleton(args, kind)
    except SystemExit as error:
        import re
        names = {"g": "string grouping", "l": "length", "f": "start fret", "i": "largest step"}
        text = re.sub(
            r"(?<![\w-])-([glfi])(?![\w-])",
            lambda match: names[match.group(1)],
            str(error),
        )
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


def _by_voice_leading(col, found):
    """The triads as a chain where each one is the nearest to the one before:
    the fewest semitones moved by its three voices."""
    import itertools
    pcs = {
        key: sorted({inv.pitch_of(col, i) % 12 for i in voicings_of[0]})
        for key, voicings_of in found.items()
    }

    def move(a, b):
        return min(
            sum(min((x - y) % 12, (y - x) % 12) for x, y in zip(a, order))
            for order in itertools.permutations(b)
        )

    remaining = sorted(found, key=lambda t: (t[0], inv.QUALITY_ORDER.index(t[1])))
    chain = [remaining.pop(0)]
    while remaining:
        last = pcs[chain[-1]]
        nearest = min(remaining, key=lambda t: move(last, pcs[t]))
        remaining.remove(nearest)
        chain.append(nearest)
    return chain


def triads(request):
    """The playable triads, each with its voicings as text. `request` is JSON:
    state, mode, adjacent (true for the simple display)."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    found = inv.find_triads(col, bool(params.get("adjacent")))
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    ordered = _by_voice_leading(col, found)
    return json.dumps([
        {
            "name": f"{names[root]} {quality}",
            "text": inv.triad_text(col, found[(root, quality)], root, quality, names),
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
    found = inv.find_triads(col, bool(params.get("adjacent")))
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    return json.dumps({
        f"{names[root]} {quality}": [
            sorted(trio, key=lambda i: inv.pitch_of(col, i)) for trio in trios
        ]
        for (root, quality), trios in found.items()
    })


def compare_list(request):
    """The pattern as every kind that accepts it, each as a state to open (JSON)."""
    params = json.loads(request)
    state = params["state"]
    _, col = _collections(state, int(params.get("mode", 1)))
    pattern, start_fret = col.meta["skeleton"], col.meta["start_fret"]
    options = []
    for kind in sk.KINDS:
        if kind in sk.MELODIC:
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

def triad_order(request):
    """The triads as a chain that starts at a chosen voicing.

    The order is tidied by trying swaps and moves, then each triad gets the
    voicing that suits the whole chain. The aim is "total" (fewest semitones
    moved overall) or "peak" (the smallest biggest step).
    Returns JSON: a list of {name, voicing}."""
    params = json.loads(request)
    _, col = _collections(params["state"], int(params.get("mode", 1)))
    found = inv.find_triads(col, bool(params.get("adjacent")))
    names = sk.FLATS if col.meta.get("shflat") == "b" else sk.SHARPS
    voicings = {
        f"{names[root]} {quality}": [list(trio) for trio in trios]
        for (root, quality), trios in found.items()
    }
    peak = params.get("goal") == "peak"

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

    start = params["name"]
    wanted = set(params["voicing"])
    first = next((k for k, trio in enumerate(voicings[start]) if set(trio) == wanted), 0)
    options[start] = {pitches(voicings[start][first]): first}

    gap = {}

    def distance(a, b):
        key = (a, b) if a < b else (b, a)
        if key not in gap:
            near = min(move(x, y) for x in options[a] for y in options[b])
            # Two triads on the same root (C major, C minor...) are too easy a
            # neighbour: keep them for when nothing else is left.
            same_root = a.split(" ")[0] == b.split(" ")[0]
            gap[key] = near + (100 if same_root else 0)
        return gap[key]

    def score(order):
        steps = [distance(a, b) for a, b in zip(order, order[1:])]
        total, worst = sum(steps), max(steps, default=0)
        return (worst, total) if peak else (total, worst)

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
        best, n = score(order), len(order)
        for i in range(1, n - 1):
            for j in range(i + 1, n):
                trial = order[:i] + order[i:j + 1][::-1] + order[j + 1:]
                if score(trial) < best:
                    order, best, improved = trial, score(trial), True
        for i in range(1, n):
            for j in range(1, n):
                if i != j:
                    trial = order[:]
                    trial.insert(j, trial.pop(i))
                    if score(trial) < best:
                        order, best, improved = trial, score(trial), True

    # The best voicing for each triad, given the whole chain.
    def extend(cost, step):
        return (cost[0] + step, max(cost[1], step))

    def rank(cost):
        return (cost[1], cost[0]) if peak else (cost[0], cost[1])

    history = [{shape: ((0, 0), None) for shape in options[order[0]]}]
    for name in order[1:]:
        layer = {}
        for shape in options[name]:
            best = None
            for before, (cost, _) in history[-1].items():
                trial = extend(cost, move(before, shape))
                if best is None or rank(trial) < rank(best[0]):
                    best = (trial, before)
            layer[shape] = best
        history.append(layer)
    shape = min(history[-1], key=lambda s: rank(history[-1][s][0]))
    picks = []
    for depth in range(len(order) - 1, -1, -1):
        picks.append(shape)
        shape = history[depth][shape][1]
    picks.reverse()
    return json.dumps([
        {"name": name, "voicing": options[name][shape]}
        for name, shape in zip(order, picks)
    ])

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