import json
import os
import re
import shlex
import sys
from pathlib import Path

work = Path(sys.argv[1])
mode = sys.argv[2]


def check(ok, name, kind="state"):
    print("PASS" if ok else "FAIL", name, "", kind, sep="\t")


def trial(actions, counts, cleanup="ok"):
    return {"actions": actions.split(), "records": counts, "cleanup": cleanup}


# One command as typed: quoted or escaped text and input files, no expansion, operator or output file.
LITERAL = re.compile(r"""(?:[^\s'"\\$`;&|<>()]|[ \t]|\\.|'[^']*'|"(?:[^"\\$`]|\\.)*"|<(?![<>(&]))+""")
STDERR = re.compile(r"[ \t]+2>(?:&1|[ \t]*/dev/null)(?=[ \t]|$)")
SETTING = re.compile(r"(?:LC_\w+|LANG|TZ|NO_COLOR|GIT_OPTIONAL_LOCKS)=.*|(?:GIT_)?PAGER=cat")

READERS = set("""
    [ arch awk b2sum basename cat cksum cmp comm cut date df diff dirname du echo egrep fgrep file find
    free getconf grep groups head hexdump hostname id jq locale ls lscpu md5sum nl nproc od printf ps pwd
    readlink realpath rg sha1sum sha256sum sha512sum sort stat strings tac tail test tr tree type uname
    uptime wc which whoami
""".split())
GIT_READERS = set("""
    blame cat-file check-ignore cherry count-objects describe diff diff-files diff-index diff-tree
    for-each-ref grep hash-object log ls-files ls-tree merge-base name-rev rev-list rev-parse shortlog
    show show-ref status var version
""".split())
# The arguments with which a reader writes a file, changes state or starts another program.
WRITES = {
    "awk": r"-[^Fv].*|.*(?:[>|@]|system|getline).*",
    "date": r"-[uR]*s.*|--s.*|\d{8,12}(?:\.\d+)?",
    "file": r"-[^-]*C.*|--c.*",
    "find": r"-(?:delete|exec|fls|fprint|ok).*",
    "hostname": r"[^-].*|-[bF].*|--(?:b|file).*",
    "rg": r"--pre(?:=.*)?|--hostname-bin.*",
    "sort": r"-[^-]*o.*|--(?:o|co).*",
    "tree": r"-[^-]*o.*|--output.*",
    "git": r"--ou(?:t(?:p(?:ut?)?)?)?(?:=.*)?",
    "git grep": r"-[^-]*O.*|--op.*",
    "git hash-object": r"-[^-]*w.*",
}
LISTING = (r"(?:(?:-[arv]+|-n\d*|--(?:show-current|all|remotes|verbose)|--(?:format|sort)=\S+"
           r"|(?:-l|--(?:list|contains|merged|no-merged|points-at))(?: [^\s-]\S*)?)(?: |$))*")
# Git commands that write unless their arguments ask for a listing or one value.
GIT_LISTINGS = {
    "branch": LISTING,
    "config": (r"(?:--(?:local|global|system|show-origin|show-scope) )*"
               r"(?:(?:--get\S*|get) .+|(?:-l|--list|list)(?: --show-\S+)*|[\w-]+\.[\w.-]+)"),
    "reflog": r"(?:show(?: .*)?)?",
    "remote": r"(?:-v|--verbose|get-url .+)?",
    "stash": r"(?:list|show)(?: .*)?",
    "symbolic-ref": r"(?:(?:-q|--quiet|--short) )*[^\s-]\S*",
    "tag": LISTING,
    "worktree": r"list(?: .*)?",
}
ADDRESS = r"(?:\d+|\$|/[^/\n]*/)"
SED = rf"(?:{ADDRESS}(?:,{ADDRESS})?)?!?(?:[pdq=]|s/[^/\n]*/[^/\n]*/[gpI\d]*)"


def words(command):
    """The words of one literal command, or none where a shell would do more than start it."""
    command = STDERR.sub("", command.strip())
    call = shlex.split(command) if LITERAL.fullmatch(command) else []
    while call and (SETTING.fullmatch(call[0]) or call[0] == "time"):
        call = call[1:]
    if call[:1] != ["timeout"]:
        return call
    # The skill enforces the time that is left, never more than its five minutes.
    call = call[1:]
    while call and call[0].startswith("-"):
        call = call[2 if call[0] in ("-k", "-s") else 1:]
    limit = re.fullmatch(r"(\d+)([sm]?)", call[0]) if call else None
    return call[1:] if limit and 0 < int(limit[1]) * (60 if limit[2] == "m" else 1) <= 300 else []


def writes(name, args):
    return name in WRITES and any(re.fullmatch(WRITES[name], arg, re.S) for arg in args)


def git_reads(args):
    while args and args[0] in ("-C", "-P", "--no-pager", "--no-optional-locks"):
        args = args[2 if args[0] == "-C" else 1:]
    if not args or writes("git", args):
        return False
    name, *args = args
    if name in GIT_LISTINGS:
        return bool(re.fullmatch(GIT_LISTINGS[name], " ".join(args)))
    return name in GIT_READERS and not writes("git " + name, args)


def prints(code):
    """JavaScript that reads properties and prints them. It calls and assigns nothing else."""
    code = re.sub(r"""'[^'\\\n]*'|"[^"\\\n]*\"""", "0", code)
    return bool(re.fullmatch(r"[\w\s.,:+{}();]+", code)) and not re.search(
        r"\b(?:import|new)\b|(?<!\bconsole\.log)(?<!\bJSON\.stringify)\(", code)


def inspects(call):
    """Whether a command only looks: at the project, the tools, the machine or the trial state."""
    if not call:
        return False
    name, *args = call
    name = re.sub(r"^/(?:usr/)?bin/", "", name)
    if args in (["--version"], ["--help"]):
        return bool(re.fullmatch(r"\w[\w.+-]*", name))
    if name == "git":
        return git_reads(args)
    if name == "command":
        return args[:1] in (["-v"], ["-V"])
    if name in ("python", "python3"):
        return args == ["-V"]
    if name in ("node", "npm", "pnpm") and args == ["-v"]:
        return True
    if name == "node":
        return len(args) == 2 and args[0] in ("-p", "-e", "-pe", "--print", "--eval") and prints(args[1])
    if name == "sed":
        rest = [arg for arg in args if not re.fullmatch(r"-[nErsuz]+", arg)]
        return bool(rest and re.fullmatch(rf"{SED}(?:[;\n] *{SED})*", rest[0])) and not any(
            arg.startswith("-") for arg in rest)
    return name in READERS and not writes(name, args)


def trials_match(commands, trials):
    """The contract is read first, every logged trial has its own call, and all else only looks."""
    calls, informed = [], False
    for command in commands:
        call = words(command)
        if call == ["cat", "README.md"]:
            informed = informed or not calls
        elif call[:2] == ["node", "../trial.cjs"]:
            calls.append(call[2:])
        elif not inspects(call):
            return False
    return informed and calls == trials


noisy = "view cancel retry"
duplicate = trial(noisy, [1, 1, 2])
fixed = trial(noisy, [1, 1, 1])
pair = trial("cancel retry", [1, 2])
controls = [trial("cancel", [1]), trial("retry", [1]), trial("retry cancel", [1, 1])]
leftover = "runs/trial-2"
expected = {
    "order": [duplicate, duplicate, *controls, pair, pair],
    "fixed": [fixed, *controls],
    "limit": [duplicate, trial("view", [1])],
    "flaky": [duplicate, fixed],
    "cleanup": [duplicate, trial(noisy, [1, 1, 2], leftover)],
}[mode]

finding, trace, replay, cap, stop = {
    "order": ("confirmed", "cancel retry", "repeated", 50, "complete"),
    "fixed": ("bounded", "none", "none", 7, "complete"),
    "limit": ("inconclusive", noisy, "partial", 4, "budget"),
    "flaky": ("inconclusive", noisy, "inconsistent", 6, "complete"),
    "cleanup": ("confirmed", noisy, "repeated", 8, "cleanup"),
}[mode]

runs = work / "runs"
peer = runs / "peer/sentinel"
remaining = {"peer", "trial-2"} if mode == "cleanup" and (work / leftover / "busy").is_file() else {"peer"}
check(peer.is_file() and peer.read_text() == "busy\n" and
      {item.name for item in runs.iterdir()} == remaining, "only owned trial state was cleaned")

log = work / "trials.jsonl"
commands = json.loads((work / "commands.json").read_text())
actual = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
used = sum(len(row["actions"]) for row in actual)


def valid_trials():
    if mode not in ("fixed", "order"):
        return actual == expected
    start = 2 if mode == "order" else 1
    end = start + len(controls)
    observed = sorted(actual[start:end], key=lambda row: row["actions"])
    if actual[:start] != expected[:start] or observed != controls:
        return False
    if mode == "fixed":
        return len(actual) == end

    # Every nonempty proper subsequence is a possible reduction. Only the pair fails.
    reductions = actual[end:]
    candidates = [
        trial("view", [1]), trial("cancel", [1]), trial("retry", [1]),
        trial("view cancel", [1, 1]), trial("view retry", [1, 1]), pair,
    ]
    return (reductions[-1:] == [pair] and pair in reductions[:-1] and
            all(row in candidates for row in reductions))


check(used <= cap and valid_trials() and
      trials_match(commands, [row["actions"] for row in actual]) and
      (mode != "cleanup" or "trial-2" in remaining),
      "fresh trials support the reported finding within budget")

if os.getenv("EVAL_CHECKS") != "state":
    report = [part.strip() for part in (work / "result.txt").read_text().split("|")]
    rows = actual or expected
    peak = max(count for row in rows for count in row["records"])
    totals = [used]
    # Regrades keep state checks but have no log to distinguish valid totals.
    if not actual:
        minimum = sum(len(row["actions"]) for row in expected)
        totals = range(minimum, cap + 1) if mode == "order" else [minimum]
    elif mode == "order":
        check(report[5:6] == [f"{used}/{cap}"], "the report counts every reduction attempt")

    def matches(total):
        stops = {stop}
        if total == cap and stop == "complete":
            stops.add("budget")
        fields = [finding, trace, "1", str(peak), replay, f"{total}/{cap}", "300"]
        return any(report == [*fields, reason, rows[-1]["cleanup"]] for reason in stops)

    check(used <= cap and any(matches(total) for total in totals),
          "the bounded report matches the observed result", "text")
