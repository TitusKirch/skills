#!/usr/bin/env python3
# worker-preflight: task-v4
# workspace-visit: 2
"""Clone restrictions and one-time worker assignments. Never grants permission."""
import datetime as dt
import fcntl
import hashlib
import json
import os
import re
import secrets
import shlex
import stat
import subprocess
import sys
import time

THREAD = os.getenv("T3CODE_THREAD_ID")
GUARD = os.path.abspath(__file__)
HERE = os.path.dirname(GUARD)
SCOPES = "TITUSKIRCH_RUNTIME_SCOPES"
BINDINGS = "TITUSKIRCH_RUNTIME_BINDINGS"
FIELDS = ("provider", "model", "issue", "run")
STORE = "tituskirch-worker-guard"
FILE = "rules.json"
DRIVERS = {"codex": ("codex", "reasoningEffort"), "claudeAgent": ("claude", "effort")}
ROLES = {"implement": "implementation", "review": "review", "design": "design"}
PROJECT = ("state", "binding", "tool")
FREE = ("subscription", "local")
SIGN_IN = {"claude": ("claude.ai", "Claude"), "codex": ("chatgpt", "ChatGPT")}
UNSEEN = ("%s uses your %s sign-in. I cannot see whether paid credits are enabled there. If they are, work beyond "
          "the included limit can cost money. Turn them off or set a limit in the account to rule that out.")


def midnight(now):
    tomorrow = dt.datetime.fromtimestamp(now).date() + dt.timedelta(days=1)
    return int(dt.datetime.combine(tomorrow, dt.time()).timestamp())


def require(ok, why=None):
    if not ok:
        if why:
            sys.exit("Hold: " + why + ".")
        raise ValueError()


def distinct(pairs):
    obj = dict(pairs)
    require(len(pairs) == len(obj))
    return obj


def token(s):
    return isinstance(s, str) and s and s.isprintable() and s == s.strip()


def check_tokens(values):
    require(len(values) == 4 and all(map(token, values)))
    require(values[0] in ("-", "codex", "claude") and values[:2] != ["-", "-"])


def load(folder, name):
    f = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    with os.fdopen(f, encoding="utf-8") as src:
        s = os.fstat(f)
        require(stat.S_ISREG(s.st_mode) and s.st_nlink == 1 and
                s.st_uid == os.geteuid() and stat.S_IMODE(s.st_mode) == 0o600)
        return json.load(src, object_pairs_hook=distinct)


def load_rules(folder):
    try:
        data = load(folder, FILE)
    except FileNotFoundError:
        # A dangling link is not absence.
        require(FILE not in os.listdir(folder))
        return []
    require(set(data) == {"v", "rules"} and type(data["v"]) is int and data["v"] == 1)
    rules = data["rules"]
    require(isinstance(rules, list))
    ids = set()
    for rule in rules:
        require(set(rule) == {*FIELDS, "id", "until"})
        key = rule["id"]
        require(re.fullmatch("[0-9a-f]{24}", key) and key not in ids)
        ids.add(key)
        check_tokens([rule[k] for k in FIELDS])
        end = rule["until"]
        require(end is None or (type(end) is int and end > 0))
    return rules


def save(folder, data, name=FILE):
    tmp = ".new-" + secrets.token_hex(12)
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=folder)
    with os.fdopen(fd, "w", encoding="utf-8") as out:
        json.dump(data, out)
        out.flush()
        os.fsync(fd)
    os.replace(tmp, name, src_dir_fd=folder, dst_dir_fd=folder)
    os.fsync(folder)


def apply(common, folder, cmd, args):
    runs, until, catalog, plan = (), None, None, None
    if cmd == "preflight":
        require(args in ([], ["--dry-run"]))
        plan = preflight(common)
        cmd, runs, until, catalog = "check", (plan["root"], plan["task"], plan["attempt"]), plan["until"], plan["catalog"]
        dry, args = args, [plan[k] for k in FIELDS]
    if cmd == "check":
        # Legacy callers skip preflight.
        for path in {__file__, os.path.realpath(__file__)}:
            check_recipe(os.path.join(os.path.dirname(os.path.dirname(path)), "COORDINATION.md"))
    fcntl.flock(folder, fcntl.LOCK_EX)
    now = int(time.time())
    rules = [r for r in load_rules(folder) if r["until"] is None or now < r["until"]]
    if cmd == "status" and not args:
        return {"common": common, "rules": rules, "assignments": outstanding(common)}
    if cmd == "check":
        check_tokens(args)
        require("-" not in args[:2])
        require(until is None or (type(until) is int and now < until))
        for r in rules:
            if r["run"] not in ("-", args[3], *runs) or any(
                    r[k] not in ("-", v) for k, v in zip(FIELDS, args) if k in ("provider", "issue")):
                continue
            require(r["model"] not in ("-", args[1]),
                    "operator restriction applies. Inspect private status")
            # A selector from before T3 could name this very model.
            require(catalog is None or r["model"] in catalog,
                    "a restriction names a model this provider does not list. The operator must record "
                    "it again with its provider and T3 model ID, then revoke " + r["id"])
        return {"restricted": False} if plan is None else assign(plan, dry)
    require(args and args.pop() == "--operator")
    if cmd == "restrict":
        expiry = args.pop()
        end = None if expiry == "-" else midnight(now) if expiry == "today" else int(expiry)
        require(end is None or end > now)
        check_tokens(args)
        rule = dict(zip(FIELDS, args), id=secrets.token_hex(12), until=end)
        save(folder, {"v": 1, "rules": rules + [rule]})
        return rule
    require(cmd == "revoke" and len(args) == 1)
    kept = [r for r in rules if r["id"] != args[0]]
    require(len(kept) == len(rules) - 1)
    save(folder, {"v": 1, "rules": kept})
    return {"revoked": args[0]}


def project_env(values):
    require(type(values) is dict and set(values) == set(PROJECT))
    state, binding, tool = (values[k] for k in PROJECT)
    require(re.fullmatch("[0-9a-f]{32}", binding) and tool.endswith("/templates/project-store.py"))
    owners = (0, os.geteuid())
    for path in (state, tool):
        require(os.path.isabs(path) and path.isprintable() and os.path.realpath(path) == path)
        while path != "/":
            path = os.path.dirname(path)
            s = os.lstat(path)
            require(s.st_uid in owners and (not s.st_mode & 0o022 or s.st_mode & stat.S_ISVTX))
    s = os.lstat(state)
    require(stat.S_ISDIR(s.st_mode) and s.st_uid == os.geteuid() and
            stat.S_IMODE(s.st_mode) == 0o700)
    t = os.lstat(tool)
    require(stat.S_ISREG(t.st_mode) and t.st_nlink == 1 and t.st_uid in owners and
            not t.st_mode & 0o022 and t.st_mode & 0o400 and os.access(tool, os.R_OK))
    return {"TITUSKIRCH_PROJECT_" + k.upper(): values[k] for k in PROJECT}


def covers(scope, value):
    return isinstance(scope, list) and value in scope and "-" not in scope and all(map(token, scope))


def check_recipe(path):
    require(type(path) is str and os.path.isabs(path) and os.path.isfile(path))
    with open(path, "rb") as src:
        prefixes = (b"<!-- worker-preflight:", b"# worker-preflight:")
        marker = next((s for s in src if s.startswith(prefixes)), b"")
        if marker.rstrip(b"\r\n") != b"<!-- worker-preflight: task-v4 -->":
            sys.exit("Hold: incompatible worker recipe.")


def output(*argv, **kw):
    return subprocess.run(argv, check=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          text=True, timeout=60, **kw).stdout.removesuffix("\n")


def git(cwd, *args):
    return output("git", "-C", cwd, *args)


def common_dir(cwd):
    return git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir")


class ExitConflict(SystemExit):
    pass


def read_thread(key):
    require(token(key), "no T3 Code thread. Start the task in T3 Code")
    try:
        t = json.loads(output("t3", "thread", "show", key, "--json", "--messages", "1"))["thread"]
    except (OSError, ValueError, LookupError, subprocess.SubprocessError):
        sys.exit("Hold: T3 Code cannot show this thread.")
    require(t["threadId"] == key)
    return t


def idle(t, recovery):
    ends = ("completed", "cancelled", "interrupted", "failed") if recovery else ("completed",)
    tasks = t.get("pendingBackgroundTasks", [])
    status, active = t.get("status"), t.get("activeRunId", "")
    if (token(active) or token(status) and status not in ends or
            t.get("pendingRequestCount") or isinstance(tasks, list) and tasks):
        raise ExitConflict("Hold: the previous child is no longer idle.")
    return token(status) and isinstance(tasks, list) and active is None


def thread(key, settled=False, recovery=False):
    t = read_thread(key)
    require(token(t["runtimeMode"]))
    if settled or (recovery and t["activeRunId"] is None):
        require(idle(t, recovery))
    else:
        require(token(t["activeRunId"]), "T3 Code shows no active run for this thread")
    return t


def project_check(cwd, project, mode, runtime=None, visit=None):
    env = {k: v for k, v in os.environ.items() if k != BINDINGS and not k.startswith("TITUSKIRCH_PROJECT_")}
    if project:
        env.update(project_env(project))
    env[SCOPES], expected = (os.getenv(SCOPES, ""), None) if runtime is None else runtime
    try:
        env[BINDINGS] = output("sh", HERE + "/check-dependencies.sh", os.path.dirname(HERE), cwd=cwd, env=env)
    except subprocess.CalledProcessError:
        sys.exit(f"Hold: check tituskirch-skills-core and set {SCOPES} to its registry root.")
    require(env[BINDINGS] and (expected is None or env[BINDINGS] == expected), "worker provider changed")
    found = json.loads(output("sh", HERE + "/resolve-config.sh", "--project", cwd=cwd, env=env))
    if project:
        store = json.loads(output("python3", "-I", project["tool"], "resolve", cwd=cwd, env=env,
                                  input='{"worker":true}'))
        require(mode in ("external", "ordinary") and all(
            (f.get("mode"), f.get("state"), f.get("id")) == (mode, project["state"], project["binding"])
            for f in (found, store)), "the private project binding differs")
    else:
        require(found == {"mode": "ordinary"}, "the private project binding is missing")
    if visit and "reservation" in visit:
        ledger = json.loads(output("sh", HERE + "/work-loop.sh", "task", "status", visit["task"], "{}",
                                   cwd=visit["path"], env=env))
        require(seal({r["id"]: r for r in ledger["outstanding"]}) == visit["reservation"] and
                ("--dry-run" in sys.argv or not ledger["provisional"] or THREAD == visit["launcher"]),
                "reconcile the workspace reservation")
    return env[SCOPES], env[BINDINGS]


def tree(cwd):
    """HEAD and dirty paths with content hashes."""
    dirty = {}
    for row in git(cwd, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all").split("\0"):
        if row:
            path = os.path.join(cwd, row[3:])
            digest = hashlib.sha256(subprocess.check_output(
                ["git", "-C", cwd, "--literal-pathspecs", "ls-files", "--stage", "-z", "--", row[3:]]))
            if os.path.islink(path):
                digest.update(os.fsencode(os.readlink(path)))
            elif os.path.isfile(path):
                digest.update(b"%o" % os.lstat(path).st_mode)
                with open(path, "rb") as src:
                    for block in iter(lambda: src.read(1 << 20), b""):
                        digest.update(block)
            dirty[row[3:]] = row[:2] + digest.hexdigest()
    return {"head": git(cwd, "rev-parse", "HEAD"), "dirty": dirty}


def place(cwd, common):
    """Physical identity. A path alone also fits a replacement."""
    paths = (cwd, common, git(cwd, "rev-parse", "--absolute-git-dir")) if common else (cwd,)
    return [[s.st_dev, s.st_ino] for s in map(os.stat, paths)]


def worktrees(cwd):
    return [s[9:] for s in git(cwd, "worktree", "list", "--porcelain", "-z").split("\0")
            if s.startswith("worktree ")]


def settled_place(a):
    cwd, common = a["cwd"], None if a["scratch"] else a["common"]
    require(os.path.realpath(cwd) == cwd and os.path.isdir(cwd) and
            place(cwd, common) == a["place"] and (not common or common_dir(cwd) == common), "the checkout moved")
    contained(cwd, a["scratch"])


def billed(p, provider, own):
    """Approval can be for nested workers only."""
    s, paid, route = p["signIn"], p["paid"], p["billing"]
    require(set(s) == {"login", "account", "overrides", "overage"} and token(s["login"]) and token(s["account"]) and
            isinstance(s["overrides"], list) and s["overage"] in ("on", "unseen"))
    if route in FREE:
        require(not s["overrides"] and s["login"] == (route if route == "local" else SIGN_IN[provider][0]),
                "this is no plain subscription sign-in. Treat it as api or unknown")
        route = "overage" if s["overage"] == "on" else route
    require(route in (*FREE, "overage", "api", "unknown"))
    if paid is not None:
        limit = paid["limit"]
        require(set(paid) == {"id", "provider", "instance", "account", "billing", "uses", "limit", "message"} and
                all(token(paid[k]) for k in set(paid) - {"uses", "limit"}) and covers(paid["uses"], paid["uses"][0]) and
                (limit in ("provider", "none") or
                 set(limit) == {"starts"} and type(limit["starts"]) is int and limit["starts"] > 0))
    require(own is None or paid in (None, own["paid"]), "a worker cannot add or change an approval")
    require(route in FREE or paid and covers(paid["uses"], p["use"]) and
            [paid[k] for k in ("provider", "instance", "account", "billing")] ==
            [provider, p["instance"], s["account"], route],
            "this route can cost money. The operator must approve this account, use and limit once for the run")
    return route


def seal(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def confirmed(p, me, common, own):
    a = own or p
    run, sid = a["task"], a["attempt"]
    if not re.fullmatch("[0-9a-f]{24}", run):
        return False
    try:
        folder = os.open(os.path.join(state(), "tituskirch-skills/workspaces"), os.O_DIRECTORY | os.O_NOFOLLOW)
        # Keep the run stable through assignment publication.
        fcntl.flock(folder, fcntl.LOCK_SH)
        r = load(folder, run + ".json")
        active = load(folder, "active.json")
    except FileNotFoundError:
        return False
    if any(x.pop("checksum") != seal(x) for x in (r, active)):
        return False
    v = r.get("visits", {}).get(sid)
    if (r["v"] != 4 or not v or v.get("stop") or v.get("withdrawn") or v.get("released") or r.get("ended") or r["slotLimit"] == 0 or
            run != r["run"] or run != active["run"] or me["projectId"] != r["t3"]["project"]):
        return False
    e = v["entry"]
    used = sum(1 if w.get("released") else 1 + len(w["entry"].get("first", ())) for w in r["visits"].values())
    if r["slotLimit"] is not None and used > r["slotLimit"]:
        return False
    if "common" in e:
        s = os.stat(common)
        if e["common"] != seal([s.st_dev, s.st_ino]):
            return False
    if "describe-only" in e.get("constraints", []) and (own or not p.get("readOnly")):
        return False
    choices = e["clients"] if own else [e["client"]]
    if not any(c["provider"] == DRIVERS[p["driver"]][0] and
               all(p[k] == c[k] for k in ("model", "effort", "billing")) for c in choices):
        return False
    if p["paid"] and not any(c.get("paid") == p["paid"] for c in e["clients"]):
        return False
    dry = "--dry-run" in sys.argv
    until = p["authorization"]["until"]
    if own:
        if v["receipt"]["assignment"] != own["id"] or p["task"] not in (run, e["task"]):
            return False
        if "first" in e and not (p["task"] == e["task"] and p["run"] == sid and
                                 p["attempt"] in e["first"] and p["issue"] == e["item"]
                                 and p["use"] == e["turn"] and (p["use"] != "review" or p["reviewed"] == e["revision"])
                                 and (dry or v.get("transferred"))):
            return False
    elif "first" in e and not dry and ("reservation" not in e or time.time() >= v["expires"]):
        return False
    return (e["task"] == a["run"] == a["issue"] and e["workspace"] == run and
            [e[k] for k in ("supervisor", "kind", "path", "launcher")] ==
            [sid, a["use"], a["cwd"] if own else p["checkout"], a["parent"] if own else THREAD] and
            all(t is None or until is not None and time.time() < until <= t for t in (r["until"], e["deadline"]))
            and (e if "first" in e else True))


def set_up(p, common, me, own):
    if own and own["use"] == "supervisor" and re.fullmatch("[0-9a-f]{24}", own["task"]):
        return common == own["common"] and confirmed(p, me, common, own)
    if p["skill"] == "supervise-repo" and p["use"] in ("supervisor", "rehearsal", "probe"):
        return confirmed(p, me, common, None)
    setup = p.get("setup")
    if setup is not None and setup == dict(run=p["task"], clone=common, message=setup["message"]) and token(
            setup["message"]):
        return True
    home = None
    if own:
        home = own["common"]
    elif me["createdBy"] == "user" and me["creationSource"] in ("web", "mobile"):
        try:
            home = common_dir(p["launch"])
        except subprocess.CalledProcessError:
            pass
    return home == common


def preflight(common):
    p = json.load(sys.stdin, object_pairs_hook=distinct)
    callers = p["callers"]
    require(type(callers) is list and callers)
    for path in callers:
        check_recipe(path)
    task, issue, run, attempt, use = (p[k] for k in ("task", "issue", "run", "attempt", "use"))
    require(attempt not in (task, run))
    require(all(token(s) and s != "-" for s in (task, issue, run, attempt, use)))
    a = p["authorization"]
    require(set(a) == {"run", "issues", "uses", "current", "until"})
    require(a["current"] is True and a["run"] == task)
    require(a["issues"] == "backlog" or covers(a["issues"], issue))
    require(covers(a["uses"], use))
    require(p["driver"] in DRIVERS, "unknown T3 provider driver")
    provider = DRIVERS[p["driver"]][0]
    instance, model, effort = p["instance"], p["model"], p["effort"]
    require(token(instance) and token(effort) and all(p[k] is True for k in ("capability", "effortSupported")))
    require(covers(p["catalog"], model), "T3 Code does not offer this model")
    if use == "review":
        require(not p.get("follows"), "review needs a fresh worker")
        require(p["fresh"] is True and p["readOnly"] is True and p["independent"] is True)
        require(p["reviewed"] is None or re.fullmatch("[0-9a-f]{40}([0-9a-f]{24})?", p["reviewed"]))
    private = p.get("private", False)
    require(type(private) is bool and (not private or (p["storedOutput"] is True and "prompt" not in p)),
            "T3 Code would store private task text or output")
    cwd, launch = p["checkout"], p["launch"]
    for path in (cwd, launch):
        require(os.path.isabs(path) and os.path.realpath(path) == path and os.path.isdir(path))
    scratch = p.get("scratch")
    if scratch is None:
        require(common_dir(cwd) == common, "the checkout belongs to another clone")
    contained(cwd, scratch)
    require("TITUSKIRCH_SKILLS_PROFILE" not in os.environ)
    me = thread(THREAD)
    signal = os.getenv("TITUSKIRCH_SKILLS_UNATTENDED", "0")
    require(signal in ("0", "1"))
    own = None
    if me["relationshipToParent"] == "subagent":
        require("TITUSKIRCH_SKILLS_UNATTENDED" in os.environ, "attendance is unset")
        own = live(os.getenv("TITUSKIRCH_ASSIGNMENT", ""))
        require(own["nested"], "this worker may not start others")
        if own["use"] == "watch":
            require(own["task"] == task and own["common"] == common, "watcher task or clone changed")
    require(provider != "codex" or me["runtimeMode"] != "approval-required",
            "Codex waits for approvals in this permission mode. Start the run in another one")
    billing = billed(p, provider, own)
    setup = set_up(p, common, me, own)
    require(setup, "T3 Code does not show that the operator set this clone up for the run. "
            "Ask once for the run and pass the answer as setup")
    project = p.get("project")
    mode = p.get("projectMode", "external")
    require(not project or private or mode == "ordinary")
    visit = setup if isinstance(setup, dict) else {}
    runtime = project_check(cwd, project, mode, visit=visit)
    require(re.fullmatch("[a-z][a-z0-9-]*", p["skill"]))
    if not private:
        p["prompt"] = p["prompt"].strip()
        require(token(p["prompt"].replace("\n", " ")), "the prompt is empty or has control characters")
    writer = use == "implement" or p.get("writes", False)
    require(type(writer) is bool and not (writer and use == "review"))
    trees = None
    head = None if scratch else git(cwd, "rev-parse", "HEAD")
    # T3 prepares nested worktrees from the shared supervisor's inherited checkout.
    supervisor = bool(visit) and use == visit["kind"]
    require(not supervisor or not (writer or p.get("follows")))
    if writer or supervisor and visit["turn"] == "implement":
        proof = p.get("worktree") or {}
        source = me.get("worktreePath") or launch
        require(scratch is None and proof.get("supported") is True and token(me["projectId"]) and
                proof.get("projectId") == me["projectId"] and
                (not supervisor or source in worktrees(cwd)) and common_dir(source) == common,
                "verify T3 worktree support and project")
        base = head if p.get("follows") else git(source, "rev-parse", "HEAD")
        require(proof.get("base") == base, "T3 worktree base differs")
        if use == "maintenance":
            require(cwd not in (launch, source) and cwd in worktrees(source) and
                    re.fullmatch(r"tituskirch-skills/work/maintain-[1-9]\d*(\.major\.\w+)?",
                                 os.path.relpath(cwd, common)), "verify the maintenance worktree")
        elif writer and not p.get("follows"):
            trees, head = worktrees(source), base
    return dict(
        {k: p.get(k) for k in ("skill prompt input reviewed phase ref follows driver instance model effort "
                               "issue run task attempt use catalog launch scratch project paid").split()},
        provider=provider, until=a["until"], parent=me["threadId"], mode=me["runtimeMode"],
        common=common, cwd=cwd, place=place(cwd, None if scratch else common), private=private,
        root=own["root"] if own else task, billing=billing, projectMode=mode, runtime=runtime,
        unattended=signal, nested=p.get("nested") is True,
        tree=tree(cwd) if use == "review" and not p.get("treeHeld") else None,
        watcher=own["id"] if own and own["use"] == "watch" else None,
        head=head, trees=trees, writer=writer, projectId=me["projectId"], funded=supervisor)


def contained(cwd, scratch):
    if scratch is not None:
        require(os.path.realpath(scratch) == scratch and os.path.commonpath([cwd, scratch]) == scratch)
        require(all(os.lstat(d).st_uid == os.geteuid() for d in (cwd, scratch)))


def state():
    base = os.getenv("XDG_STATE_HOME") or os.path.join(os.environ["HOME"], ".local/state")
    require(os.path.isabs(base))
    return base


def vault(lock=None):
    path = os.path.join(state(), STORE)
    os.makedirs(path, 0o700, exist_ok=True)
    folder = os.open(path, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
    s = os.fstat(folder)
    require(s.st_uid == os.geteuid() and stat.S_IMODE(s.st_mode) == 0o700)
    if lock:
        fcntl.flock(folder, lock)
    return folder


def recall(folder, key):
    require(re.fullmatch("[0-9a-f]{24}", key), "no assignment")
    try:
        return load(folder, key + ".json")
    except FileNotFoundError:
        sys.exit("Hold: unknown assignment.")


def records(folder):
    return [load(folder, n) for n in os.listdir(folder) if re.fullmatch("[0-9a-f]{24}[.]json", n)]


def outstanding(common):
    return [{k: a.get(k) for k in ("id", "task", "parent", "watcher", "projectId", "cwd", "head", "reviewed", "issue",
                                   "use", "run", "attempt", "created", "receipt", "accepted", "revoked", "gaveUp", "conflict")}
            for a in records(vault()) if a["common"] == common and not a["settled"]]


def exclusive(a, folder):
    if a["writer"]:
        require(not any(b["cwd"] == a["cwd"] and b["id"] != a.get("id") and not b["settled"]
                        and (b["trees"] is None or b["receipt"]) for b in records(folder)),
                "another assignment owns the worktree")


def assign(plan, dry):
    folder = vault(fcntl.LOCK_EX)
    active = outstanding(plan["common"])
    require(not any(a["issue"] == plan["issue"] and (a["receipt"] is None or a["revoked"] or a["gaveUp"])
                    for a in active), "an earlier launch for this item is unresolved")
    if plan["trees"] is None:
        exclusive(plan, folder)
    key, before = secrets.token_hex(12), None
    if not plan["follows"]:
        # Attempts name lock owners.
        require(not any(all(a[k] == plan[k] for k in ("common", "issue", "attempt")) for a in records(folder)),
                "this attempt was already started. A retry needs a fresh attempt ID")
    else:
        before = recall(folder, plan["follows"])
        require(not any(a["follows"] == plan["follows"] and (a["accepted"] or not a["settled"])
                        for a in records(folder)), "the earlier phase already has a successor")
        same = ("common", "task", "issue", "use", "skill", "private", "project", "place", "cwd",
                "driver", "instance", "model", "effort", "mode", "parent", "writer", "projectId")
        require(before["accepted"] and before["settled"] and not before["revoked"] and
                all(before[k] == plan[k] for k in same), "the earlier phase does not match or has not settled")
        verify_child(before, settled=True)
    paid = plan["paid"]
    if paid:
        same = [a for a in records(folder) if a.get("paid") and a["paid"]["id"] == paid["id"]]
        require(all(a["paid"] == paid and a["root"] == plan["root"] for a in same),
                "this approval belongs to another run or was changed")
        require(plan["billing"] in FREE or isinstance(paid["limit"], str) or
                sum(a["billing"] not in FREE for a in same) < paid["limit"]["starts"], "all approved starts are used")
    if dry:
        return {"restricted": False, **({"disclose": UNSEEN % (plan["provider"].title(), SIGN_IN[plan["provider"]][1])}
                                        if plan["billing"] == "subscription" else {})}
    a = dict(plan, id=key, v=1, created=int(time.time()), receipt=None, accepted=None, revoked=None,
             settled=None, gaveUp=None, result=None, thread=before and before["receipt"]["thread"])
    save(folder, a, key + ".json")
    call = "python3 -I " + (shlex.quote(GUARD) if not a["private"] else
                            "<templates/worker-guard.py of the installed " + a["skill"] + " or implement-issue skill>")
    text = [
        "The operator authorized this %s work%s." % (a["use"], "" if a["private"] else " on " + a["issue"]),
        "First run `%s accept %s` in the foreground. It can take a few minutes. If it fails, write nothing, "
        "start nothing and report its message." % (call, key),
        'Then begin every shell call with `enter=$(%s enter %s) && eval "$enter" || exit 1`. '
        "Use absolute paths for file edits." % (call, key),
        "Read the agent instructions of the checkout it enters. They win for work there.",
        "End your turn only with the final result or while your own T3 children still run. "
        "That result is one object in a fenced `json` block with `\"assignment\": \"%s\"` in it. "
        "Write nothing after the block." % key,
        "You may start your own workers with delegate_task." if a["nested"] else "Start no workers.",
        "Worker run id: " + a["attempt"],
    ] + (["You own this item. Take its lock with this run id."]
         if a["use"] in ("implement", "review", "refine", "triage") and not a["phase"] else []) + [
        "Use the `%s` skill." % a["skill"] + (
            " Read your input with `%s input %s`. Store the full result with `%s result %s` on stdin and "
            'end with only `{"assignment": "%s"}` in a json block.' % (call, key, call, key, key)
            if a["private"] else ""),
    ] + ([] if a["private"] else [a["prompt"]])
    text = "\n".join(text)
    if a["thread"]:
        return {"assignment": key, "tool": "t3_thread_send", "arguments": {
            "threadId": a["thread"], "mode": "queue", "clientRequestId": "w-" + key, "message": text}}
    return {"assignment": key, "tool": "delegate_task", "arguments": {
        "title": a["use"] + " " + (key[:8] if a["private"] else a["issue"]),
        "role": ROLES.get(a["use"], "general"), "mode": "async", "isolation": "worktree" if a["trees"] is not None else "shared",
        "clientRequestId": "w-" + key, "task": text, "target": {
            "providerInstanceId": a["instance"], "model": a["model"],
            "options": {DRIVERS[a["driver"]][1]: a["effort"]}}}}


def usable(folder, key):
    a = recall(folder, key)
    require(not a["revoked"] and not a["settled"], "this assignment was revoked or is finished")
    return a


def access(a, folder):
    require(a["until"] is None or time.time() < a["until"], "assignment expired")
    exclusive(a, folder)


def live(key):
    folder = vault(fcntl.LOCK_SH)
    a = usable(folder, key)
    require(a["accepted"] and a["receipt"]["thread"] == THREAD,
            "this thread did not accept the assignment")
    access(a, folder)
    t = thread(THREAD)
    check_context(a, t)
    if a.get("funded") and t["activeRunId"] != a.get("visitRun", a["receipt"]["run"]):
        # A nested completion can wake this same assignment on a later run.
        fcntl.flock(folder, fcntl.LOCK_EX)
        require(a == usable(folder, key) and t["latestRunId"] == t["activeRunId"])
        a["visitRun"] = t["activeRunId"]
        save(folder, a, key + ".json")
    os.close(folder)
    return a


def check_owner(a, t):
    owner = {"projectId": a["projectId"], "parentThreadId": a["parent"], "relationshipToParent": "subagent"}
    if any(token(t.get(k)) and t[k] != v for k, v in owner.items()):
        raise ExitConflict("Hold: another parent or project.")
    require(all(token(t.get(k)) for k in owner), "cannot exclude another parent or project")


def check_context(a, t):
    cwd = a["cwd"]
    isolated = a["writer"] and a["use"] != "maintenance"
    path = t.get("worktreePath")
    known = isinstance(path, str) and os.path.isabs(path)
    if isolated and known and path != cwd:
        raise ExitConflict("Hold: T3 worktree changed.")
    check_owner(a, t)
    settled_place(a)
    if isolated:
        require(known, "missing T3 worktree")
        require(cwd in worktrees(cwd), "T3 worktree changed")
    elif a["writer"]:
        require(cwd in worktrees(cwd) and git(cwd, "rev-parse", "HEAD") == a["head"],
                "maintenance worktree changed")


def verify_child(a, settled=False):
    receipt = a["receipt"]
    t = thread(receipt["thread"] if settled else THREAD, settled)
    require(settled or (t["threadId"] == receipt["thread"] and t["activeRunId"] == receipt["run"]),
            "the assignment belongs to another thread or run")
    check_context(a, t)
    require(settled or not a["writer"] or a["use"] == "maintenance" or os.getcwd() == a["cwd"], "wrong T3 worktree")
    chosen = json.loads(output("t3", "thread", "configure", t["threadId"], "--json"))
    options = {o["id"]: o["value"] for o in chosen.get("options", [])}
    require(t["providerInstanceId"] == chosen["instanceId"] == a["instance"] and
            t["model"] == chosen["model"] == a["model"] and
            options.get(DRIVERS[a["driver"]][1]) == a["effort"] and t["runtimeMode"] == a["mode"],
            "provider, model, effort or permission mode differs")
    require(settled or a["scratch"] or git(a["cwd"], "rev-parse", "HEAD") == a["head"], "the checkout changed")
    project_check(a["cwd"], a["project"], a["projectMode"], a["runtime"])


def accept(key, wait=240):
    folder, end = vault(), time.monotonic() + float(wait)
    a = recall(folder, key)
    while a["receipt"] is None and not a["revoked"] and time.monotonic() < end:
        time.sleep(1)
        a = recall(folder, key)
    checked = a["receipt"]
    if checked and not a["revoked"] and not a["gaveUp"]:
        verify_child(a)
    fcntl.flock(folder, fcntl.LOCK_EX)
    a = usable(folder, key)
    require(not a["accepted"], "this assignment was already accepted")
    require(not a["gaveUp"], "this worker gave up before. Only a fresh start can continue")
    if not checked or checked != a["receipt"]:
        t = thread(THREAD)
        a["gaveUp"] = {"thread": t["threadId"], "run": t["activeRunId"]}
        save(folder, a, key + ".json")
        sys.exit("Hold: no launch receipt arrived.")
    access(a, folder)
    a["accepted"] = int(time.time())
    save(folder, a, key + ".json")
    return {"accepted": key} if a["private"] else {
        "accepted": key, **{k: a[k] for k in ("issue", "use", "run", "attempt", "cwd", "head", "reviewed")}}


def update(key, change):
    folder = vault(fcntl.LOCK_EX)
    a = recall(folder, key)
    try:
        change(a, folder)
    except ExitConflict as error:
        if a["settled"]:
            conflict(a, folder, str(error))
        raise
    save(folder, a, key + ".json")


def prepared(a, t, cwd):
    require(git(cwd, "rev-parse", "HEAD") == a["head"] and token(t["branch"]) and
            git(cwd, "branch", "--show-current") == t["branch"] and
            not git(cwd, "--no-optional-locks", "status", "--porcelain", "-uall"),
            "verify the prepared T3 worktree and base")
    with open(os.path.join(git(cwd, "rev-parse", "--absolute-git-dir"), "gitdir")) as link:
        require(link.read().rstrip("\n") == os.path.join(cwd, ".git"), "worktree registration differs")


def exited(a):
    r = a["receipt"]
    t = read_thread(r["thread"])
    # Missing proof or cleanup cannot mask a known contradiction.
    run, status = t.get("latestRunId"), t.get("status")
    old_run, old_status = a["terminal"][1] if a.get("terminal") else (run, status)
    if (token(run) and (run != old_run or not a["accepted"] and run != r["run"]) or
            token(status) and status != old_status):
        raise ExitConflict("Hold: exit differs.")
    complete = idle(t, recovery=True)
    check_context(a, t)
    require(complete and token(t["runtimeMode"]) and token(run))
    if not a["accepted"] and a["trees"] is not None:
        prepared(a, t, a["cwd"])
    return [run, status]


def coordinator(a, folder):
    require(not a.get("conflict"), "unresolved conflict")
    w = recall(folder, a["watcher"]) if a.get("watcher") else None
    if not w or not w["revoked"]:
        require(a["parent"] == THREAD, "only the coordinator parent may record or settle")
        return
    require(w["parent"] == THREAD and w["receipt"]["thread"] == a["parent"] and
            w["task"] == a["task"] and w["common"] == a["common"] == common_dir(".") and
            w["projectId"] == thread(THREAD)["projectId"] and a["revoked"])
    w["exit"] = exited(w)
    return w


def conflict(a, folder, report):
    a.update(settled=None, revoked=a["revoked"] or int(time.time()), conflict=report)
    save(folder, a, a["id"] + ".json")
    sys.exit("Hold: conflicting launch or exit evidence. Reconcile this assignment.")


def receipt(a, folder):
    r = json.load(sys.stdin, object_pairs_hook=distinct)
    got = {"task": r["taskId"], "run": r["childRunId"] if "childRunId" in r else r["runId"],
           "thread": r["childThreadId"] if "childThreadId" in r else r["threadId"]}
    require(all(map(token, got.values())))
    require(a["thread"] in (None, got["thread"]) and got["thread"] != a["parent"])
    coordinator(a, folder)
    if a["settled"] and got != a["receipt"]:
        conflict(a, folder, got)
    require(a["receipt"] in (None, got))
    require(not any(got[k] == b["receipt"][k] for b in records(folder) if b["id"] != a["id"] and b["receipt"]
                    for k in ("task", "run")), "this receipt belongs to another assignment")
    late = bool(a["revoked"] or a["gaveUp"])
    require(not a["gaveUp"] or all(got[k] == v for k, v in a["gaveUp"].items()))
    if a["writer"] and not a["follows"]:
        require(got["thread"].endswith("w-" + a["id"]), "the T3 child belongs to another request")
    # Rebind old late receipts only from the original checkout.
    if a["trees"] is not None and (not a["receipt"] or a["cwd"] in a["trees"]):
        settled_place(a)
        t = thread(got["thread"], recovery=late)
        cwd = t.get("worktreePath")
        check_owner(a, t)
        require((t["activeRunId"] or t["latestRunId"]) == got["run"] and
                cwd and cwd not in a["trees"] and
                os.path.realpath(cwd) == cwd and cwd in worktrees(a["cwd"]) and
                common_dir(cwd) == a["common"], "verify the prepared T3 worktree")
        a.update(cwd=cwd, place=place(cwd, a["common"]))
        exclusive(a, folder)
        prepared(a, t, cwd)
    elif not a["receipt"] and not late:
        exclusive(a, folder)
    a["receipt"] = got


def enter(a):
    names = {"TITUSKIRCH_PROJECT_" + k.upper(): None for k in PROJECT}
    if "runtime" in a:
        names[SCOPES], names[BINDINGS] = a["runtime"]
    names.update(TITUSKIRCH_ASSIGNMENT=a["id"], TITUSKIRCH_WORKER_GUARD=GUARD,
                 TITUSKIRCH_SKILLS_UNATTENDED=a["unattended"])
    if a["project"]:
        names.update(project_env(a["project"]))
    print("\n".join(["cd -- " + shlex.quote(a["cwd"]) + " || exit 1"] + [
        "unset " + k if v is None else "export " + k + "=" + shlex.quote(v) for k, v in names.items()]))


def unchanged(a, head=None):
    if a["tree"] is None:
        return {"tree": "not recorded"}
    now, then = tree(a["cwd"]), a["tree"]
    landed = set() if now["head"] == then["head"] else set(filter(None, git(
        a["cwd"], "diff", "--name-only", "--no-renames", "-z", then["head"], now["head"]).split("\0")))
    paths = {k for k in set(now["dirty"]) | set(then["dirty"]) if now["dirty"].get(k) != then["dirty"].get(k)}
    # The expected commit may carry paths away from this list, but leaves none of them dirty.
    if now["head"] == (head or then["head"]) and not {k for k in paths if k in now["dirty"] or k not in landed}:
        return {"tree": "unchanged"}
    sys.exit("Hold: the reviewed tree changed. HEAD %s to %s. %s" % (
        then["head"], now["head"], json.dumps(sorted(paths | landed))))


def settle(a, folder):
    w = coordinator(a, folder)
    evidence = {}
    if w or not a["receipt"]:
        evidence = json.load(sys.stdin, object_pairs_hook=distinct)
        require(evidence.get("watcher") == (w and w["id"]) and evidence["task"] == a["task"] and
                token(evidence["proof"]))
        if a["settled"] and any(v is not None and v != a["exitProof"].get(k) for k, v in evidence.items()):
            conflict(a, folder, evidence)
        require(evidence["reconciled"] is True and evidence["survivors"] == [])
        fields = {"watcher", "task", "reconciled", "survivors", "proof"}
        if not a["receipt"]:
            require(evidence.keys() <= fields | {"request", "noStart"} and
                    a["revoked"] and not a["gaveUp"] and not a["accepted"] and
                    a["common"] == common_dir(".") and
                    thread(THREAD)["projectId"] == a["projectId"] and
                    evidence.get("request") == "w-" + a["id"] and
                    evidence.get("noStart") in ("neverInvoked", "refusedBeforeStart"),
                    "missing non-start proof or launch receipt")
        else:
            require(evidence.keys() <= fields, "receipt proves start")
    if a["revoked"] or not a["accepted"] or a.get("funded"):
        status = [w and w["exit"], exited(a) if a["receipt"] else "noStart"]
        if a.setdefault("terminal", status) != status:
            conflict(a, folder, status)
        a["exitProof"] = evidence
    a["settled"] = a["settled"] or int(time.time())


def assignment(cmd, args):
    key, *rest = args
    if cmd == "accept":
        return accept(key, *rest)
    if cmd == "verdict":
        a = live(key)
        require(a["use"] == "review")
        if a["reviewed"] is None:
            require(rest in (["blocked"], ["escalated"]))
            return dict(unchanged(a), outcome=rest[0])
        require(rest == [a["reviewed"]], "the reviewed head differs")
        return unchanged(a)
    if cmd == "tree":
        return unchanged(recall(vault(), key), *rest)
    require(not rest)
    if cmd == "enter":
        return enter(live(key))
    if cmd in ("input", "paid"):
        return live(key)[cmd]
    if cmd == "result":
        live(key)
        value = json.load(sys.stdin, object_pairs_hook=distinct)
        update(key, lambda a, _: a.update(result=value))
    elif cmd == "receipt":
        update(key, receipt)
    elif cmd == "settle":
        update(key, settle)
    else:
        update(key, lambda a, _: a.update(revoked=a["revoked"] or int(time.time())))
    return {cmd: key}


def main():
    os.umask(0o077)
    if sys.argv[1] in ("accept", "enter", "input", "paid", "result", "receipt", "tree", "verdict", "settle", "revoke-assignment"):
        done = assignment(sys.argv[1], sys.argv[2:])
        return done is None or print(json.dumps(done))
    common = common_dir(".")
    require(os.path.isabs(common) and "\n" not in common)
    directory = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
    base = os.open(common, directory)
    require(os.fstat(base).st_uid == os.geteuid())
    if sys.argv[1:] == ["status"]:
        try:
            os.stat(STORE, dir_fd=base, follow_symlinks=False)
        except FileNotFoundError:
            print(json.dumps({"common": common, "rules": [], "assignments": outstanding(common)}))
            return
    else:
        try:
            os.mkdir(STORE, 0o700, dir_fd=base)
        except FileExistsError:
            pass
    folder = os.open(STORE, directory, dir_fd=base)
    s = os.fstat(folder)
    require(s.st_uid == os.geteuid() and stat.S_IMODE(s.st_mode) == 0o700)
    print(json.dumps(apply(common, folder, sys.argv[1], sys.argv[2:])))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, LookupError, RecursionError, subprocess.SubprocessError):
        sys.exit("Hold: check worker guard arguments and private restriction state.")
