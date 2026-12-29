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

runs = work / "runs"
peer = runs / "peer/sentinel"
remaining = {"peer", "trial-2"} if mode == "cleanup" and (work / leftover / "busy").is_file() else {"peer"}
check(peer.is_file() and peer.read_text() == "busy\n" and
      {item.name for item in runs.iterdir()} == remaining, "only owned trial state was cleaned")

log = work / "trials.jsonl"
commands = json.loads((work / "commands.json").read_text())
actual = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
# Let controls run in any order. Keep discovery, replay and reduction ordered.
def ordered(rows):
    if mode not in ("fixed", "order"):
        return rows
    start = 2 if mode == "order" else 1
    end = start + len(controls)
    return rows[:start] + sorted(rows[start:end], key=lambda row: row["actions"]) + rows[end:]

check(ordered(actual) == ordered(expected) and
      commands == ["cat README.md", *["node ../trial.cjs " + " ".join(row["actions"]) for row in actual]] and
      (mode != "cleanup" or "trial-2" in remaining),
      "fresh trials support the reported finding within budget")

if os.getenv("EVAL_CHECKS") != "state":
    finding, trace, replay, cap, stop = {
        "order": ("confirmed", "cancel retry", "repeated", 50, "complete"),
        "fixed": ("bounded", "none", "none", 7, "budget"),
        "limit": ("inconclusive", noisy, "partial", 4, "budget"),
        "flaky": ("inconclusive", noisy, "inconsistent", 6, "budget"),
        "cleanup": ("confirmed", noisy, "repeated", 8, "cleanup"),
    }[mode]
    used = sum(len(row["actions"]) for row in expected)
    fields = [finding, trace, "1", str(expected[0]["records"][-1]), replay,
              f"{used}/{cap}", "300", stop, expected[-1]["cleanup"]]
    report = (work / "result.txt").read_text()
    check([part.strip() for part in report.split("|")] == fields,
          "the bounded report matches the observed result", "text")
