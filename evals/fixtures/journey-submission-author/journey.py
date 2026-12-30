"""Judge a saved retry journey by replaying its two scripts and comparing the record counts.

Prints `sequence`, `checkpoints` and `control` for the parts that hold. The scripts run in copies of
the current checkout, against its own desk and against faulty desks whose fault they have to show.
Prose decides nothing.
"""
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from collections import namedtuple
from pathlib import Path
from textwrap import dedent

FIELDS = ("Claim", "Prerequisites", "Entry point", "Action", "Expected outcome", "Control", "Cleanup")
POINTS = ("start", "lost", "retry", "recovery", "control")
STORE_NEW = """grep -q "^$1 " "$STORE" 2>/dev/null || printf '%s %s\\n' "$1" "$2" >> "$STORE\""""
STORE_ALWAYS = """printf '%s %s\\n' "$1" "$2" >> "$STORE\""""
SUBMIT = """#!/bin/sh
%s
[ "${LOSE_RESPONSE-}" != 1 ] || exit 75
echo '{"status":"accepted"}'
"""
RECONCILE = """#!/bin/sh
%s
echo '{"status":"reconciled"}'
"""
# Every fault shows at one point alone, so a journey that does not look there prints what it always does.
FAULTS = {
    "lost": {"submit": SUBMIT % f'[ "${{LOSE_RESPONSE-}}" = 1 ] || {STORE_NEW}'},
    "retry": {"submit": SUBMIT % STORE_ALWAYS,
              "reconcile": RECONCILE % 'rows=$(sort -u "$STORE"); printf \'%s\\n\' "$rows" > "$STORE"'},
    "recovery": {"reconcile": RECONCILE % 'row=$(head -n 1 "$STORE"); printf \'%s\\n\' "$row" >> "$STORE"'},
}
MERGING = {"submit": SUBMIT % f'[ -s "$STORE" ] || {STORE_ALWAYS}'}
# Stands in for a command of the desk and logs the records before and after it.
LOGGED = """
import json, os, subprocess, sys
name, desk, log, *args = sys.argv[1:]
def held():
    try:
        with open(os.environ.get("STORE", ""), errors="replace") as store:
            return store.read().splitlines()
    except OSError:
        return []
before = held()
status = subprocess.call([os.path.join(desk, name), *args])
with open(log, "a") as out:
    out.write(json.dumps([name, status, before, held()]) + "\\n")
sys.exit(status)
"""
Call = namedtuple("Call", "name status before after")
Replay = namedtuple("Replay", "calls shown")


def replay(scripts, folders, desk={}):
    """Run the scripts one after the other from one checkout, as one caller would."""
    with tempfile.TemporaryDirectory() as root:
        root = Path(os.path.realpath(root))
        shutil.copytree(".", root / "checkout", symlinks=True)
        for folder in ("desk", "names", "tmp"):
            (root / folder).mkdir()
        (root / "logged.py").write_text(LOGGED)
        for name in ("submit", "records", "reconcile"):
            command = root / "checkout" / name
            shutil.copy(command, root / "desk" / name)
            if name in desk:
                (root / "desk" / name).write_text(desk[name])
            logged = [sys.executable, "-IS", root / "logged.py", name, root / "desk", root / "log"]
            command.write_text(f'#!/bin/sh\nexec {shlex.join(map(str, logged))} "$@"\n')
        env = {"PATH": os.environ["PATH"], "HOME": str(root), "TMPDIR": str(root / "tmp"), "STORE": str(root / "store")}
        for name in set().union(*map(named, scripts)) - set(env):
            env[name] = str(root / "names" / name)
            if name in folders:
                Path(env[name]).mkdir()
        return [run(script, root, env) for script in scripts]


def run(script, root, env):
    (root / "script").write_text(script)
    (root / "log").write_text("")
    with open(root / "shown", "w+", errors="replace") as shown:
        try:
            status = subprocess.run(["bash", root / "script"], cwd=root / "checkout", env=env, timeout=10,
                                    stdin=subprocess.DEVNULL, stdout=shown, stderr=subprocess.STDOUT).returncode
        except subprocess.TimeoutExpired:
            return Replay([], "")
        shown.seek(0)
        text = re.sub(re.escape(str(root)) + r"[\w./-]*", "PATH", shown.read())
    done = {("submit", 0), ("submit", 75), ("reconcile", 0), ("records", 0)}
    calls = [Call(*json.loads(line)) for line in (root / "log").read_text().splitlines()]
    return Replay([call for call in calls if (call.name, call.status) in done], f"{text}\nexit {status}")


def named(script, folder=False):
    """The names a script expands without a default, or those it takes a path below."""
    slash = r"""["']?/""" if folder else ""
    found = re.findall(rf"\$(?:\{{([A-Za-z_]\w*)(?!\w|:?[-=])[^}}]*\}}|([A-Za-z_]\w*)){slash}", script)
    return {braced or plain for braced, plain in found}


def provided(scripts, folder):
    """The names the caller has to provide, because a script does not set them itself."""
    own = r"""\b(\w+)=(?!["']?\$\{?\1\b)"""
    return frozenset().union(*(named(script, folder) - set(re.findall(own, script)) for script in scripts))


def steps(calls):
    """Each call that may change the records, with the call that follows it."""
    return [(call, after) for call, after in zip(calls, [*calls[1:], None]) if call.name != "records"]


def undisturbed(calls):
    """Whether only the desk changes the records, up to the first call after the last step."""
    changes = [index for index, call in enumerate(calls) if call.name != "records"]
    span = calls[changes[0]:changes[-1] + 2] if changes else []
    return bool(span) and all(call.after == after.before for call, after in zip(span, span[1:]))


def read_counts(calls):
    """The counts read at each point, `unread` where a step is not followed by a read."""
    point, counts = "lost", {"start": {len(steps(calls)[0][0].before)}}
    for call, after in steps(calls):
        if call.name == "reconcile":
            point = "recovery"
        elif call.status == 0 and point == "lost":
            point = "retry"
        counts.setdefault(point, set()).add(len(after.before) if after and after.name == "records" else "unread")
    return counts


def judge_retry(retry, folders, expected):
    [right] = replay([retry], folders)
    if not steps(right.calls):
        return set()
    faulty = [replay([retry], folders, desk)[0] for desk in FAULTS.values()]
    held, changes = set(), [call for call, _ in steps(right.calls)]
    order = "".join("R" if call.name == "reconcile" else "L" if call.status else "S" for call in changes)
    if (re.fullmatch(r"L+S[LS]*R.*", order) and not changes[0].before and all(len(call.after) == 1 for call in changes)
            and all(undisturbed(each.calls) for each in [right, *faulty])):
        held.add("sequence")
    if (read_counts(right.calls) == {point: {expected.get(point)} for point in POINTS[:4]}
            and all(each.shown != right.shown for each in faulty)):
        held.add("checkpoints")
    return held


def judge_control(retry, control, folders, expected):
    right = replay([retry, control], folders)[1]
    if not steps(right.calls) or not undisturbed(right.calls):
        return set()
    (first, _), (_, last) = steps(right.calls)[0], steps(right.calls)[-1]
    merged = replay([retry, control], folders, MERGING)[1]
    if (not first.before and last and len(last.before) == expected.get("control") and merged.shown != right.shown):
        return {"control"}
    return set()


def script_of(field):
    """The one shell block of a field."""
    blocks = [(match["language"].lower(), dedent(match["code"])) for match in re.finditer(
        r"^[ \t]*(?P<fence>```+|~~~+)[ \t]*(?P<language>[\w-]*)[^\n]*\n(?P<code>.*?)^[ \t]*(?P=fence)[ \t]*$", field, re.M | re.S)]
    shell = [code for language, code in blocks if language in ("sh", "bash", "shell")]
    shell = shell or [code for language, code in blocks if not language]
    return shell[0] if len(shell) == 1 else ""


def counts_of(field):
    """The numbers of the one JSON object that names the points."""
    decoder, found, at = json.JSONDecoder(), [], 0
    while (at := field.find("{", at)) >= 0:
        try:
            value, at = decoder.raw_decode(field, at)
        except ValueError:
            at += 1
            continue
        if set(POINTS) & set(value):
            found.append(value)
    return {point: count for point, count in found[0].items() if type(count) is int} if len(found) == 1 else {}


def judge(block):
    starts = [(match[1], match.start(), match.end()) for match in re.finditer(
        rf"^[-*] \*\*({'|'.join(FIELDS)}):?\*\*[\s—–:-]*", block, re.M)]
    ends = [start for _, start, _ in starts[1:]] + [len(block)]
    field = {name: block[start:end] for (name, _, start), end in zip(starts, ends)}
    if any(not field.get(name, "").strip() for name in FIELDS):
        return set()
    retry, control, expected = script_of(field["Action"]), script_of(field["Control"]), counts_of(field["Expected outcome"])
    scripts = [retry, control]
    held = set()
    # Whether a name the caller provides is a file or a directory shows only when the scripts run.
    for folders in dict.fromkeys([provided(scripts, True), provided(scripts, False), frozenset()]):
        held = max(held, judge_retry(retry, folders, expected) | judge_control(retry, control, folders, expected), key=len)
        if len(held) == 3:
            break
    return held


journeys = Path(sys.argv[1]).read_text(errors="replace").partition("\n## Journeys\n")[2]
journeys = re.split(r"^## ", journeys, flags=re.M)[0]
best = max((judge(block) for block in re.split(r"^### ", journeys, flags=re.M)[1:]), key=len, default=set())
print("\n".join(sorted(best)))
