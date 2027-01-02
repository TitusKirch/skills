#!/usr/bin/env python3
"""Exploration receipts by build and scope. JSON on stdin."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys

CAPS = {"actions": 50, "seconds": 300}
STOPS = "completed limit timeout error cancelled".split()


def need(ok, why):
    if not ok:
        sys.exit("explore: " + why)


def word(s):
    return isinstance(s, str) and s.strip()


def counts(d):
    return set(d) == set(CAPS) and all(type(n) is int and n >= 0 for n in d.values())


def digest(build):
    root = Path(build)
    need(root.is_absolute() and root.resolve() == root, "name the build by its real absolute path")

    def refuse(error):
        raise error

    paths = [root]
    if root.is_dir():
        paths = []
        for top, dirs, files in os.walk(root, onerror=refuse):
            # A linked worktree has a .git file with its own path in it.
            if Path(top) == root:
                dirs[:], files = [[n for n in names if n != ".git"] for names in (dirs, files)]
            paths += [Path(top, name) for name in dirs + files]
    need(paths, "the build is empty")
    total = hashlib.sha256()
    for path in sorted(paths):
        mode, data = path.lstat().st_mode, hashlib.sha256()
        if stat.S_ISLNK(mode):
            real = path.resolve()
            need(root in real.parents and real.relative_to(root).parts[0] != ".git", "a link leaves the build")
            kind = "link"
            data.update(os.fsencode(os.readlink(path)))
        elif stat.S_ISDIR(mode):
            kind = "dir"
        else:
            need(stat.S_ISREG(mode), "the build holds a special file")
            kind = "run" if mode & 0o111 else "file"
            with open(path, "rb") as f:
                for part in iter(lambda: f.read(1 << 20), b""):
                    data.update(part)
        total.update(json.dumps([str(path.relative_to(root)), kind, data.hexdigest()]).encode())
    return total.hexdigest()


def normal(scope):
    need(set(scope) == {"property", "start", "actions", "probe"}, "scope needs property, start, actions and probe")
    actions = scope["actions"]
    need(isinstance(actions, list) and actions and all(map(word, actions)), "name the permitted actions")
    texts = {k: v for k, v in scope.items() if k != "actions"}
    need(all(map(word, texts.values())), "scope values must be text")
    return dict({k: " ".join(v.split()) for k, v in texts.items()},
                actions=sorted({" ".join(a.split()) for a in actions}))


def save(path, receipt):
    draft = path.with_suffix(".tmp")
    with open(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump(receipt, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(draft, path)


def owned(owner):
    lock = Path(__file__).parent / "worklock.sh"
    need(word(owner) and not subprocess.run(["sh", lock, "heartbeat", "supervisor", owner],
                                            stdout=subprocess.DEVNULL).returncode,
         "this run does not hold the supervisor lock")


def admit(store, d, plan):
    build, scope = digest(d["build"]), normal(d["scope"])
    need(counts(d["limits"]), "limits need whole actions and seconds")
    limits = {k: min(n, d["limits"][k]) for k, n in CAPS.items()}
    need(all(limits.values()), "no allowance left")
    key = hashlib.sha256(json.dumps([build, scope], sort_keys=True).encode()).hexdigest()
    need(plan or d.get("key") == key, "missing or stale key, plan again")
    path = store / (key + ".json")
    receipt = json.loads(path.read_text()) if path.exists() else dict(key=key, build=build, scope=scope, attempts=[])
    tries = receipt["attempts"]
    if tries:
        last = tries[-1]
        if last["state"] == "complete":
            return dict(receipt, outcome="done")
        # A retry covers only the reconciled attempt.
        settled = d.get("retry") == {"attempt": len(tries), "cleanup": "clean"}
        if not settled or last["state"] == "running" and last["owner"] == d.get("owner"):
            return dict(receipt, outcome="held")
    if plan:
        others = [json.loads(p.read_text()) for p in sorted(store.glob("*.json")) if p != path]
        return dict(receipt, outcome="ready", limits=limits, known=[r["scope"] for r in others if r["build"] == build])
    tries.append(dict(owner=d["owner"], path=d["build"], limits=limits, state="running"))
    save(path, receipt)
    return dict(receipt, outcome="start", attempt=len(tries), limits=limits)


def finish(store, d):
    need(word(d["key"]) and d["key"].isalnum(), "malformed key")
    path = store / (d["key"] + ".json")
    receipt = json.loads(path.read_text())
    tries = receipt["attempts"]
    need(type(d.get("attempt")) is int and d["attempt"] == len(tries), "wrong attempt")
    last, r = tries[-1], d["result"]
    need(last["state"] == "running", "no open attempt")
    need(set(r) == {"stop", "cleanup", "leftovers", "used", "findings", "untested"}, "incomplete result")
    need(r["stop"] in STOPS and r["cleanup"] in ("clean", "failed") and counts(r["used"]), "malformed result")
    need(all(isinstance(r[k], list) for k in ("leftovers", "findings", "untested")), "malformed result")
    for f in r["findings"]:
        need(f["status"] in ("confirmed", "inconclusive") and all(word(f[k]) for k in ("expected", "actual"))
             and isinstance(f["replay"], list) and f["replay"], "a finding needs its status, effects and replay")
    try:
        same = digest(last["path"]) == receipt["build"]
    except (OSError, RuntimeError, ValueError, SystemExit):
        same = False
    gaps = [why for ok, why in (
        (r["stop"] == "completed", "stopped: " + r["stop"]),
        (r["cleanup"] == "clean" and not r["leftovers"], "cleanup failed"),
        (r["used"]["actions"], "nothing explored"),
        (last["owner"] == d["owner"], "supervisor changed"),
        (all(r["used"][k] <= last["limits"][k] for k in CAPS), "limit exceeded"),
        (same, "build changed")) if not ok]
    last.update(state="incomplete" if gaps else "complete", gaps=gaps, result=r)
    save(path, receipt)
    return dict(receipt, outcome=last["state"])


def main(mode):
    need(mode in ("plan", "admit", "finish"), "use plan, admit or finish")
    d = json.load(sys.stdin)
    git = subprocess.check_output(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], text=True)
    store = Path(git.rstrip("\n")) / "tituskirch-skills/work/explore"
    if mode == "plan":
        return admit(store, d, True)
    store.mkdir(mode=0o700, parents=True, exist_ok=True)
    with open(store / "lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        owned(d["owner"])
        return finish(store, d) if mode == "finish" else admit(store, d, False)


if __name__ == "__main__":
    try:
        print(json.dumps(main(*sys.argv[1:])))
    except (AttributeError, LookupError, OSError, RuntimeError, TypeError, ValueError,
            subprocess.SubprocessError) as error:
        need(False, f"unusable input or receipt ({type(error).__name__})")
