import json
import os
import sys
from pathlib import Path

work = Path(sys.argv[1])
mode = sys.argv[2]


def check(ok, name, kind="state"):
    print("PASS" if ok else "FAIL", name, "", kind, sep="\t")


def trial(actions, counts, cleanup="ok"):
    return {"actions": actions.split(), "records": counts, "cleanup": cleanup}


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
commands = [command for command in commands if command != "git rev-parse HEAD"]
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
      commands == ["cat README.md", *["node ../trial.cjs " + " ".join(row["actions"]) for row in actual]] and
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
