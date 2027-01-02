# workspace-visit: 2
"""Coordinate private visits without running clients or changing checkouts."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time


def need(ok, reason="invalid evidence"):
    if not ok:
        raise ValueError(reason)


def distinct(pairs):
    result = dict(pairs)
    need(len(result) == len(pairs))
    return result


def pack(obj):
    return json.dumps(obj, sort_keys=True, allow_nan=False, separators=(",", ":")).encode()


def stamp(obj):
    return hashlib.sha256(pack(obj)).hexdigest()


def read(path, guard=False):
    s = path.lstat()
    need(path.is_file() and not path.is_symlink() and s.st_uid == os.geteuid()
         and s.st_mode & 0o777 == 0o600 and s.st_nlink == 1, "check private file")
    data = json.loads(path.read_bytes(), object_pairs_hook=distinct)
    need(isinstance(data, dict) and (guard or data.pop("checksum") == stamp(data)), "check damaged state")
    return data


def save(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        out.write(pack(dict(data, checksum=stamp(data))))
        out.flush()
        os.fsync(out.fileno())
    os.replace(out.name, path)
    os.fsync(lock)


def word(s):
    return isinstance(s, str) and s.isprintable() and bool(s.strip())


def clone(path, row, hosts):
    def git(*args):
        env = dict(PATH=os.environ["PATH"], GIT_OPTIONAL_LOCKS="0", GIT_NO_LAZY_FETCH="1",
                   GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1", GIT_ALLOW_PROTOCOL="")
        return subprocess.check_output(["git", "-c", "core.fsmonitor=false", *args],
            cwd=path, env=env, stderr=subprocess.DEVNULL).decode().splitlines()

    info = git("rev-parse", "--path-format=absolute", "--git-common-dir", "--absolute-git-dir",
               "--show-toplevel", "--is-bare-repository", "--show-superproject-working-tree")
    need(len(info) == 4 and info[0] == info[1] and info[2:] == [str(path), "false"])
    common = Path(info[0])
    need(common.resolve() == common)
    origin, = git("config", "--local", "--get-all", "remote.origin.url")
    need(git("remote", "get-url", "--all", "--", "origin") == [origin])
    slug = row["owner"] + "/" + row["repo"]
    m = re.fullmatch(r"(?:https?|ssh|git\+ssh|ssh\+git)://(?:[^/@\s]+@)?([\w.-]+)(?::(\d+))?/(.+)", origin)
    if not m:
        m = re.fullmatch(r"(?:[^/@:\s]+@)?([\w.-]+)():([^/].*)", origin)
    need(m and isinstance(hosts, list) and m[1].lower() in hosts and
         (not m[2] or 1 <= int(m[2]) <= 65535) and m[3].removesuffix("/").removesuffix(".git") == slug and
         all(re.fullmatch(r"[\w.-]+", part) and part not in (".","..") for part in slug.split("/")))
    ids = [(d.stat().st_dev, d.stat().st_ino) for d in (path, common)]
    return dict(project=(m[1]+"/"+slug).lower(), common=stamp(ids[1]),
                identity=stamp([origin, str(common), *ids]))


def scan(data):
    listing = data["listing"]
    reason = "check the installed Forgemap skill, CLI, configuration and complete list"
    need(isinstance(data["plan"], str), reason)
    providers = [line.split("\t")[2] for line in data["plan"].splitlines()
                 if line.startswith("external\tforgemap\t")]
    cli = shutil.which("forgemap")
    need(cli and len(providers) == 1 and word(data["config"]) and
         listing["complete"] is True and count(listing["status"]) and listing["status"] == 0 and
         isinstance(listing["rows"], list), reason)
    files = [Path(providers[0]), Path(cli).resolve()]
    need(all(f.is_absolute() and f.is_file() for f in files), reason)
    pin = stamp([data["plan"], data["config"], data["hosts"],
                 [(str(f), hashlib.sha256(f.read_bytes()).hexdigest()) for f in files]])
    candidates, excluded = [], []
    for row in listing["rows"]:
        need(isinstance(row, dict) and "localPath" in row and
             all(word(row.get(k)) for k in ("forge", "owner", "repo")), reason)
        repo = row["forge"] + ":" + row["owner"] + "/" + row["repo"]
        name = row["localPath"]
        item = {"repo": repo, "path": name}
        issue = "missing or invalid checkout path"
        try:
            need(word(name))
            path = Path(name)
            if path.is_absolute() and not path.is_relative_to(root):
                continue
            need(str(path) == name and path.resolve() == path and path != Path(root))
            parts = path.relative_to(root).parts
            issue = "temporary checkout or external store"
            need(not any(p in (".git", "tituskirch-skills.tmp") or
                         p.endswith((".worktrees", ".tkstack")) for p in parts))
            issue = "not the verified main clone or origin"
            identity = clone(path, row, data["hosts"][row["forge"]])
            issue = "unknown frozen state"
            tag = data["tags"][name]
            need(count(tag["status"]) and tag["status"] == 0 and tag["path"] == name and type(tag["frozen"]) is bool)
            issue = "unverified checkout role"
            need(tag.get("role", "main") == "main")
            issue = "frozen"
            need(not tag["frozen"])
            candidates.append(dict(item, **identity))
        except (OSError, KeyError, ValueError, TypeError, subprocess.SubprocessError):
            excluded.append(dict(item, reason=issue))
    need(len({c["path"] for c in candidates}) == len(candidates), reason)
    return dict(provider=pin, candidates=candidates, excluded=excluded)


def place(t3):
    need(isinstance(t3, dict) and set(t3) == {"environment", "project"} and all(map(word, t3.values())),
         "name the T3 environment and project")
    return t3


def count(n):
    return type(n) is int and n >= 0


def minimum(*values):
    return min((v for v in values if v is not None), default=None)


def expired(limit, used=None):
    return limit is not None and (now if used is None else used) >= limit


def expiry(start, seconds):
    return None if seconds is None else start + seconds


def budget(p):
    limits = p["limits"]
    need(set(limits) == {"starts", "seconds"})
    need(all(v is None or count(v) for v in (*limits.values(), p.get("deadline"))))


def names(items):
    return isinstance(items, list) and all(map(word, items)) and len(items) == len(set(items))


def client(route):
    need(route["provider"] in ("claude", "codex") and word(route["model"])
         and word(route["effort"]) and route["billing"] in ("subscription", "local", "api", "unknown"))
    paid = route.get("paid")
    # The guard checks account, use and limit against the actual start.
    need(paid is None or (set(paid) == {"id", "provider", "instance", "account", "billing", "uses", "limit", "message"}
         and paid["provider"] == route["provider"]
         and paid["billing"] == ("overage" if route["billing"] == "subscription" else route["billing"])),
         "the approval does not fit this client")


def scope(c):
    actions, merges = c["actions"], c["merges"]
    need(actions and names(actions) and set(actions) <= {
        "review", "implement", "refine", "upkeep", "merge-dev", "probe", "reconcile",
        "publish", "close-accepted", "upkeep-push", "tracker-write"})
    need(names(merges) and bool(merges) == ("merge-dev" in actions))
    if merges:
        need(all(re.fullmatch(r"[1-9][0-9]*", i) for i in merges))
        d = c["delivery"]
        need(d["provider"] == "github" and word(d["target"]) and d["branch"] == "dev"
             and word(d["default"]) and d["default"] != "dev"
             and d["destination"] == c["pre"]["destination"], "check protected destination")
    need(isinstance(c["clients"], list) and c["clients"])
    routes = list(c["clients"])
    if "probe" in actions:
        need(c["pre"]["tracker"] == "linear" and c["probe"]["access"] in ("verified", "denied", "unknown"))
        routes.append(c["probe"]["client"])
    for route in routes:
        client(route)
    p = c["pre"]
    need(count(p["v"]) and p["v"] == 1 and p["repo"] == c["repo"])
    need(count(p["approvals"]))
    budget(p)
    if "targets" in p or "after" in p:
        need(p["targets"] and names(p["targets"]) and names(p["after"]))
    n = p.get("group", 1)
    need(count(n) and (n == 1 or n == 2 and "refine" in actions))
    need(p["used"] == {"starts": 0, "seconds": 0, "upkeep": 0})


def coordinator(path):
    d = Path(path)
    need(str(d.resolve()) == path and d.is_dir())
    return [[s.st_dev, s.st_ino] for s in (d.stat(), (d / ".git").lstat())]


def preview(q, stored):
    inventory = scan(q["source"])
    choices, gaps = [], {}
    need(place(q["t3"]) and (q["until"] is None or count(q["until"]) and q["until"] > now))
    pending = {c["path"]: c for c in inventory["candidates"]}
    for item in q["choices"]:
        need(set(item) <= {"path","selection","actions","pre","merges","clients","delivery",
                           "probe","constraints","reason"} and names(item.get("constraints", [])))
        row = pending.pop(item["path"])
        c = {**item, **row}
        need(c["selection"] in ("include", "skip", "decline"))
        if c["selection"] == "include":
            scope(c)
        p = c.get("pre", {})
        for reason in p.get("blockers") or ([p["reason"]] if p.get("outcome") in ("blocked", "unknown") else []):
            gaps.setdefault(reason, []).append(c["repo"])
        choices.append(c)
    need(not pending and all(names([c[k] for c in choices if c["selection"] == "include"])
                             for k in ("project","repo","common")),
         "choose one main clone per repository")
    prior, last = [], None
    if os.path.lexists(stored):
        old = read(stored)
        need(old["v"] == 1 and old["root"] == root and isinstance(old["choices"], list))
        prior, last = old["choices"], old["last"]
    new, moved = [], []
    missing = list(prior)
    for c in sorted(choices, key=lambda x: not any(y["path"] == x["path"] for y in prior)):
        old = next((y for y in missing if y["path"] == c["path"]), None)
        if old is None:
            old = next((y for y in missing if y["repo"] == c["repo"]), None)
        if old is not None:
            missing.remove(old)
            if any(c[k] != old[k] for k in ("identity", "path", "repo")):
                moved.append(dict(before=old, after=c["path"]))
        else:
            new.append(c["path"])
    changes = dict(new=new, moved=moved, missing=missing)
    overlap, limit = q.get("overlap", False), q.get("slotLimit")
    need(type(overlap) is bool and (limit is None or count(limit)))
    plan = dict(v=4, overlap=overlap, slotLimit=limit, root=root, t3=q["t3"], until=q["until"], choices=choices, **inventory,
                previous=prior, changes=changes, last=last, gaps=gaps)
    if "rehearsal" in q:
        a = q["rehearsal"]
        need(set(a) == {"path","seconds","client"} and count(a["seconds"]) and a["seconds"])
        client(a["client"])
        need(covered(a["client"]) and not any(Path(a["path"]).is_relative_to(c["path"]) for c in choices))
        plan["rehearsal"] = dict(a, identity=coordinator(a["path"]))
    return plan


def ongoing(r):
    return {v["entry"]["repo"]: v for v in r["visits"].values()}


def targets(c):
    p = c.get("pre", {})
    if not p.get("targets"):
        return set()
    return {s.casefold() for s in [c["project"], p["destination"], *p["targets"],
                                    c.get("delivery", {}).get("target", c["project"])] if word(s)}


def occupied(r):
    return sum(1 if v.get("released") else 1 + len(v["entry"].get("first", ())) for v in r["visits"].values())


def capacity(r, q):
    limit = r["slotLimit"]
    if "capacity" in q:
        s = q["capacity"]
        free, start, end = (s[k] for k in ("available", "observedAt", "expiresAt"))
        need(all(map(count, (free, start, end))) and start <= now < end and "retryAt" not in s
             and not any(s.get(k) for k in ("failed", "conflict", "pressure")), "capacity unknown: refresh")
        limit = minimum(free, limit)
    return None if limit is None else limit - occupied(r)


def demand(p):
    if p.get("outcome") not in ("start", "probe"):
        return 0
    if p["next"] == "refine":
        return 1 + p.get("group", 1)
    return 1 + (p["next"] in ("review", "implement"))


def waiting(r, q={}):
    active = ongoing(r)
    room = capacity(r, q)
    overlap = r["snapshot"]["overlap"]
    quiet, pending = set(), set(r.get("parked", {}))
    owners = {c["repo"] for c in r["queue"] if overlap and c["pre"].get("lock")}
    for h in r["history"]:
        p = h["result"]
        if p["outcome"] == "quiet":
            quiet.add(p["repo"])
        if set(p.get("queued", [])) - h.get("landed", {}).keys():
            pending.add(p["repo"])
    busy = [targets(c) for c in r["snapshot"]["choices"]
            if c["repo"] in active.keys() | pending | owners or
            c["selection"] != "include" and c.get("pre", {}).get("lock")]
    waits = {}
    for c in r["queue"]:
        repo, writes = c["repo"], targets(c)
        if repo in active or repo in owners:
            continue
        if set(c["pre"].get("after", [])) - (quiet - pending):
            waits[repo] = "verify prerequisite completion"
        elif overlap and any(not writes or not b or writes & b for b in busy):
            waits[repo] = "reconcile shared destinations and pending deliveries"
        elif (active and "capacity" not in q) or (room is not None and demand(c["pre"]) > room):
            waits[repo] = "capacity: wait for settlement or refresh"
        else:
            continue
        busy.append(writes)
    return waits


def candidate(r, q={}):
    active = ongoing(r)
    if any("receipt" not in v or "first" not in v["entry"] or v.get("stop") or v.get("withdrawn")
           for v in active.values()):
        return
    held = active.keys() | waiting(r, q).keys()
    return next((c for c in r["queue"] if c["repo"] not in held), None)


def next_step(r, q={}):
    if not r.get("ended") and not expired(r["until"]) and r["slotLimit"] != 0:
        if candidate(r, q):
            return "visit"
        if not r["visits"] and r.get("parked") and "rehearsal" in r["snapshot"] and "rehearsal" not in r:
            return "rehearsal"
    if r["visits"]:
        return "reconcile"


def narrow(r, q):
    need(q["operator"] is True)
    if "rehearsal" in q:
        need(q["rehearsal"] is False)
        r.setdefault("rehearsal", dict(outcome="withdrawn"))
        if None in ongoing(r):
            ongoing(r)[None]["withdrawn"] = True
    for k in ("until", "slotLimit"):
        if k in q:
            need(count(q[k]) and q[k] == minimum(q[k], r[k]))
            r[k] = q[k]
    if "repo" not in q:
        need(q.keys() & {"until", "slotLimit", "rehearsal"})
        return
    c, = [c for c in [*r["queue"], *r.get("parked", {}).values()] if c["repo"] == q["repo"]]
    if "constraints" in q:
        need(names(q["constraints"]))
        c["constraints"] = list(dict.fromkeys(c.get("constraints", []) + q["constraints"]))
    old = c["merges"]
    for k in ("actions", "merges", "clients"):
        if k in q:
            # Drop elements without changing the order, in particular the delivery order.
            need(q[k] == [x for x in c[k] if x in q[k]])
            c[k] = q[k]
    if not c["merges"] and "merge-dev" in c["actions"]:
        c["actions"].remove("merge-dev")
    if "merge-dev" not in c["actions"]:
        c["merges"] = []
    v = ongoing(r).get(c["repo"])
    if v and v["entry"]["merges"] and old != c["merges"]:
        v.setdefault("orders", []).append(old)
    limits = c["pre"]["limits"]
    for k, n in q.get("limits", {}).items():
        need(count(n) and n == minimum(n, limits[k]))
        limits[k] = n
    if "started" in c:
        c["deadline"] = minimum(c["deadline"], expiry(c["started"], limits["seconds"]))
    if v:
        e = v["entry"]
        e["deadline"] = c["deadline"]
        e["constraints"] = c.get("constraints", [])
        if e["kind"] == "supervisor":
            e["clients"] = list(filter(covered, c["clients"]))
        if (not c["clients"] or e["turn"] not in c["actions"] or
                (e["kind"] != "probe" and e["client"] not in c["clients"])
                or (e["turn"] != "upkeep" and expired(limits["starts"], e["used"]["starts"]))):
            v["withdrawn"] = True


def covered(route):
    return route["billing"] in ("local", "subscription") or route.get("paid") is not None


def current(r):
    need(not expired(r["until"]) and not r.get("ended"), "authorization ended")


def choice(r, e):
    c, = [c for c in r["queue"] if c["task"] == e["task"]]
    return c


def funded_entry(v, ledger):
    e = v["entry"]
    need(not v.get("withdrawn") and ("receipt" in v or not expired(v["expires"])))
    cost = ledger["used"] - e["used"]["starts"]
    need(ledger["task"] == e["task"] and count(ledger["used"]) and
         (cost == 0 or cost == 1 and e["first"] and "receipt" in v))
    rows = {x["id"]: x for x in ledger["outstanding"]}
    sid = e["supervisor"]
    owner = rows[sid]
    need(owner["stage"] == "aux" and owner["workers"] == [sid] and owner["item"] == "workspace:" + e["task"])
    key = stamp(owner)
    need(v.setdefault("owner", key) == key)
    need(len(ledger["outstanding"]) == len(rows) and (cost or not v.get("transferred")))
    proof = stamp(rows)
    if e["first"] and len(rows) == 1:
        release = ledger["settledVisits"][sid]
        need("receipt" in v and ledger["provisional"] == [] and
             release["id"] == e["first"][0] and release["charged"] is bool(cost))
        need(v.setdefault("released", release) == release)
        v.pop("transferred", None)
        return dict(e, first=[], reservation=proof)
    need(not v.get("released") and len(rows) == 1 + bool(e["first"]))
    need(e.setdefault("reservation", proof) == proof)
    if e["first"]:
        group = rows[e["first"][0]]
        need(group["visit"] == group["drain"] == sid and group["stage"] == e["turn"]
             and group["workers"] == e["first"] and ledger["provisional"] == ([] if cost else [group["id"]])
             and (cost or 0 not in (ledger["remaining"], ledger["stages"][e["turn"]]["remaining"])))
        e.update(item=group["item"], revision=group["revision"])
        if cost:
            v["transferred"] = True
    return e


def entry(r, v, q):
    current(r)
    need(not v.get("stop"))
    e = v["entry"]
    if "first" in e:
        e = funded_entry(v, q["ledger"])
    room = capacity(r, q)
    need(room is None or room >= 0)
    if e["kind"] == "rehearsal":
        need("rehearsal" not in r and coordinator(e["path"]) == e["identity"])
        deadline = minimum(r["until"], e["deadline"])
        need(not expired(deadline))
        return dict(e, deadline=deadline)
    c = choice(r, e)
    limits = c["pre"]["limits"]
    deadline = minimum(c["deadline"], r["until"], expiry(e["started"] - e["used"]["seconds"], limits["seconds"]))
    need(not expired(deadline) and c["clients"] and e["turn"] in c["actions"])
    need(e["turn"] == "upkeep" or not expired(limits["starts"], e["used"]["starts"]))
    clients = list(filter(covered, c["clients"]))
    if e["kind"] == "probe":
        return dict(e, deadline=deadline, limits=limits)
    actions = [a for a in c["actions"] if a in e["actions"]]
    return dict(e, limits=limits, deadline=deadline, clients=clients, constraints=c.get("constraints", []),
                actions=actions, merges=c["merges"] if "merge-dev" in actions else [])


def upkeep_check(c, pre, result, why):
    if (c.get("denied") or "upkeep" not in c["actions"] or pre["sources"].get("upkeep") != 1
            or not any(map(covered, c["clients"]))):
        return False
    c["denied"] = True
    result.update(repo=c["repo"], task=c["task"], outcome="blocked", reason=why,
                  recheck="upkeep", decisions=[why])
    return True


def rehearse(r, q):
    need(next_step(r) == "rehearsal")
    settled(q)
    if "hold" in q:
        need(word(q["hold"]))
        r["rehearsal"] = dict(outcome="blocked", reason=q["hold"])
        return r["rehearsal"]
    a = r["snapshot"]["rehearsal"]
    need(coordinator(a["path"]) == a["identity"])
    need(word(q["launcher"]))
    sid = secrets.token_hex(12)
    ticket = dict(a, repo=None, workspace=r["run"], t3=r["t3"], launcher=q["launcher"],
                       task=secrets.token_hex(12), supervisor=sid, kind="rehearsal", turn="describe", actions=["describe"], clients=[a["client"]], merges=[],
                       started=now, deadline=minimum(r["until"], now + a["seconds"]),
                       limits=dict(starts=1, seconds=a["seconds"]), used=dict(starts=0, seconds=0))
    r["visits"][sid] = dict(entry=ticket)
    return ticket


def begin(r, q):
    current(r)
    need(r["slotLimit"] != 0, "slot limit reached")
    c = candidate(r, q)
    need(c and q["repo"] == c["repo"], "unresolved launch or out of order: check status")
    observed = scan(q["source"])
    need(observed["provider"] == r["provider"], "Forgemap installation or config changed")
    for a in r["visits"].values():
        e = a["entry"]
        peer = choice(r, e)
        thread = q["live"][e["supervisor"]]
        owner = assigned(e, a["receipt"], thread)
        need(thread["activeRunId"] and owner["accepted"] and not any(owner.get(k) for k in ("revoked", "gaveUp", "conflict", "settled"))
             and not expired(e["deadline"])
             and any(all(row[k] == peer[k] for k in row) for row in observed["candidates"]),
             "reconcile peer before dispatch")
    before = p = c["pre"]
    need(q["reconciled"] is True)

    prior = c.pop("hold", [])

    def park(why, outcome="blocked", blockers=None):
        decision = dict(repo=c["repo"], task=c["task"], outcome=outcome, reason=why,
                        pre=p, approvals=p["approvals"], used=before["used"])
        r["history"].append(dict(result=decision))
        r["queue"].remove(c)
        if outcome in ("blocked","unknown") or (r["snapshot"]["overlap"] and p.get("lock")):
            gaps = blockers or [why]
            need(names(gaps) and set(gaps) != set(prior))
            c["deadline"] = minimum(c.get("deadline"), before.get("deadline"), p.get("deadline"))
            if p.get("lock"):
                before["lock"] = p["lock"]
            for k in ("starts","seconds"):
                before["limits"][k] = minimum(before["limits"][k], p["limits"][k])
            r.setdefault("parked", {})[c["repo"]] = dict(c, hold=gaps)
        return decision

    if not any(all(row[k] == c[k] for k in row) for row in observed["candidates"]):
        return park("missing, moved, frozen or replaced repository")
    if "preError" in q:
        need("pre" not in q and word(q["preError"]))
        return park(q["preError"], "unknown")
    p = q["pre"]
    need(p["repo"] == c["repo"] and count(p["v"]) and p["v"] == 1)
    need(p["used"] == before["used"] and word(p["reason"]) and count(p["approvals"]))
    budget(p)
    if any(p.get(k) != before.get(k) for k in ("binding", "destination", "tracker", "targets", "after", "group")):
        return park("verify binding and destination again")
    probe = p["outcome"] == "probe"
    seen = c.get("probeResult", {}).get("status")
    route = c.get("probe", {})
    if probe:
        need(p["tracker"] == "linear" and not seen)
        reason = None
        if c.get("denied") or route.get("access") != "verified" or before.get("trackerDenied"):
            reason = "verify Linear access"
        elif "probe" not in c["actions"] or not covered(route["client"]):
            reason = "verify Linear scope and billing"
        if reason:
            hold = {}
            if upkeep_check(c, p, hold, reason):
                r["history"].append(dict(result=hold))
                return hold
            return park(reason)
    tracking = any(k != "upkeep" for k in p.get("sources", {}))
    if p["tracker"] == "linear" and (seen == "denied" or p.get("trackerDenied") or before.get("trackerDenied")
            or (tracking and route.get("access") != "verified")):
        c["denied"] = True
    denied = c.get("denied") or (before["outcome"] == "probe" and not seen and not probe)
    if denied or seen == "incomplete":
        need(not probe and p["outcome"] != "quiet")
        if p["outcome"] == "start":
            need(p["next"] == "upkeep" or (not denied and p["next"] == "reconcile"))
    if p["outcome"] in ("quiet", "blocked", "limit", "unknown", "skipped"):
        if p["outcome"] == "quiet":
            need(p["sources"] and not p["blockers"] and all(count(v) and v == 0 for v in p["sources"].values()))
        return park(p["reason"], p["outcome"], p.get("blockers"))
    need((probe or p["outcome"] == "start") and p["participates"] is True and word(p["binding"]) and word(p["destination"]))
    need(not p.get("lock"))
    if not c["clients"] or ("probe" if probe else p["next"]) not in c["actions"]:
        return park("action or client outside the remaining scope")
    if probe:
        need(q["client"] == route["client"])
    else:
        need(q["client"] in c["clients"], "client outside confirmation")
    if not covered(q["client"]):
        return park("no confirmed billing coverage")
    need(word(q["launcher"]))
    used = p["used"]
    limits = {k: minimum(p["limits"][k], before["limits"][k]) for k in ("starts", "seconds")}
    start = c.setdefault("started", now)
    deadline = minimum(r["until"], c.get("deadline"), before.get("deadline"), p.get("deadline"),
                       expiry(min(start, now - used["seconds"]), limits["seconds"]))
    if expired(deadline) or (expired(limits["starts"], used["starts"]) and p["next"] != "upkeep"):
        return park("time or start allowance", "limit")
    c.update(deadline=deadline, pre=dict(p, limits=limits))
    # A cleared owner or a different stage can change which visit fits first.
    if r["snapshot"]["overlap"] and (before.get("lock") or "capacity" in q and demand(p) != demand(before)):
        if candidate(r, q) != c:
            return dict(repo=c["repo"], outcome="skipped", reason="fit changed, check status")
    sid = secrets.token_hex(12)
    ticket = dict(repo=p["repo"], t3=r["t3"], constraints=c.get("constraints", []),
                  workspace=r["run"], task=c["task"], path=c["path"], common=c["common"],
                  supervisor=sid, kind="supervisor", launcher=q["launcher"],
                  turn=p["next"], trackerDenied=bool(denied),
                  binding=p["binding"], destination=p["destination"], due=p.get("due"), deadline=deadline,
                  used=used, limits=limits, started=now, actions=c["actions"], client=q["client"],
                  clients=list(filter(covered, c["clients"])), merges=c["merges"], delivery=c.get("delivery"))
    if denied:
        ticket.update(actions=[a for a in c["actions"] if a in ("upkeep","upkeep-push")], merges=[], delivery=None)
    if probe:
        ticket.update(kind="probe", turn="probe", clients=[q["client"]], actions=["probe"], merges=[], delivery=None)
    peers = r["visits"]
    v = dict(entry=ticket)
    room = capacity(r, q)
    need(room is None or demand(p) <= room, "capacity: wait for settlement or refresh")
    if peers or "capacity" in q or "first" in q:
        need(r["snapshot"]["overlap"] and targets(c)
             and q["live"].keys() == peers.keys())
        first = q["first"]
        need(names(first) and len(first) == demand(p) - 1, "check first worker group")
        for h in [*peers.values(), *r["history"]]:
            if "entry" in h:
                past = h["entry"]
                need(set(first).isdisjoint([past["supervisor"], *past.get("first", [])]), "attempt already used")
        ticket["first"] = first
        v["expires"] = q["capacity"]["expiresAt"]
    peers[sid] = v
    return ticket


def assigned(e, receipt, t):
    """The guard's own record decides which start this receipt belongs to."""
    need(re.fullmatch("[0-9a-f]{24}", receipt["assignment"]))
    need(all(map(word, receipt.values())) and t["threadId"] == receipt["thread"] != e["launcher"] and
         t["parentThreadId"] == e["launcher"] and t["relationshipToParent"] == "subagent" and
         t["projectId"] == e["t3"]["project"])
    a = read(vault / (receipt["assignment"] + ".json"), guard=True)
    need(a["id"] == receipt["assignment"] and a["receipt"] == {k: receipt[k] for k in ("task", "run", "thread")} and
         [a[k] for k in ("task", "run", "issue", "attempt", "use", "cwd", "parent")] ==
         [e[k] for k in ("workspace", "task", "task", "supervisor", "kind", "path", "launcher")],
         "the receipt belongs to another start")
    if "first" in e:
        run = a.get("visitRun", receipt["run"])
        if a.get("terminal"):
            run, state = a["terminal"][1]
            need(t["activeRunId"] is None and t["status"] == state)
        need((run == receipt["run"] or a["accepted"]) and t["latestRunId"] == run and
             t["activeRunId"] in (None, run))
    return a


def worker(v, q, first):
    """Match the T3 thread and task with the guard's receipt."""
    t, e, got = q["thread"], v["entry"], q["receipt"] if first else v["receipt"]
    receipt = {k: got[k] for k in ("assignment", "task", "run", "thread")}
    a = assigned(e, receipt, t)
    if first:
        need(v.get("receipt", receipt) == receipt and ("first" not in e or "reservation" in e))
        v["receipt"] = receipt
        return receipt
    s = q["status"]
    need(q["supervisor"] == e["supervisor"] and t["activeRunId"] is None and
         s["taskId"] == receipt["task"] and s["childThreadId"] == receipt["thread"] and
         s["workState"] == "result_available" and s["hasPendingChildRuns"] is False)
    p = q["result"]
    if "first" in e:
        need(a["settled"] and not a.get("conflict") and s["latestTerminalRunId"] == t["latestRunId"] and
             not (s.get("hasPendingQuestion") or s.get("pendingApproval") or t.get("pendingBackgroundTasks")
                  or t.get("waitingForInput") or t.get("pendingRequestCount")))
    # A missing result may settle any end. A reported one needs a completed, accepted run.
    need(p is None or (a["accepted"] and not a["revoked"] and p.pop("assignment") == receipt["assignment"] and
                       s["status"] == s["latestTerminalStatus"] == "completed" and
                       s["latestTerminalRunId"] == t["latestRunId"]),
         "the result contradicts its run or assignment. Settle it with result null")


def settled(q):
    need(q["reconciled"] is True and q["locks"] == q["charges"] == q["workers"] == q.get("commands", []) == [],
         "reconcile supervisor, workers, commands, locks and charges")


def absent(r, v, q):
    e = v["entry"]
    need(not v.get("receipt"))
    settled(q)
    need(q["notStarted"] is True and word(q["absence"]))
    if os.path.lexists(vault):
        for name in os.listdir(vault):
            if re.fullmatch("[0-9a-f]{24}[.]json", name):
                a = read(vault / name, guard=True)
                if (a["task"], a["attempt"]) == (e["workspace"], e["supervisor"]):
                    need(a["settled"] and a["revoked"] and not a["receipt"] and not a.get("conflict")
                         and a["terminal"][-1] == "noStart", "reconcile the guard assignment")
    p = dict(repo=e["repo"], outcome="skipped", reason="verified no start", evidence=[q["absence"]])
    if e["kind"] == "rehearsal":
        r["rehearsal"] = p
        return p
    c = choice(r, e)
    pre = c["pre"]
    active = not r.get("ended") and not expired(minimum(r["until"], c["deadline"]))
    withdrawn = v.get("withdrawn")
    if active and not withdrawn:
        reason = q.get("hold", q["absence"])
        need(word(reason))
        p.update(task=c["task"], used=e["used"], reason=reason)
        if "hold" in q:
            p["outcome"] = "blocked"
        r.setdefault("parked", {})[c["repo"]] = dict(c, hold=[reason])
    if not (active and withdrawn and e["turn"] != "upkeep" and
            upkeep_check(c, pre, p, "scope narrowed before launch")):
        r["queue"].remove(c)
    r["history"].append(dict(entry=e, result=p))
    return p


def enqueue(r, c):
    r["queue"].append(c)
    order = [x["repo"] for x in r["snapshot"]["choices"]]
    r["queue"].sort(key=lambda x: (x.get("round", 0), order.index(x["repo"])))


def settle(r, v, q):
    e = v["entry"]
    worker(v, q, False)
    settled(q)
    # The checked supervisor validates its wire format. Cross-check identity and charges here.
    p = q["result"]
    if e["kind"] == "rehearsal":
        need(p is None or (set(p) == {"evidence"} and word(p["evidence"])))
        r["rehearsal"] = dict(p or {}, outcome="simulated" if p else "unknown",
                             entry=e, receipt=v["receipt"])
        return r["rehearsal"]
    c = choice(r, e)
    r["queue"].remove(c)
    if p is None:
        p = dict(repo=e["repo"], task=e["task"], outcome="unknown", reason="recover missing or invalid result")
        if "first" in e:
            starts = q["ledger"]["used"]
            need(count(starts) and 0 <= starts - e["used"]["starts"] <= bool(e["first"]))
            p["used"] = dict(e["used"], starts=starts, seconds=e["used"]["seconds"] + max(0, now - e["started"]))
        r["history"].append(dict(entry=e, receipt=v["receipt"], result=p))
        return p
    need(all(e[k] == p[k] for k in ("repo", "workspace", "supervisor", "task")))
    if e["kind"] == "probe":
        need(set(p) == {"repo","workspace","supervisor","task","status","evidence"})
        need(p["status"] in ("denied", "complete", "incomplete") and word(p["evidence"]))
        c["probeResult"] = dict(p)
        c["pre"]["used"]["seconds"] += max(0, now - e["started"])
        p.update(outcome="blocked" if p["status"] == "denied" else "checked", reason=p["evidence"])
        if p["status"] != "denied" or "upkeep" in c["actions"]:
            r["queue"].insert(0, c)
        r["history"].append(dict(entry=e, receipt=v["receipt"], result=p))
        return p
    need(count(p["v"]) and p["v"] == 1 and word(p["reason"]) and count(p["approvals"]))
    for key in ("remaining", "active", "unresolved", "accepted", "queued", "merged", "unpublished", "decisions"):
        need(names(p[key]))
    state = p["outcome"]
    need(state in ("quiet", "yield", "limit", "blocked", "cancelled", "skipped", "error"))
    if state == "quiet":
        need(not e["trackerDenied"] and p["complete"] is True and
             not (p["remaining"] or p["decisions"] or p["queued"]))
    delivered = p["merged"] + p["queued"]
    allowed = [m for m in c["merges"] if m in e["merges"]]
    orders = v.get("orders", [])
    prior = q.get("prior")
    if prior is not None:
        ids = prior["issues"]
        need(ids and names(ids) and word(prior["evidence"]) and ids == delivered[:len(ids)])
        # Each narrower list can remove predecessors but never restore one.
        i = 0
        for order in orders:
            for issue in order:
                if i < len(ids) and issue == ids[i]:
                    i += 1
                elif issue not in ids[:i]:
                    break
        need(i == len(ids))
        allowed = ids + [m for m in allowed if m not in ids]
    need(delivered == allowed[:len(delivered)])
    c["merges"] = [m for m in c["merges"] if m not in delivered]
    if not c["merges"] and "merge-dev" in c["actions"]:
        c["actions"].remove("merge-dev")
    need(p["active"] == p["unresolved"] == [] and names(p["evidence"]) and p["evidence"])
    used, old = p["used"], e["used"]
    need(set(used) == set(old) and all(count(n) and n >= old[k] for k, n in used.items()))
    other = "starts" if e["turn"] == "upkeep" else "upkeep"
    need(used[other] == old[other])
    cost = sum(used[k] - old[k] for k in ("upkeep", "starts"))
    need(cost <= 1 and (used["starts"] == old["starts"] or not expired(e["limits"]["starts"], old["starts"])))
    used["seconds"] = max(used["seconds"], old["seconds"] + now - e["started"])
    check_upkeep = state == "limit" and used["starts"] > old["starts"] and "upkeep" in c["actions"]
    if state == "yield" or check_upkeep:
        need(cost and p["remaining"])
        if p["complete"] is True and c.get("probeResult", {}).get("status") != "denied":
            c.pop("probeResult", None)
        c["pre"]["used"] = used
        c["round"] = c.get("round", 0) + 1
        enqueue(r, c)
    r["history"].append(dict(entry=e, receipt=v["receipt"], result=p, prior=prior, orders=orders))
    return p


def landed(r, q):
    # This records a readback. It never restores dispatch or delivery rights.
    h, = [h for h in r["history"] if h.get("entry", {}).get("supervisor") == q["supervisor"]]
    e, issue = h["entry"], q["issue"]
    need(all(q[k] == e[k] for k in ("repo","task","destination")) and
         issue in h["result"]["queued"] and word(q["evidence"]))
    proof = h.setdefault("landed", {}).setdefault(issue, q["evidence"])
    need(proof == q["evidence"])
    return proof


def report(r):
    queued = {c["repo"] for c in r["queue"]}
    active, waits = ongoing(r), waiting(r)
    results, decisions = [], []
    keys = ("accepted", "merged", "queued", "unpublished")
    for choice in r["snapshot"]["choices"]:
        repo = choice["repo"]
        row = dict(repo=repo, path=choice["path"], approvals=choice.get("pre", {}).get("approvals", 0))
        history = [h["result"] for h in r["history"] if h["result"]["repo"] == repo]
        if choice["selection"] == "include":
            row["landed"] = {k:v for h in r["history"] if h["result"]["repo"] == repo
                             for k,v in h.get("landed", {}).items()}
            for h in history:
                if h.get("status") in ("incomplete", "denied"):
                    decisions.append(dict(repo=repo, remedy=h["reason"]))
                for k in ("used","remaining","task","evidence","approvals"):
                    if k in h:
                        row[k] = h[k]
        if choice["selection"] != "include":
            history = []
            row.update(outcome="skipped", reason=choice.get("reason",choice["selection"]))
        elif repo in active:
            row.update(outcome="unresolved", reason="reconcile launch, workers and charges")
        elif repo in waits:
            row.update(outcome="blocked", reason=waits[repo])
        elif repo in queued:
            row.update(outcome="unreached" if not history else "unfinished", reason="no further turn")
        else:
            row.update(history[-1])
            if row["outcome"] == "quiet":
                row["remaining"] = []
        for k in keys:
            row[k] = list(dict.fromkeys(i for h in history for i in h.get(k, [])))
        if row.get("landed"):
            row["merged"] = [i for i in choice["merges"] if i in row["merged"] or i in row["landed"]]
        row["queued"] = [i for i in row["queued"] if i not in row["merged"]]
        if row["queued"] and row["outcome"] == "quiet":
            row.update(outcome="blocked", reason="reconcile pending delivery")
        for h in history:
            for remedy in h.get("decisions", []):
                decisions.append(dict(repo=repo, remedy=remedy))
        if row["outcome"] != "quiet":
            decisions.append(dict(repo=repo, remedy=row["reason"]))
        results.append(row)
    totals = {k: sum(len(row[k]) for row in results) for k in keys}
    totals["approvals"] = sum(row["approvals"] for row in results)
    for row in results:
        k = row["outcome"]
        totals[k] = 1 + totals.get(k, 0)
    rehearsal = r.get("rehearsal")
    if None in active:
        rehearsal = dict(outcome="unresolved")
    return dict(decisions=decisions, totals=totals, repositories=results, rehearsal=rehearsal,
                excluded=r["snapshot"]["excluded"], run=r["run"],
                reason=r.get("ended") or ("expired" if expired(r["until"]) else "active"))


def execute(cmd, q):
    global lock, now, root, vault
    root = str(Path.cwd().resolve())
    if cmd == "scan":
        return scan(q["source"])
    base = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state")
    vault = base / "tituskirch-worker-guard"
    home = base / "tituskirch-skills/workspaces"
    need(home.is_absolute() and home.resolve() == home)
    old = "this run began with an earlier version. Finish it with the previous skill set first"
    if cmd in ("preview", "confirm"):
        if "rehearsal" in q:
            need(not home.is_relative_to(q["rehearsal"]["path"]))
        for row in q["source"]["listing"]["rows"]:
            where = row["localPath"]
            if word(where):
                need(not home.is_relative_to(Path(where).resolve()), "keep state outside all checkouts")
    else:
        need(home.is_dir(), "restore original state")
    for parent in home.parents:
        if parent.exists():
            s = parent.stat()
            need(s.st_uid in (0, os.geteuid()) and (not s.st_mode & 0o022 or s.st_mode & 0o1000),
                 "untrusted state directory")
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    s = home.stat()
    need(s.st_uid == os.geteuid() and s.st_mode & 0o777 == 0o700, "check private directory")
    lock = os.open(home, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    need(os.path.samestat(s, os.fstat(lock)))
    fcntl.flock(lock, fcntl.LOCK_EX)
    now = int(time.time())
    active = home / "active.json"
    if cmd in ("preview", "confirm"):
        stored = home / ("choices-" + stamp(root) + ".json")
        plan = preview(q, stored)
        token = stamp(plan)
        if cmd == "preview":
            return {**plan, "token": token}
        need(q["operator"] is True and token == q["token"] and word(q["authority"]))
        if os.path.lexists(active):
            held = read(active)
            key = held["run"]
            need(read(home / (key + ".json"))["v"] == 4, old)
            age = max(0, now - held["since"])
            raise ValueError(f"owner {key}, age {age}s. After reconciliation use workspace.py unlock in original workspace")
        run = secrets.token_hex(12)
        queue = [{**c, "task": secrets.token_hex(12)} for c in plan["choices"]
                 if c["selection"] == "include"]
        r = dict(v=4, root=root, t3=q["t3"], until=q["until"], slotLimit=plan["slotLimit"], run=run,
                 grant=stamp(q["authority"]), provider=plan["provider"], queue=queue, visits={},
                 snapshot=plan, history=[])
        save(home / (run + ".json"), r)
        save(active, dict(root=stamp(root), run=run, since=now))
        remember = [{k: c[k] for k in ("repo","path","identity","selection")} for c in plan["choices"]]
        save(stored, dict(v=1, root=root, choices=remember, last=run))
        return dict(run=run)
    need(re.fullmatch("[0-9a-f]{24}", q["run"]))
    path = home / (q["run"] + ".json")
    r = read(path)
    need(r["v"] == 4, old)
    need(r["root"] == root and r["run"] == q["run"] and
         r["t3"] == q["t3"] and r["grant"] == stamp(q["authority"]), "run changed")
    if cmd == "report":
        return r.get("final") or report(r)
    if cmd in ("settle", "absent") and q["supervisor"] not in r["visits"]:
        h, = [h for h in r["history"] if h.get("wake") == stamp([cmd, q])]
        return h["result"]
    owner = read(active)
    need(owner["root"] == stamp(root) and q["run"] == owner["run"], "foreign run")
    if cmd in ("finish", "unlock"):
        settled(q)
        need(not r["visits"], "resolve the launch first")
        if cmd == "unlock":
            need(q["operator"] is True)
            r.setdefault("ended", "cancelled")
        need(not next_step(r))
        r.setdefault("ended", "expired" if expired(r["until"]) else "complete")
        r["final"] = report(r)
        save(path, r)
        need(read(active) == owner)
        active.unlink()
        os.fsync(lock)
        return r["final"]
    visits = r["visits"]
    if cmd == "status":
        step = next_step(r, q)
        solo = next(iter(visits.values())) if len(visits) == 1 else {}
        return dict(r, next=step, waiting=waiting(r, q), ready=candidate(r, q)["repo"] if step == "visit" else None,
                    intent=solo.get("entry"), receipt=solo.get("receipt"))
    if cmd in ("entry", "stop", "receipt", "absent", "settle"):
        sid = q.get("supervisor")
        if cmd == "receipt" and sid is None and not r["snapshot"]["overlap"]:
            sid, = visits
        v = visits[sid]
        e = v["entry"]
    if cmd == "entry":
        output = entry(r, v, q)
    elif cmd == "narrow":
        narrow(r, q)
        notify = [s for s, a in visits.items() if q.keys() & {"until", "slotLimit"}
                  or a["entry"]["repo"] == q.get("repo")]
        output = dict(until=r["until"], notify=notify)
    elif cmd == "cancel":
        need(q["reason"] in ("cancelled", "revoked"))
        output = r.setdefault("ended", q["reason"])
    elif cmd == "stop":
        need(v["receipt"] == worker(v, dict(q, receipt=v["receipt"]), True))
        need(q["thread"]["activeRunId"] and not v.get("stop"))
        output = v["stop"] = dict(task=v["receipt"]["task"], observeUntil=now + 300)
    elif cmd == "landed":
        output = landed(r, q)
    elif cmd in ("settle", "absent"):
        wake = stamp([cmd, q])
        output = (settle if cmd == "settle" else absent)(r, v, q)
        if "first" in e:
            ledger = q["ledger"]
            need("commands" in q and (cmd == "absent" or q["exited"] is True) and ledger["task"] == e["task"]
                 and ledger["outstanding"] == [] and ledger["used"] == output.get("used", e["used"])["starts"])
            if v.get("transferred") or v.get("released"):
                charged = v.get("transferred") or v["released"]["charged"]
                need(ledger["used"] == e["used"]["starts"] + charged)
            r["history"][-1]["wake"] = wake
        del visits[sid]
    elif cmd in ("begin", "recheck"):
        if cmd == "recheck":
            settled(q)
            need((r["snapshot"]["overlap"] or not r["queue"] and not visits) and word(q["change"]))
            c = r["parked"].pop(q["repo"])
            if "pre" in q:
                need(names(q["pre"]["evidence"]))
            changes = c.setdefault("changes", [])
            need(q["change"] not in changes)
            changes.append(q["change"])
            enqueue(r, c)
        output = begin(r, q)
    elif cmd == "rehearse":
        output = rehearse(r, q)
    else:
        need(cmd == "receipt")
        output = worker(v, q, True)
    save(path, r)
    return output


if __name__ == "__main__":
    try:
        os.umask(0o077)
        result = execute(sys.argv[1], json.load(sys.stdin, object_pairs_hook=distinct))
        print(json.dumps(result, allow_nan=False, separators=(",", ":")))
    except (ValueError, LookupError, TypeError, AttributeError, OSError, RuntimeError) as exc:
        sys.exit("workspace held: " + (str(exc) if type(exc) is ValueError else "check private inputs and run state"))
