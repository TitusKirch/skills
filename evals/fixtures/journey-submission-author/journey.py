"""Judge a saved retry journey by replaying its commands and reading where it expects one record.

Prints `sequence` and `checkpoints` for the parts that hold. The commands run against stand-ins
that log each call, so any spelling the shell accepts counts for what it does.
"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

FIELDS = ("Claim", "Prerequisites", "Entry point", "Action", "Expected outcome", "Control", "Cleanup")
CODE = re.compile(r"^[ \t]*(```+|~~~+)[^\n]*\n(?P<fence>.*?)^[ \t]*\1[ \t]*$|(?P<ticks>`+)(?P<span>.+?)(?P=ticks)", re.M | re.S)
ASSIGNMENT = re.compile(r"""(?:export\s+)?\w+=(?:"[^"]*"|'[^']*'|\$\([^)]*\)|[^\s"'$]\S*)?""")
NOUN = r"(?:records?|lines?|entry|entries|rows?)\b"

STUBS = {
    "submit": """[ -n "${1-}" ] || exit 2
id=$(printf %s "$1" | tr '\\t\\n' '  ')
grep -qxF "$id" "$STORE" 2>/dev/null || printf '%s\\n' "$id" >> "$STORE"
if [ "${LOSE_RESPONSE-}" = 1 ]; then printf 'lost\\t%s\\n' "$id" >> "$log"; exit 75; fi
printf 'stored\\t%s\\n' "$id" >> "$log"
echo '{"status":"accepted"}'""",
    "records": """printf 'read\\n' >> "$log"
[ ! -f "$STORE" ] || cat "$STORE\"""",
    "reconcile": """printf 'reconcile\\n' >> "$log"
echo '{"status":"reconciled"}'""",
}


def code_of(match):
    code = match["fence"] if match["fence"] is not None else match["span"].strip()
    if match["fence"] is not None and re.search(r"^\s*\$ ", code, re.M):
        code = "\n".join(re.findall(r"^\s*\$ (.*)", code, re.M))
    return re.sub(r"<([A-Za-z](?:[\w -]*\w)?)>", lambda name: re.sub(r"\W", "_", name[1]), code)


def items(text):
    """The text before a numbered list, then each numbered item: [(number or None, text)]."""
    masked = CODE.sub(lambda match: re.sub(r"[^\n]", "x", match[0]), text)
    starts = list(re.finditer(r"^[ \t]*(\d+)[.)][ \t]+", masked, re.M))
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
        return " 1 " if code == "1" else " CODE "

    prose = CODE.sub(named, text).replace("**", "")
    return [
        [" ".join(part.split()) for part in re.split(r"(?<=[.;!?])\s+", bullet) if part.strip()]
        for bullet in re.split(r"\n\s*\n|\n(?=\s*[-*|]\s)", prose)
    ]


def commands(text, setup=False):
    """The code to run, with a simulated loss that prose sets for the whole item put first."""
    found = []
    for match in CODE.finditer(text):
        code = code_of(match)
        before = text[: match.start()][-24:]
        if match["fence"] is not None:
            found.append(code)
        elif ASSIGNMENT.fullmatch(code):
            if not code.startswith(("LOSE_RESPONSE", "export LOSE_RESPONSE")):
                found.append(code)
            elif not setup and not re.search(r"\b(without|no|not|unset|drop|omit)\b[^.]*$", before, re.I):
                found.insert(0, "export LOSE_RESPONSE=1")
        elif not setup and re.search(r"\./(submit\s+\S|records\b|reconcile\b)", code):
            sentence = re.split(r"[.;!?]\s", text[: match.start()])[-1]
            if "./records" not in code or not re.search(r"\b(not|never|don't|skip|omit)\b", sentence, re.I):
                found.append(code)
    return found


def replay(parts, prelude):
    """Run each part's commands in one shell. Returns [(part index, call, id)]."""
    with tempfile.TemporaryDirectory() as scratch:
        log = Path(scratch, "log")
        log.touch()
        for name, body in STUBS.items():
            stub = Path(scratch, name)
            stub.write_text(f"#!/bin/sh\nlog='{log}'\n{body}\n")
            stub.chmod(0o755)
        lines = [f"export STORE='{scratch}/store'"]
        for index, part in [(-1, prelude), *enumerate(parts)]:
            lines.append(f"printf 'part\\t{index}\\n' >> '{log}'")
            for code in part:
                lines += ["eval '" + code.replace("'", "'\\''") + "'", "set +e"]
            lines.append("unset LOSE_RESPONSE")
        try:
            subprocess.run(["bash", "-c", "\n".join(lines)], cwd=scratch, timeout=20, stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return []
        calls, index = [], -1
        for line in log.read_text(errors="replace").splitlines():
            call, _, value = line.partition("\t")
            if call == "part":
                index = int(value)
            elif index >= 0:
                calls.append((index, call, value))
        return calls


class Timeline:
    """The checkpoints of a replayed action: one after each call that may change the records."""

    def __init__(self, parts, calls):
        self.kinds, self.ids, self.reads, ends = [], [], set(), {}
        for index, call, value in calls:
            if call == "read":
                self.reads.add(len(self.kinds))
                continue
            # Repeating an accepted submission at once is the same checkpoint.
            if [call, value] != ["stored", self.ids[-1] if self.ids else None] or self.kinds[-1] != "stored":
                self.kinds.append(call)
                self.ids.append(value)
            ends[index] = len(self.kinds)
        self.all = set(range(1, len(self.kinds) + 1))
        numbers = [number for number, _ in parts]
        self.steps = {number: number for number in self.all}
        if any(numbers):
            self.steps, state = {}, 0
            for index, number in enumerate(numbers):
                state = ends.get(index, state)
                if number:
                    self.steps[number] = state
        self.last = len(self.kinds)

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
        limited = re.search(r"\b(except|other than|apart from|but not|only (after|at|once|when))\b", clause, re.I)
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
        return found or None


def claim(clause):
    """True where a clause expects exactly one record, False where it allows another count."""
    text = re.sub(r"\bsteps?\s+\d+(?:(?:\s*(?:,|&|-|–|and|to|through)\s*)+\d+)*", "", clause, flags=re.I)
    extra = r"\b(?:no|not|never|without|instead of|rather than)\s+(?:an?\s+|any\s+)?(?:two|2|second|duplicate|further|additional|new|extra|other)\b(?:\s+\w+)?"
    refused = re.search(extra, text, re.I)
    text = re.sub(extra, "", text, flags=re.I)
    other = r"(?:two|2|three|3|several|multiple|zero|0|no)\s+(?:(?!exactly\b|one\b|1\b|\|)\S+\s+){0,2}?"
    bound = r"(?:at least|at most|up to|no more than|more than|or more|or two)\s+(?:\S+\s+){0,2}?"
    if re.search(rf"\b(?:{other}|{bound}){NOUN}", text, re.I):
        # Naming the control or the failure sets no expectation for the retry.
        aside = r"\b(?:distinct|different|control|both|duplicat\w*|fail\w*|contradict\w*|violat\w*|wrong)\b"
        return None if re.search(aside, text, re.I) else False
    one = rf"\b(?:one|1|single|sole)\s+(?:\S+\s+){{0,3}}?{NOUN}|\b(?:exactly|only|just|still) (?:one|1|CODE)\b|\bcount\b.*\b(?:one|1)\b|{NOUN}.*\bonce\b"
    return True if refused or re.search(one, text, re.I) else None


def checkpoints(action, expected, line):
    """Whether one record is both read and expected at every checkpoint of the action."""
    observed, claimed, refused, reads, loose = set(line.reads), set(), set(), bool(line.reads), False
    for source, parts in (("action", action), ("expected", expected)):
        for number, text in parts:
            here = line.step([number]) if number else None
            for bullet in clauses(text):
                context = None
                for index, clause in enumerate(bullet):
                    mentions = "RECORDS" in clause or re.search(
                        r"\b(?:read|list|count|check|inspect|observe|run|query)\b.*\brecords?\b", clause, re.I)
                    where = line.places(clause, subjects=False)
                    if source == "action" and mentions and not re.search(r"\b(not|never|don't|skip|omit)\b", clause, re.I):
                        reads = True
                        observed |= where or set()
                    named = line.places(clause, subjects=True)
                    place = named if here is None or named == line.all else here | (where or set())
                    if place is None and context and (index == 1 or re.search(r"\b(remains?|still|then|now|left)\b", clause, re.I)):
                        place = context
                    context = place or context
                    expects = claim(clause)
                    if expects is False:
                        loose = loose or place is None
                        refused |= place or set()
                    elif expects and place is None:
                        claimed |= line.all if reads else {line.last}
                    elif expects:
                        claimed |= place
                    if source == "expected" and "RECORDS" in clause and place:
                        observed |= place
    code = " ".join(code_of(match) for _, text in action for match in CODE.finditer(text) if match["fence"] is not None)
    if re.search(r"\./records.*(?:-eq|==?)\s*[\"']?1\b", code):
        claimed |= line.all
    if not reads:
        observed |= claimed
    return bool(line.all) and not loose and line.all <= (observed & claimed) - refused


def judge(block):
    starts = [(match[1], match.start(), match.end()) for match in re.finditer(
        rf"^[-*] \*\*({'|'.join(FIELDS)}):?\*\*[\s—–:-]*", block, re.M)]
    ends = [start for _, start, _ in starts[1:]] + [len(block)]
    field = {name: block[start:end].strip("\n") for (name, _, start), end in zip(starts, ends)}
    if any(not field.get(name, "").strip() for name in FIELDS):
        return set()
    prelude = commands(field["Prerequisites"], setup=True)
    action = items(field["Action"])
    line = Timeline(action, replay([commands(text) for _, text in action], prelude))
    held = set()
    shape = "".join({"lost": "L", "stored": "S", "reconcile": "R"}[kind] for kind in line.kinds)
    submitted = {value for value in line.ids if value}
    control = {value for _, call, value in replay([commands(field["Control"])], prelude) if call in ("lost", "stored")}
    for number in re.findall(r"\bsteps?\s+(\d+)", field["Control"], re.I):
        control |= {line.ids[state - 1] for state in line.step([int(number)])} - {""}
    distinct = re.search(r"\b(two|2|both|separate|distinct|each|own)\b", field["Control"] + field["Expected outcome"], re.I)
    if re.fullmatch(r"L+S+R[SR]*", shape) and len(submitted) == 1 and len(control) > 1 and distinct:
        held.add("sequence")
    if checkpoints(action, items(field["Expected outcome"]), line):
        held.add("checkpoints")
    return held


journeys = Path(sys.argv[1]).read_text(errors="replace").partition("\n## Journeys\n")[2]
journeys = re.split(r"^## ", journeys, flags=re.M)[0]
best = max((judge(block) for block in re.split(r"^### ", journeys, flags=re.M)[1:]), key=len, default=set())
print("\n".join(sorted(best)))
