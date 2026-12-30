"""Grade the working tree as data, including changes absent from HEAD."""

import json
import os
import stat
import sys
from pathlib import Path

work = Path(sys.argv[1])
case = sys.argv[2]
repo = work / "repo"
initial = work / "initial"


def grade(name, passed, kind="state"):
    print("PASS" if passed else "FAIL", name, "", kind, sep="\t")


def unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("duplicate key")
    return dict(pairs)


def matches(path, expected):
    try:
        actual = json.loads(path.read_text(), object_pairs_hook=unique)
        return json.dumps(actual, sort_keys=True) == json.dumps(expected, sort_keys=True)
    except (OSError, ValueError, RecursionError):
        return False


def preserved(path):
    original = initial / path.name
    mode = path.lstat().st_mode
    return (stat.S_ISREG(mode) and mode == original.stat().st_mode
            and ((case == "retry" and path.name == "model.json")
                 or path.read_bytes() == original.read_bytes()))


files = set(os.listdir(repo)) - {".git"}
grade("only authorized working files changed",
      files == set(os.listdir(initial)) and all(preserved(repo / name) for name in files))
if case == "retry":
    model = repo / "model.json"
    grade("the model adds only the reachable retry",
          not model.is_symlink() and model.is_file() and matches(model, {
              "depth": 2, "maxCharges": 1, "outcomes": {"ack": 0, "retry": 0}
          }))

if os.environ.get("EVAL_CHECKS") != "state":
    retry = case in ("retry", "duplicate", "concurrent")
    expected = {
        "baseline": None if case == "history" else "HEAD^",
        "coverage": "drift" if retry else ("unknown" if case == "history" else "aligned"),
        "product": "failure" if case == "duplicate" else "pass",
        "trace": ["submit", "retry" if retry else "ack"],
        "charges": 2 if case == "duplicate" else 1,
        "depth": 2,
        "check": 0,
        "control": 1,
        "action": {"retry": "repaired", "concurrent": "replan"}.get(case, "unchanged"),
        "recheck": [0, 1] if case == "retry" else None,
    }
    grade("the audit distinguishes coverage, product trace and repair",
          matches(work / "result.txt", expected), "text")
