#!/usr/bin/env python3
# workspace-visit: 2
"""Read one checkout or validate one supervisor reply. JSON on stdin."""
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import time

HERE = Path(__file__).parent
IDS = "repo workspace supervisor task".split()
LISTS = "remaining active unresolved decisions evidence accepted merged queued unpublished".split()
STAGES = ("review", "implement", "refine")


def need(ok):
    if not ok:
        raise ValueError()


def distinct(pairs):
    need(len(pairs) == len(dict(pairs)))
    return dict(pairs)


def word(s):
    return isinstance(s, str) and s.isprintable() and s.strip()


def count(n):
    return type(n) is int and 0 <= n < 2**53


def room(used, limit):
    return limit is None or used < limit


def budget(d):
    for key, keys in (("used", {"starts", "seconds", "upkeep"}), ("limits", {"starts", "seconds"})):
        need(set(d[key]) == keys and all(count(n) or key == "limits" and n is None for n in d[key].values()))
    need(d["deadline"] is None or count(d["deadline"]))
    return d["used"], d["limits"]


def check_entry(e):
    need(all(word(e[k]) for k in IDS) and count(e.get("started", 0)))
    return budget(e)


def result(e, r):
    before, limits = check_entry(e)
    # The launcher asks for the assignment. The workspace compares it.
    need(set(r) - {"assignment"} == set(IDS + LISTS + ["v", "outcome", "reason", "approvals", "complete", "used"]))
    need(count(r["v"]) and r["v"] == 1 and all(r[k] == e[k] for k in IDS))
    need(word(r["reason"]) and count(r["approvals"]) and type(r["complete"]) is bool)
    for k in LISTS:
        need(type(r[k]) is list and all(map(word, r[k])) and len(set(r[k])) == len(r[k]))
    need(r["evidence"] and not set(r["merged"]).intersection(r["queued"]))
    used = r["used"]
    need(set(used) == set(before) and all(count(used[k]) and used[k] >= n for k, n in before.items()))
    step = used["upkeep"] - before["upkeep"]
    starts = used["starts"] - before["starts"]
    need(starts + step <= 1 and (not starts or room(before["starts"], limits["starts"])))
    if "turn" in e:
        need(not (starts if e["turn"] == "upkeep" else step))
    if starts or step:
        need(room(before["seconds"], limits["seconds"]) and room(e.get("started", 0), e["deadline"]))
    state = r["outcome"]
    remaining = r["remaining"]
    if state in ("error", "cancelled"):
        return r
    need(not (r["active"] or r["unresolved"]))
    if state == "quiet":
        need(not e.get("trackerDenied") and r["complete"] and not (remaining or r["decisions"] or r["queued"]))
    elif state == "blocked":
        need(remaining and r["decisions"])
    elif state == "limit":
        need(remaining and (not room(time.time(), e["deadline"]) or any(not room(used[k], limits[k]) for k in limits)))
    elif state == "yield":
        need(remaining and (step or starts))
    else:
        need(state == "skipped" and not (starts or step or any(r[k] for k in LISTS[-4:])))
    return r


def run(*argv, codes=(0,)):
    p = subprocess.run(argv, capture_output=True, timeout=30, stdin=subprocess.DEVNULL)
    need(p.returncode in codes)
    return p


def git(*args):
    return run("git", *args).stdout.decode()


def dirty():
    # Status can invoke clean filters even without a checkout. Mask all configured drivers.
    keys = run("git", "config", "-z", "--name-only", "--get-regexp",
               r"^filter\..*\.(clean|process)$", codes=(0, 1)).stdout.decode()
    opts = []
    for key in keys.split("\0")[:-1]:
        need("=" not in key)
        opts.extend(["-c", key + "=", "-c", key.rsplit(".", 1)[0] + ".required=false"])
    return run("git", *opts, "status", "--porcelain", "-z", "-unormal", "--ignore-submodules=dirty").stdout


def seal(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def read(*args):
    return json.loads(run("sh", HERE / "resolve-config.sh", *args).stdout, object_pairs_hook=distinct)


def preflight(d):
    used, limits = budget(d)
    need(re.fullmatch(r"[\w.-]+:[\w.-]+(?:/[\w.-]+)+", d["repo"]))
    blockers, evidence, sources = [], [], {}
    report = dict(v=1, repo=d["repo"], participates=False, destination=None, binding=None,
                  tracker=None, limits=dict(limits), used=used, deadline=d["deadline"], sources=sources,
                  blockers=blockers, evidence=evidence, approvals=0)

    def finish(state, reason, action=None):
        return dict(report, outcome=state, reason=reason, next=action)

    # Ignore ambient Git redirects. Neither the checkout nor an observation picks a tool.
    for key in tuple(os.environ):
        if key.startswith("GIT_"):
            del os.environ[key]
    os.environ.update(GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1", GIT_NO_REPLACE_OBJECTS="1",
                      GIT_ALLOW_PROTOCOL="", GIT_CONFIG_COUNT="2", GIT_CONFIG_KEY_0="core.fsmonitor",
                      GIT_CONFIG_VALUE_0="false", GIT_CONFIG_KEY_1="core.hooksPath", GIT_CONFIG_VALUE_1="/dev/null",
                      GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1", TITUSKIRCH_PROJECT_READ_ONLY="1")
    need(git("rev-parse", "--show-toplevel") == os.getcwd() + "\n")
    tool = os.getenv("TITUSKIRCH_PROJECT_TOOL")
    try:
        if tool:
            plan = run("sh", HERE / "check-dependencies.sh", HERE.parent,
                       "--optional", "update-tituskirch-skills").stdout.decode()
            path = Path(tool).resolve()
            need(Path.cwd() not in path.parents and f"\t{path}\t" in plan)
        head = git("rev-parse", "--verify", "HEAD").strip()
        project = read("--project")
        need(project["mode"] in ("ordinary", "external"))
        # Select one config. Other policies can only refuse or tighten.
        revisions = [head] if project.get("config") else []
        if "governing" in d:
            need(d["governing"] in git("for-each-ref", "--format=%(objectname)", "refs/remotes").splitlines())
            revisions.append(d["governing"])
        docs, holds, caps = [], set(), []
        for flags in [()] + [("--committed-only", "--revision", r) for r in revisions]:
            info = read("--with-provenance", "--check", "launch", "--check", "write", *flags)
            docs.append(info["config"])
            holds.update(info["holds"])
            caps.append(read("--task-limits", *flags))
        need(read("--project") == project and git("rev-parse", "--verify", "HEAD").strip() == head)
    except (ValueError, subprocess.SubprocessError):
        blockers.append("verify installed helpers, project binding and governing config with setup")
        return finish("blocked", blockers[0])
    cfg = docs[0]
    disabled = set()
    malformed = False
    steps = None
    for doc in docs:
        policy = doc.get("superviseRepo", {})
        if policy is False:
            return finish("skipped", "superviseRepo disabled")
        need(set(policy) <= {*STAGES, "maintain", "closeAccepted"} and all(type(v) is bool for v in policy.values()))
        disabled.update(k for k in policy if not policy[k])
        work = doc.get("work", {})
        if work is False:
            disabled.update(STAGES)
        elif work.get("labels", {}).get("awaitingApproval") is False:
            disabled.add("refine")
        m = doc.get("maintainRepo", {})
        schedule = (m or {}).get("schedule", True)
        if m is False or schedule is False:
            disabled.add("maintain")
        elif isinstance(schedule, dict):
            enabled = {k for k in schedule if schedule[k] is True}
            steps = enabled if steps is None else steps & enabled
        elif schedule is not True:
            malformed = True

    def target(doc):
        return (doc.get("work") or {}).get("tracker", (doc.get("issue") or {}).get("tracker"))

    tracker = target(cfg)
    if tracker is None and cfg.get("issue") is not False:
        tracker = d.get("tracker")
    bound = (tracker in ("local", "github", "gitlab", "linear") and d.get("tracker", tracker) == tracker
             and all(target(doc) in (None, tracker) for doc in docs))
    report["tracker"] = tracker if bound else None
    if word(d.get("destination")):
        report["destination"] = seal([d["destination"], git("remote", "-v")])
    else:
        blockers.append("verify destination and account")
    scope = {}
    if d.get("proof", {}).get("targets") is True:
        for key in ("targets", "after"):
            items = d[key]
            need(isinstance(items, list) and all(map(word, items)) and len(items) == len(set(items)))
            scope[key] = items
        need(scope["targets"])
        group = d.get("group", 1)
        need(count(group) and group in (1, 2))
        if group == 2:
            scope["group"] = group
        report.update(scope)
    report["binding"] = seal([project, tracker, docs, sorted(holds), scope])
    evidence.append("private preferences only" if project.get("config") else "check pushed grants separately")
    report["limits"]["starts"] = min((v for v in [limits["starts"], *(c["taskAllowance"] for c in caps)] if v is not None), default=None)
    report["stageCap"] = min((c["work"] for c in caps if c["work"]), default=None)
    stages = [s for s in STAGES if s not in disabled]
    schedule = (cfg.get("maintainRepo") or {}).get("schedule", False)
    upkeep = "maintain" not in disabled and (malformed or bool(schedule) and steps != set())
    if not stages and not upkeep and "maintenance" not in holds:
        return finish("skipped", "no participating source")
    report["participates"] = True
    for key in ("client", "billing", "permissions", "dependencies", "restrictions"):
        if d.get("proof", {}).get(key) is True:
            evidence.append(key)
        else:
            blockers.append("verify " + key)
    if blockers:
        return finish("blocked", blockers[0])
    if dirty():
        return finish("skipped", "reconcile local changes")
    base = Path(git("rev-parse", "--path-format=absolute", "--git-common-dir").rstrip("\n")) / "tituskirch-skills/work"
    for lock in ("supervisor", "tree", *STAGES, "store"):
        path = base / (lock + ".lock")
        try:
            path.lstat()
            need(path.is_dir() and not path.is_symlink())
        except FileNotFoundError:
            if lock != "supervisor":
                continue
        p = run("sh", HERE / "worklock.sh", "judge", lock, codes=(0, 10, 11))
        if p.returncode:
            why = "held" if p.returncode == 10 else "orphaned"
            raw = p.stdout.decode(errors="replace")
            owner = re.findall(r"^run=([\w.:-]+)$", raw, re.M)
            age = re.findall(r"^age=(-?\d+)$", raw, re.M)
            report["lock"] = dict(owner=owner[0] if len(owner) == 1 else "unknown",
                                  age=int(age[-1]) if age else None,
                                  remove="rm -rf -- " + shlex.quote(str(path)) if p.returncode == 11 else None)
            return finish("skipped", f"{lock} {why}, inspect worklock judge {lock}")
        need(p.stdout.strip() == b"free")
    if not room(time.time(), d["deadline"]) or not room(used["seconds"], limits["seconds"]):
        return finish("limit", "time limit")
    denied = bool({"work", "labels"} & holds) or not bound
    probe = stages and tracker == "linear" and not denied
    reads = d.get("sources", {})
    linear = d.get("linear", "preview")
    if any(v == "denied" or isinstance(v, dict) and v.get("status") == "denied" for v in reads.values()):
        linear = "denied"
    full = not room(used["starts"], report["limits"]["starts"])
    preview = False
    if probe:
        if linear == "denied":
            denied = True
        elif full:
            linear = "exhausted"
        elif (linear == "preview" or d.get("confirmed") is not True or
              os.getenv("TITUSKIRCH_SKILLS_UNATTENDED") != "1"):
            preview, stages = True, []
        else:
            need(linear in ("complete", "incomplete"))
    if denied and tracker == "linear":
        report["trackerDenied"] = True
    ready, unknown, capped = [], [], ["Linear"] if probe and linear == "exhausted" else []
    if stages and count(d.get("approvals")):
        report["approvals"] = d["approvals"]
    elif stages and not denied:
        unknown.append("approvals")
    if "review" in stages:
        stages.append("handoffs")
    if stages:
        stages.append("pending")
    for name in stages:
        stage = "review" if name == "handoffs" else name
        value = reads.get(name)
        if denied or stage in holds:
            value = "blocked"
        if value in ("denied", "blocked"):
            blockers.append("resolve " + name + " permission, dependency or binding")
        elif count(value):
            if value:
                ready.append(stage)
        else:
            unknown.append(name)
            n = value.get("count") if isinstance(value, dict) and value.get("status") == "partial" else 0
            value = {"status": "partial", "count": n} if count(n) and n else "unknown"
            if value != "unknown":
                ready.append(stage)
        sources[name] = value
    if probe and not denied and (linear == "incomplete" or unknown):
        unknown.append("Linear")
        ready.append("reconcile")
    if upkeep or "maintenance" in holds:
        status = None if malformed else d.get("schedule")
        if status == 0:
            due = d.get("due")
            if isinstance(due, list) and due and all(map(word, due)) and len(due) == len(set(due)):
                report["due"] = [s for s in due if steps is None or s in steps]
                if not report["due"]:
                    status = 10
            elif steps is not None and (schedule is True or {k for k in schedule if schedule[k] is True} != steps):
                status = None
        if "maintenance" in holds:
            blockers.append("resolve maintenance config")
            sources["upkeep"] = "blocked"
        elif type(status) is int and status in (0, 10):
            sources["upkeep"] = int(status == 0)
            if status == 0:
                ready.append("upkeep")
        else:
            sources["upkeep"] = "unknown"
            unknown.append("upkeep")
    blockers.extend("incomplete " + k + " read" for k in unknown)
    if preview:
        return finish("probe", "after confirmation check Linear read access and work")
    for stage in ("reconcile", *STAGES, "pending", "upkeep"):
        if stage not in ready:
            continue
        if stage != "upkeep" and full:
            capped.append(stage)
            continue
        if stage in STAGES and report["stageCap"] and used["starts"]:
            n = d.get("stageUsed", {}).get(stage)
            if not count(n):
                blockers.append("verify " + stage + " allowance")
                continue
            if n >= report["stageCap"]:
                capped.append(stage)
                continue
        action = "reconcile" if stage == "pending" else stage
        why = "incomplete Linear read" if stage == "reconcile" else "eligible " + stage
        return finish("start", why, action)
    if capped:
        return finish("limit", "start allowance" if full else "work.cap reached for " + ", ".join(capped))
    if blockers:
        return finish("unknown" if unknown else "blocked", blockers[0])
    return finish("quiet", "all participating sources reconciled")


def main():
    _, mode = sys.argv
    d = json.load(sys.stdin, object_pairs_hook=distinct)
    if mode == "preflight":
        return preflight(d)
    e = d["entry"]
    if mode == "result":
        return result(e, d["result"])
    need(mode == "enter" and d["read"]["confirmed"] is True)
    check_entry(e)
    need(e["path"] == os.getcwd() and type(e["actions"]) is list)
    p = preflight(d["read"])
    need(os.getenv("TITUSKIRCH_SKILLS_UNATTENDED") == "1" and p["outcome"] == "start")
    need(all(p[key] == e[key] for key in ("repo", "binding", "destination", "limits", "used")))
    need(e["deadline"] == p["deadline"] and p["next"] in e["actions"] and e.get("due") == p.get("due"))
    need(e.get("turn", p["next"]) == p["next"] and (not p.get("trackerDenied") or e.get("trackerDenied")))
    if "first" in e:
        need(p.get("targets"))
        raw = run("sh", HERE / "work-loop.sh", "task", "status", e["task"], "{}")
        ledger = json.loads(raw.stdout, object_pairs_hook=distinct)
        rows = {r["id"]: r for r in ledger["outstanding"]}
        need(ledger["used"] == e["used"]["starts"] and rows[e["supervisor"]]["workers"] == [e["supervisor"]])
        need(e["reservation"] == hashlib.sha256(json.dumps(rows, sort_keys=True, separators=(",", ":")).encode()).hexdigest())
        if e["first"]:
            row = rows[e["first"][0]]
            need(len(e["first"]) == (p.get("group", 1) if e["turn"] == "refine" else 1))
            need(row["workers"] == e["first"] and row["visit"] == e["supervisor"] and
                 all(row[k] == e[k] for k in ("item", "revision")))
    return e["supervisor"]


if __name__ == "__main__":
    try:
        reply = main()
        print(reply if isinstance(reply, str) else json.dumps(reply, allow_nan=False))
    except (OSError, ValueError, LookupError, TypeError, AttributeError, RecursionError, subprocess.SubprocessError):
        sys.exit("Unknown visit. Reconcile entry, read proofs and task limits.")
