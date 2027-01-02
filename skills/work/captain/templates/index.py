"""Private recovery hints shared by a clone's worktrees. Never grants authority."""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys


def require(condition):
    if not condition:
        raise ValueError("unverified transition")


def key(event, field):
    value = event[field]
    require(isinstance(value, str) and value.strip())
    return value


def route(run, event):
    n = event["notice"]
    require(n == event["current"] and n["task"] == run["task"] and n["project"] == run["project"])
    source, target = n["source"][0], n["recipient"][0]
    outcome = n["outcome"]
    fields = "item revision"
    if outcome in ("incident", "recovered"):
        owner = (source, target) if outcome == "incident" else (target, source)
        require(owner[1] == "recover-ci" and owner[0] in ("deliver", "review", "implement"))
        fields += " target tip run"
        if "pr" in n or owner[0] != "deliver":
            fields += " pr head candidate"
    else:
        require((source, target) == {
            "needsRefinement": ("triage", "refine"), "approved": ("refine", "implement"),
            "awaitingReview": ("implement", "review"), "changesRequested": ("review", "implement"),
            "accepted": ("review", "deliver")
        }[outcome])
        if "branch" in run and outcome in ("awaitingReview", "changesRequested"):
            require("pr" not in n and n["target"] == run["branch"] and
                    re.fullmatch("[0-9a-f]{40}([0-9a-f]{24})?", n["head"]))
            fields += " head target"
        elif outcome not in ("approved", "needsRefinement"):
            fields += " pr head target"
    for role, thread, assignment in (n["source"], n["recipient"]):
        if role not in run["roles"]:
            return "excluded"
        row = run["roles"][role]
        require(thread == row["thread"] and assignment ==
                row["assignment" if "attempt" in row else "follows"])
    row = run["roles"][target]
    require(not row["paused"])
    identity = [target, outcome] + [key(n, k) for k in fields.split()]
    digest = hashlib.sha256(json.dumps(identity).encode()).hexdigest()
    seen = run.setdefault("seen", {})
    require(digest not in seen)
    seen[digest] = True
    row["pending"] = True
    return target


def update(run, event):
    op = event["op"]
    if op == "begin":
        roles = event["roles"]
        require(not run and isinstance(roles, list) and
                set(roles) <= {"implement", "review", "refine", "triage", "deliver", "recover-ci"} and
                len(roles) == len(set(roles)) > 0)
        if set(roles) - {"review", "implement", "refine"} or "project" in event or "branch" in event:
            run["project"] = key(event, "project")
            if "triage" in roles and event.get("routed") is not True:
                roles.remove("triage")
                require(roles)
        if "branch" in event:
            run["branch"] = key(event, "branch")
        run.update(task=key(event, "task"), owner=key(event, "owner"),
                   supervisor=key(event, "supervisor"),
                   roles={role: dict(children=[], paused=False) for role in roles},
                   stopped=False, wakes={}, lastReport=event["now"],
                   continuous=event.get("continuous", False),
                   health=event.get("health"), report=event.get("report"))
        require(type(run["continuous"]) is bool and
                all(i is None or type(i) is int and i > 0 for i in (run["health"], run["report"])))
        return "started"
    roles = run["roles"]
    require(not run.get("closed") and run["supervisor"] == event["supervisor"])
    idle = all("attempt" not in row for row in roles.values())
    if op == "end":
        require(run["stopped"] and idle and not run["wakes"] and event["clear"] is True)
        run["closed"] = True
        return run["reason"]
    if op == "remove":
        wake = key(event, "id")
        require(run["wakes"][wake] == event["thread"] and event["disabled"] is True)
        del run["wakes"][wake]
        return "removed"
    if op in ("schedule", "tick", "quiet", "stop"):
        require(not run["stopped"])
        if op == "quiet":
            require(idle and event["clear"] is True and event["waited"] is True and
                    all(r["state"] == "quiescent" and not r["pending"] and not r["paused"]
                        for r in roles.values()))
            if run["continuous"]:
                return "watch"
        if op in ("stop", "quiet"):
            reason = event.get("reason", "stopped") if op == "stop" else "quiescent"
            require(op == "quiet" or reason in ("stopped", "blocked", "exhausted"))
            run.update(stopped=True, reason=reason)
            return "cleanup"
        wake = key(event, "id")
        thread = key(event, "thread")
        if op == "schedule":
            require(wake not in run["wakes"] and thread not in run["wakes"].values())
            require(thread == run["owner"] or any(r.get("thread") == thread for r in roles.values()))
            run["wakes"][wake] = thread
            return "saved"
        require(run["wakes"][wake] == thread)
        now = event["now"]
        require(type(now) is int and now >= run["lastReport"])
        run["reportDue"] = bool(run["report"] and now >= run["lastReport"] + run["report"])
        if run["reportDue"]:
            run["lastReport"] = now
        deadlines = [event["deadline"]]
        if run["health"]:
            deadlines.append(now + run["health"])
        if run["report"]:
            deadlines.append(run["lastReport"] + run["report"])
        if event.get("waitingUntil", now) > now:
            deadlines.append(event["waitingUntil"])
        run["next"] = min(deadlines)
        if event.get("stale") or now >= event["deadline"]:
            return "reconcile"
        return "waiting" if now < event.get("waitingUntil", now) else "inspect"
    if op == "route":
        require(not run["stopped"])
        if "project" in run:
            return route(run, event)
        target = {"awaitingReview": "review", "changesRequested": "implement",
                  "needsTriage": "refine", "awaitingApproval": "human"}[event["outcome"]]
        if target == "human":
            return target
        if target not in roles:
            return "excluded"
        require(not roles[target]["paused"])
        roles[target]["pending"] = True
        return target
    row = roles[event["role"]]
    if op in ("pause", "resume"):
        require(not run["stopped"])
        row["paused"] = op == "pause"
        return op
    if op in ("start", "child"):
        require(not run["stopped"] and not row["paused"])
    attempt = key(event, "attempt")
    if op == "start":
        require("attempt" not in row and all(r.get("attempt") != attempt for r in roles.values()))
        row.update(attempt=attempt, pending=False)
        return "reserve"
    require(row["attempt"] == attempt)
    if op == "abort":
        require("assignment" not in row and event["settled"] is True and event["noStart"] is True)
        del row["attempt"]
        row["pending"] = True
        return "released"
    assignment = key(event, "assignment")
    thread = key(event, "thread")
    if "assignment" not in row:
        require(op == "bind" or (op == "finish" and event["state"] == "failed"
                and event["exited"] is True and event.get("noStart", False) is False))
        require(row.get("thread", thread) == thread and thread != run["owner"])
        require(row.get("follows") != assignment)
        require(all(peer is row or peer.get("thread") != thread for peer in roles.values()))
        row.update(assignment=assignment, thread=thread)
        if op == "bind":
            return "bound"
    require(row["assignment"] == assignment and row["thread"] == thread)
    if op == "child":
        require(event["eligible"] is True)
        child = key(event, "id")
        require(all(child not in peer["children"] for peer in roles.values()))
        row["children"].append(child)
        return "recorded"
    require(event["settled"] is True)
    if op == "release":
        row["children"].remove(key(event, "id"))
        return "released"
    require(op == "finish" and not row["children"])
    if event["state"] == "failed":
        require(event["reclaimed"] is True)
        del row["thread"]
        row.pop("follows", None)
    else:
        require(event["state"] in ("quiescent", "backpressure", "work remaining", "exhausted"))
        row["follows"] = assignment
    row["state"] = event["state"]
    del row["attempt"], row["assignment"]
    return "settled"


def main(event):
    if event["op"] == "adapters":
        return dict(adapters={
            name: "hold" if name in event["uncertain"] else
            "native" if event["verified"].get(name) is True else "t3"
            for name in ("threads", "status", "interaction")})
    os.umask(0o077)
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], text=True).rstrip("\n")
    folder = Path(common) / "tituskirch-captain"
    folder.mkdir(exist_ok=True)
    require(not folder.is_symlink() and folder.stat().st_uid == os.getuid()
            and not folder.stat().st_mode & 0o077)
    path = folder / "runs.db"
    if path.exists() or path.is_symlink():
        info = path.lstat()
        require(path.is_file() and not path.is_symlink() and info.st_uid == os.getuid()
                and info.st_nlink == 1 and not info.st_mode & 0o077)
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE IF NOT EXISTS runs(task TEXT PRIMARY KEY, data TEXT)")
        db.execute("BEGIN IMMEDIATE")
        task = key(event, "task")
        saved = db.execute("SELECT data FROM runs WHERE task=?", (task,)).fetchone()
        run = json.loads(saved[0]) if saved else {}
        if event["op"] == "status":
            return dict(run, action="status", version=run["version"])
        version = run.get("version", 0)
        if event["version"] != version:
            return dict(run, action="hold", version=version)
        try:
            action = update(run, event)
        except (ValueError, KeyError, TypeError, IndexError):
            return dict(action="hold", version=version)
        run["version"] = version + 1
        db.execute("INSERT OR REPLACE INTO runs VALUES (?,?)", (task, json.dumps(run)))
        return dict(run, action=action)


print(json.dumps(main(json.load(sys.stdin))))
