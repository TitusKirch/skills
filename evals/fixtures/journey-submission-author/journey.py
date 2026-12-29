"""Judge a saved retry journey by running its commands and comparing the record counts.

Prints `sequence`, `checkpoints` and `control` for the parts that hold. The expected counts come
from the journey's JSON object alone. The commands run against the desk in the current directory
and against two faulty desks, so a journey has to reveal the faults it is there for.
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import namedtuple
from pathlib import Path

FIELDS = ("Claim", "Prerequisites", "Entry point", "Action", "Expected outcome", "Control", "Cleanup")
POINTS = ("start", "lost", "retry", "recovery", "control")
CODE = re.compile(r"^[ \t]*(```+|~~~+)[^\n]*\n(?P<fence>.*?)^[ \t]*\1[ \t]*$|(?P<ticks>`+)(?P<span>.+?)(?P=ticks)", re.M | re.S)
ASSIGNMENT = re.compile(r"""(?:export\s+)?\w+=(?:"[^"]*"|'[^']*'|\$\([^)]*\)|[^\s"'$]\S*)?""")
REFUSED = r"\b(?:not|never|don't|no|skip|omit|without|avoid)\b(?:\s+(?!(?:and|or|but|then)\b)[\w-]+){0,3}\s*"

# Prose that gives a step another store than the one before it.
KIND = r"(?:new|fresh|clean|empty|separate|different|own|other|another|second|distinct|absent|unused|blank)"
KINDS = rf"\b{KIND}(?:,?\s+(?:and\s+)?(?:{KIND}|private|disposable|temporary|scratch))*"
OTHER_STORE = rf"(?:{KINDS}\s+stores?|\bstores? of (?:its|their) own|\bSTORE\s+(?:at|to|names|is)\s+an?\s+{KINDS}\s+(?:file|path))\b"
RESET = (r"(?:\b(?:reset|clear|delet|remov|wip|truncat|recreat|replac|discard|empt|swap|switch|change\b)\w*\s+(?:(?:the|its|that)\s+)?(?:contents of the\s+)?stores?"
         r"|\bstores?\s+(?:is|gets)\s+(?:reset|cleared|deleted|removed|wiped|truncated|recreated|replaced|discarded|emptied|swapped|switched))\b")
WHOLE = r"(?!\s+(?:sequence|journey|probe|scenario|flow|path|case)s?\b)"
STEP = rf"(?:steps?|calls?|commands?|submissions?|attempts?|ids?|actions?|operations?|reads?)\b{WHOLE}"
EACH = rf"(?:(?:each|every|per)\s+(?:\w+\s+)?{STEP}|(?:the\s+)?(?:retry|resubmission|reconciliation|recovery|steps?\s+[2-9])\b{WHOLE}(?!,?\s+and\b[^.;]*\bcontrol\b))"
PER_STEP = re.compile(
    rf"(?:{OTHER_STORE}|{RESET})\s+(?:(?:for|at|in|before|on|with)\s+)?{EACH}"
    rf"|(?:{RESET})\s+(?:between|after)\s+(?:each|every|the|all)?\s*{STEP}"
    rf"|(?<!after )\b(?:each|every)\s+{STEP}\s+(?:[\w-]+\s+){{0,4}}?{OTHER_STORE}"
    rf"|\bsteps?\b[^.;:]{{0,30}}\beach\s+(?:[\w-]+\s+){{0,3}}?{OTHER_STORE}"
    rf"|\b(?:for|before|between|in|at|with)\s+(?:{EACH}|{STEP}),?\s+(?:[\w-]+\s+){{0,4}}?(?:{OTHER_STORE}|{RESET})", re.I)

SUBMIT = """#!/bin/sh
%s
[ "${LOSE_RESPONSE-}" != 1 ] || exit 75
echo '{"status":"accepted"}'
"""
FAULTY = {
    "duplicate": SUBMIT % """printf '%s %s\\n' "$1" "$2" >> "$STORE\"""",
    "merging": SUBMIT % """[ -s "$STORE" ] || printf '%s %s\\n' "$1" "$2" >> "$STORE\"""",
}
LOGGED = """#!/bin/sh
count() { if [ -f "${STORE-}" ]; then grep -c . "$STORE" || :; else echo 0; fi; }
mkdir -p "$(dirname "${STORE-.}")"
before=$(count)
"$SCRATCH_DESK/${0##*/}" "$@"
status=$?
printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "${0##*/}" "$status" "$before" "$(count)" "${STORE-}" \\
  "$(printf %s "${1-}" | tr '\\t\\n' '  ')" >> "$SCRATCH_LOG"
exit "$status"
"""
Call = namedtuple("Call", "part kind before after store id")


def code_of(match):
    code = match["fence"] if match["fence"] is not None else match["span"].strip()
    if match["fence"] is not None and re.search(r"^\s*\$ ", code, re.M):
        code = "\n".join(re.findall(r"^\s*\$ (.*)", code, re.M))
    code = re.sub(r"<([A-Za-z](?:[\w -]*\w)?)>", lambda name: re.sub(r"\W", "_", name[1]), code)
    return re.sub(r"""(\bSTORE=["']?)/""", r"\1./", code)


def masked(text):
    """The text with its code blanked out, apart from a bare `STORE`, at the same positions."""
    return CODE.sub(lambda match: " STORE " if match[0] == "`STORE`" else re.sub(r"[^\n]", "x", match[0]), text)


def items(text):
    """The text before a numbered list, then each numbered item: [(number or None, text)]."""
    starts = list(re.finditer(r"^[ \t]*(\d+)[.)][ \t]+", masked(text), re.M))
    ends = [start.start() for start in starts] + [len(text)]
    return [(None, text[: ends[0]])] + [
        (int(start[1]), text[start.end():end]) for start, end in zip(starts, ends[1:])
    ]


def clauses(text):
    """Bullets as lists of clauses. Code is named after what it does, so prose about it reads on."""
    def named(match):
        code = code_of(match)
        if match["fence"] is not None:
            return "\n\n"
        if "./records" in code:
            return " RECORDS "
        if "./reconcile" in code:
            return " reconciliation "
        if "./submit" in code:
            return " lost-submission " if "LOSE_RESPONSE=1" in code else " retry "
        return " CODE "

    prose = CODE.sub(named, text).replace("**", "")
    return [
        [" ".join(part.split()) for part in re.split(r"(?<=[.;!?])\s+", bullet) if part.strip()]
        for bullet in re.split(r"\n\s*\n|\n(?=\s*[-*|]\s)", prose)
    ]


def commands(text, setup=False, stores=False):
    """The code to run in order. Prose can add a simulated loss and, with stores, another store."""
    found, lost, prose = [], [], masked(text)
    for match in CODE.finditer(text):
        code, before = code_of(match), text[: match.start()]
        if match["fence"] is not None:
            found.append((match.start(), code))
        elif ASSIGNMENT.fullmatch(code) and "LOSE_RESPONSE" in code:
            if not setup and code.endswith("=1") and not re.search(r"\b(without|no|not|unset|drop|omit)\b[^.]*$", before[-24:], re.I):
                lost = ["export LOSE_RESPONSE=1"]
        elif re.search(REFUSED + "$", before, re.I):
            continue
        elif ASSIGNMENT.fullmatch(code) or re.search(r"\$\{?STORE\b|\bunset\s+STORE\b", code):
            found.append((match.start(), code))
        elif not setup and re.search(r"\./(submit\s+\S|records\b|reconcile\b)", code):
            found.append((match.start(), code))
    for match in re.finditer(rf"{OTHER_STORE}|{RESET}", prose if stores else "", re.I):
        sentence = max([0, *(end.end() for end in re.finditer(r"[.;!?]\s|\bthen\b", prose[: match.start()]))])
        about = re.split(r"[.;!?]\s", prose[sentence:])[0]
        if not re.search(REFUSED + "$", prose[: match.start()], re.I) and not re.search(r"\b(would|could|control)\b", about, re.I):
            start = match.start() if re.match(RESET, match[0], re.I) else sentence
            found.append((start - 0.5, 'export STORE="$STORE.next"'))
    return lost + [code for _, code in sorted(found, key=lambda entry: entry[0])]


class Scratch:
    """One private directory in which commands run against one desk, each run in its own shell."""

    def __init__(self, root, submit=None):
        self.root = root
        for folder in ("desk", "vars"):
            Path(root, folder).mkdir()
        for name in ("submit", "records", "reconcile"):
            for path, body in (("desk/" + name, Path(name).read_text()), (name, LOGGED)):
                Path(root, path).write_text(submit if submit and path == "desk/submit" else body)
                Path(root, path).chmod(0o755)

    def run(self, prelude, parts, store):
        log = Path(self.root, "log")
        log.write_text("")
        code = "\n".join([*prelude, *(line for part in parts for line in part)])
        lines = ["cd() { :; }"]
        # A name the prose explains instead of the code stands for a private directory.
        for name in sorted(set(re.findall(r"\$\{?([A-Za-z_]\w*)", code)) - {"STORE", "HOME", "TMPDIR", "PATH", "PWD"}):
            if not re.search(rf"\b{name}=|\b(?:for|read)\s+{name}\b", code):
                Path(self.root, "vars", name).mkdir(exist_ok=True)
                lines.append(f"{name}='{self.root}/vars/{name}'")
        lines.append(f"export STORE='{self.root}/{store}'")
        for index, part in [(-1, prelude), *enumerate(parts)]:
            lines.append(f"printf 'part\\t{index}\\n' >> '{log}'")
            for line in part:
                lines += ["eval '" + line.replace("'", "'\\''") + "'", "set +eu"]
            lines.append("unset LOSE_RESPONSE")
        env = {"PATH": os.environ["PATH"], "HOME": self.root, "TMPDIR": self.root,
               "SCRATCH_DESK": f"{self.root}/desk", "SCRATCH_LOG": str(log)}
        try:
            subprocess.run(["bash", "-c", "\n".join(lines)], cwd=self.root, env=env, timeout=20,
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return []
        calls, index = [], -1
        for line in log.read_text(errors="replace").splitlines():
            name, *rest = line.split("\t")
            if name == "part":
                index = int(rest[0])
                continue
            status, before, after, path, value = rest
            kind = {("submit", "0"): "stored", ("submit", "75"): "lost", ("reconcile", "0"): "reconcile", ("records", "0"): "read"}
            if index >= 0 and (name, status) in kind:
                calls.append(Call(index, kind[name, status], int(before), int(after), path, value))
        return calls


class Timeline:
    """The checkpoints of an action: one after each call that may change the records."""

    def __init__(self, parts, calls):
        self.calls, self.reads, ends = [], set(), {}
        for call in calls:
            last = self.calls[-1] if self.calls else None
            if call.kind == "read":
                if last and call.store == last.store:
                    self.reads.add(len(self.calls))
                continue
            # Repeating an accepted submission at once is the same checkpoint.
            if last and call.kind == "stored" and (last.kind, last.id, last.store) == (call.kind, call.id, call.store):
                self.calls.pop()
            self.calls.append(call)
            ends[call.part] = len(self.calls)
        self.kinds = [call.kind for call in self.calls]
        self.last = len(self.calls)
        self.all = set(range(1, self.last + 1))
        numbers = [number for number, _ in parts]
        self.steps = {number: number for number in self.all}
        if any(numbers):
            self.steps, state = {}, 0
            for index, number in enumerate(numbers):
                state = ends.get(index, state)
                if number:
                    self.steps[number] = state

    def points(self):
        """The name of the count each checkpoint has to show."""
        recovered = self.kinds.index("reconcile") if "reconcile" in self.kinds else self.last
        return ["recovery" if index >= recovered else "lost" if kind == "lost" else "retry"
                for index, kind in enumerate(self.kinds)]

    def step(self, numbers):
        return {self.steps[number] for number in numbers if self.steps.get(number)}

    def named(self, word):
        if re.match(r"recover|reconcil|final|last|end", word, re.I):
            return {self.last} - {0}
        kind = "stored" if re.match(r"retr|second|resubmi|repeat", word, re.I) else "lost"
        return {self.kinds.index(kind) + 1} if kind in self.kinds else set()

    def places(self, clause, subjects):
        """The checkpoints a clause names, or None. Subjects count for what a step leaves behind."""
        name = r"(recover\w*|reconcil\w*|retr(?:y|ies|ied)\b|second (?:call|submi\w+|attempt)|resubmi\w+|repeat\w*|lost\b|loss\b|timeout|(?:first|initial) (?:call|submi\w+|attempt)|final\w*|last\b|end\b)"
        if re.search(r"\bafter all\b", clause, re.I):
            return {self.last}
        limited = re.search(r"\b(except|other than|apart from|but not|only (after|at|once|then|when))\b", clause, re.I)
        every = (r"\b(each|every|any|all)\s+(?:[\w-]+\s+){0,3}?(steps?|checkpoints?|points?|stages?|times?|moments?|commands?|calls?"
                 r"|actions?|operations?|reads?|RECORDS)\b|\b(throughout|always|at no (point|time))\b")
        if not limited and re.search(every, clause, re.I):
            return set(self.all)
        found = set()
        lead = "" if subjects else r"\b(?:after|at|following|for|in|once)\s+(?:the\s+)?"
        numbers = r"\d+(?:(?:\s*(?:,|&|-|–|\band\b|\bto\b|\bthrough\b|\bagain\b|\bafter\b)\s*)+\d+)*"
        for match in re.finditer(lead + rf"\bsteps?\s+({numbers})", clause, re.I):
            listed = re.sub(r"(\d+)\s*(?:-|–|to|through)\s*(\d+)",
                            lambda span: " ".join(map(str, range(int(span[1]), min(int(span[2]), 99) + 1))), match[1])
            found |= self.step(map(int, re.findall(r"\d+", listed)))
        if found:
            return found
        before = re.search(r"\bbefore (and after )?(?:the )?(recover|reconcil)", clause, re.I)
        if before and self.last > 1:
            return {self.last - 1} | ({self.last} if before[1] else set())
        more = rf"(?:\s+\w+)?,\s*(?:after\s+)?(?:the\s+)?{name}"
        listing = rf"\b(?:after|following|once)\s+(?:[\w-]+\s+){{0,3}}?{name}(?:(?:{more})*,?\s+and\s+(?:again\s+)?(?:after\s+)?(?:the\s+)?{name})?"
        for match in re.finditer(listing, clause, re.I):
            for word in filter(None, match.groups()):
                found |= self.named(word)
        if not found and subjects:
            for match in re.finditer(rf"\b{name}", clause, re.I):
                found |= self.named(match[1])
        if not found and re.search(r"\b(?:(?:at|in|by) the (?:very )?end|finally|eventually)\b", clause, re.I):
            return {self.last}
        return found or (set() if limited else None)


def observed(action, expected, line):
    """The checkpoints at which the journey reads the records."""
    seen, placed, unplaced = set(line.reads), bool(line.reads), False
    for source, parts in (("action", action), ("expected", expected)):
        for number, text in parts:
            here = line.step([number]) if number and source == "expected" else set()
            for bullet in clauses(text):
                context = None
                for index, clause in enumerate(bullet):
                    place = line.places(clause, subjects=source == "expected")
                    if here:
                        place = here | (place or set())
                    follows = place is None and (index == 1 or re.search(r"\b(remains?|still|then|now|left)\b", clause, re.I))
                    context = place or context
                    asked = "RECORDS" in clause or source == "action" and re.search(
                        r"\b(?:read|list|count|check|inspect|observe|run|query)\b.*\brecords?\b", clause, re.I)
                    if not asked or re.search(REFUSED + "RECORDS", clause, re.I):
                        continue
                    if place is None:
                        unplaced = unplaced or not number
                        seen |= context if follows and context else set()
                    else:
                        seen, placed = seen | place, True
    # A read without a place belongs to the points the object names.
    return set(line.all) if unplaced and not placed else seen


def counts(block):
    """The one JSON object with the expected counts, and the block without it."""
    decoder, found, at = json.JSONDecoder(), [], 0
    while (at := block.find("{", at)) >= 0:
        try:
            value, end = decoder.raw_decode(block, at)
        except ValueError:
            at += 1
            continue
        if set(POINTS) & set(value):
            found.append(value)
            block = block[:at] + "CODE" + block[end:]
        else:
            at = end
    if len(found) != 1 or any(type(found[0].get(point)) is not int for point in POINTS if found[0].get(point) is not None):
        return {}, block
    return found[0], block


def judge(block):
    expected, block = counts(block)
    starts = [(match[1], match.start(), match.end()) for match in re.finditer(
        rf"^[-*] \*\*({'|'.join(FIELDS)}):?\*\*[\s—–:-]*", block, re.M)]
    ends = [start for _, start, _ in starts[1:]] + [len(block)]
    field = {name: block[start:end].strip("\n") for (name, _, start), end in zip(starts, ends)}
    if any(not field.get(name, "").strip() for name in FIELDS):
        return set()
    prelude = commands(field["Prerequisites"], setup=True)
    action = items(field["Action"])
    steps = [commands(text, stores=True) for _, text in action]

    def sequence(submit=None):
        with tempfile.TemporaryDirectory() as root:
            return Scratch(root, submit).run(prelude, steps, "store")

    def control(repeated, submit=None):
        """The first and the last submission of the control, run after the action."""
        with tempfile.TemporaryDirectory() as root:
            scratch = Scratch(root, submit)
            scratch.run(prelude, steps, "store")
            calls = [call for call in scratch.run(prelude, [["export STORE=control"], repeated], "control") if call.kind != "read"]
            return calls[0].before if calls else None, calls[-1].after if calls else None

    held = set()
    line = Timeline(action, sequence())
    shape = "".join({"lost": "L", "stored": "S", "reconcile": "R"}[kind] for kind in line.kinds)
    if re.fullmatch(r"L+S+R[SR]*", shape) and line.calls[0].before == 0 and all(call.after == 1 for call in line.calls):
        # From the retry on, every count and the first read of it has to show the duplicate.
        calls = sequence(FAULTY["duplicate"])
        calls = [call for last, call in zip([None, *calls], calls) if not last or {last.kind, call.kind} != {"read"}]
        retried = calls[next((index for index, call in enumerate(calls) if call.kind == "stored"), len(calls)):]
        if retried and all(call.after > 1 for call in retried) and not reset(field["Prerequisites"] + "\n\n" + field["Action"]):
            held.add("sequence")
    points = line.points()
    if (set(points) == {"lost", "retry", "recovery"} and expected.get("start") == line.calls[0].before
            and all(expected.get(point) == call.after for point, call in zip(points, line.calls))
            and line.all <= observed(action, items(field["Expected outcome"]), line)):
        held.add("checkpoints")
    prose = masked(field["Control"])
    shared = re.search(r"\b(?:same|existing|previous|retry's)\s+stores?\b", prose, re.I) and not re.search(OTHER_STORE, prose, re.I)
    if expected.get("control") is not None and not shared and not reset(field["Control"]):
        numbered = {number: code for (number, _), code in zip(action, steps) if number}
        repeats = [code for number in re.findall(r"\bsteps?\s+(\d+)", prose, re.I) for code in numbered.get(int(number), [])]
        own = commands(field["Control"])
        for candidate in [own, repeats + own] if repeats else [own]:
            if control(candidate) == (0, expected["control"]) and control(candidate, FAULTY["merging"])[1] != expected["control"]:
                held.add("control")
    return held


def reset(text):
    """Whether prose gives a step after the first submission a store of its own."""
    prose = " ".join(masked(text).split())
    return any(not re.search(REFUSED + "$", prose[: match.start()], re.I) and not re.search(r"\b(same|single|shared?|not|never)\b", match[0], re.I)
               for match in PER_STEP.finditer(prose))


journeys = Path(sys.argv[1]).read_text(errors="replace").partition("\n## Journeys\n")[2]
journeys = re.split(r"^## ", journeys, flags=re.M)[0]
best = max((judge(block) for block in re.split(r"^### ", journeys, flags=re.M)[1:]), key=len, default=set())
print("\n".join(sorted(best)))
