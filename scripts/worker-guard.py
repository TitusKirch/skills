#!/usr/bin/env python3
# worker-preflight: task-v4
# workspace-visit: 1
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


def permitted(rules, args, runs, catalog):
    for r in rules:
        if (r["run"] not in ("-", args[3], *runs) or r["provider"] not in ("-", args[0])
                or r["issue"] not in ("-", args[2])):
            continue
        require(r["model"] not in ("-", args[1]),
                "operator restriction applies. Inspect private status")
        # A selector from before T3 could name this very model.
        require(catalog is None or r["model"] in catalog,
                "a restriction names a model this provider does not list. The operator must record "
                "it again with its provider and T3 model ID, then revoke " + r["id"])


def restrictions(folder):
    fcntl.flock(folder, fcntl.LOCK_EX)
    now = int(time.time())
    return [r for r in load_rules(folder) if r["until"] is None or now < r["until"]]


def check_start(a, book):
    # Lock the clone after the vault and T3 reads.
    if book is not None:
        permitted(restrictions(book), [a[k] for k in FIELDS], (a["task"], a["attempt"]), a["catalog"])
    unexpired(a)


def apply(common, folder, cmd, args):
    if cmd in ("preflight", "check"):
        for path in {__file__, os.path.realpath(__file__)}:
            check_recipe(os.path.join(os.path.dirname(os.path.dirname(path)), "COORDINATION.md"))
    if cmd == "preflight":
        require(args in ([], ["--dry-run"]))
        return assign(preflight(common), args, folder)
    rules = [] if folder is None else restrictions(folder)
    now = int(time.time())
    if cmd == "status" and not args:
        return {"common": common, "rules": rules, "assignments": outstanding(common)}
    if cmd == "check":
        check_tokens(args)
        require("-" not in args[:2])
        permitted(rules, args, (), None)
        return {"restricted": False}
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


def project_check(cwd, project, mode, runtime=None):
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
    if "placement" in a:
        remote = a["remote"]
        root = remote["checkout"]
        common = common_dir(root)
        with open(GUARD, "rb") as f:
            require(os.path.realpath(root) == root and place(root, common) == remote["anchor"]
                    and origin(cwd) == remote["identity"]["origin"]
                    and digest(f.read()) == remote["identity"]["guard"], "linked checkout or guard changed")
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


def confirmed(p):
    if not re.fullmatch("[0-9a-f]{24}", p["task"]):
        return False
    try:
        r = load(os.open(os.path.join(state(), "tituskirch-skills/workspaces"), os.O_DIRECTORY | os.O_NOFOLLOW),
                 p["task"] + ".json")
    except FileNotFoundError:
        return False
    e = r["intent"]
    return r["v"] == 3 and not r.get("ended") and e is not None and all(
        t is None or type(t) is int and time.time() < t for t in (r["until"], e["deadline"])) and (
        [e[k] for k in ("supervisor", "kind", "path", "launcher")] ==
        [p["attempt"], p["use"], p["checkout"], THREAD])


def set_up(p, common, me, own):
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
    return home == common or confirmed(p)


def pick(obj, keys):
    return {k: obj[k] for k in keys.split()}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fresh(record):
    start, end = record["observedAt"], record["expiresAt"]
    return type(start) is type(end) is int and start <= time.time() < end


def origin(path):
    endpoint = git(path, "remote", "get-url", "--all", "origin")
    require(token(endpoint) and endpoint == git(path, "remote", "get-url", "--all", "--push", "origin"))
    return digest(endpoint.encode())


def route(p, a):
    """Preview ordered offers without granting access."""
    x = p["placement"]
    reason = "no eligible linked target. Refresh placement evidence"
    require(a["use"] in ("implement", "review", "refine") and not (
        a["nested"] or a["phase"] or a["scratch"] or a["follows"] or
        a["writer"] and a["use"] != "implement") and token(x["review"]) and token(x["revision"]), reason)
    if a["use"] == "review":
        require(a["reviewed"], "pin the review head")
        a["head"] = a["reviewed"]
    if not a["writer"]:
        a["tree"] = {"head": a["head"], "dirty": {}}
    expected = pick(a, "head mode driver instance model effort billing")
    for k in ("instructions", "toolchain", "skills"):
        require(re.fullmatch("[0-9a-f]{64}", x[k]), reason)
        expected[k] = x[k]
    require(re.fullmatch("[0-9a-f]{64}", x["state"]) if a["project"] else x["state"] is None, reason)
    with open(GUARD, "rb") as f:
        expected.update(guard=digest(f.read()), origin=origin(a["cwd"]), signIn=p["signIn"], state=x["state"])
    gaps = set()
    for offer in x["targets"]:
        env, project = offer["environmentId"], offer["projectId"]
        target = dict(environmentId=env, projectId=project)
        native = x.get("native") == dict(target, reservable=True) and x["native"]["reservable"] is True
        common = offer["common"]
        checks = {
            "policy": covers(x["allowed"], env) and x["pin"] in (None, env) and offer["manualOnly"] is False,
            "delegation": token(project) and offer["linked"] is True and (native or offer["explicit"] is True),
            "provider and permissions": offer["authorized"] is offer["available"] is True,
            "capacity": fresh(offer) and offer["start"] == a["issue"],
            "compatibility": offer["identity"] == expected,
            "isolation": offer["isolation"] == ("worktree" if a["writer"] else "shared") and (
                common == "isolated" and x["exception"] == env or
                re.fullmatch("[0-9a-f]{64}", common) and common == x["common"])
        }
        if all(checks.values()):
            a["remote"] = pick(offer, "common checkout isolation identity anchor")
            anchor = offer["anchor"]
            require(len(anchor) == 3 and all(len(pair) == 2 and all(type(i) is int for i in pair) for pair in anchor)
                    and os.path.isabs(offer["checkout"]) and isinstance(offer["trees"], list)
                    and offer["checkout"] in offer["trees"], reason)
            if a["writer"]:
                a["trees"] = offer["trees"]
            target.update(method="native" if native else "explicit", revision=x["revision"])
            # Siblings can add worktrees between preview and dispatch.
            key = [dict(a, trees=None), target, x["review"]]
            return dict(target, binding=digest(json.dumps(key, sort_keys=True).encode()))
        gaps.update(k for k in checks if not checks[k])
    require(False, reason + " for " + ", ".join(sorted(gaps or {"linked environments"})))


def receipt_ids(r):
    return dict(task=r["taskId"], run=r.get("childRunId", r.get("runId")),
                thread=r.get("childThreadId", r.get("threadId")))


def runtime_env(a):
    scopes, bindings = a["runtime"]
    return {**os.environ, SCOPES: scopes, BINDINGS: bindings}


def local_owner(a):
    lock = subprocess.run(["sh", HERE + "/worklock.sh", "judge", a["use"] + ":" + a["ref"]],
                          env=runtime_env(a), text=True, capture_output=True, timeout=60)
    require(lock.returncode == 10)
    return dict(line.split("=", 1) for line in lock.stdout.splitlines()[1:])


def watcher(a, folder):
    return recall(folder, a["watcher"]) if a.get("watcher") else None


def ownership(a, folder, *, starting=False, worker=False, receipt=None, recovery=False):
    """Recheck the live owner and both grants."""
    link, key, stage = a["placement"], a["attempt"], a["use"]
    binding = link["binding"]
    try:
        owners = [] if worker else [local_owner(a)]
        x = load(folder, binding + ".placement")
        claim, effort, job, grant = (x[k] for k in ("lease", "effort", "admission", "grant"))
        require(x["current"] is True and not x.get("settlement") and x["task"] == a["task"]
                and (claim is None or token(claim)) and a.setdefault("claim", claim) == claim
                and effort["id"] == key and effort["station"] == stage and effort["state"] == "reserved"
                and effort["worker"] == a["provider"] + ":" + a["model"] + "@" + a["effort"]
                and job["id"] == grant["id"] == key and job["workers"] == grant["checks"] == [key]
                and job["finished"] is grant["finished"] is False and grant["stage"] == "check"
                and job["stage"] == stage and job["drain"] == a["run"] and job["item"] == a["issue"]
                and x["identity"] == a["remote"]["identity"] and job["revision"] == link["revision"]
                and x["binding"] == job["placement"] == grant["placement"] == grant["item"] == binding)
        for owner in [*owners, x["owner"]]:
            require(owner["run"] == key and owner["issue"] == a["ref"] and owner.get("claim") == claim)
        w = x["prepared"]
        if receipt and not a["receipt"]:
            a.update(receipt=receipt, place=w["place"])
        if a.get("receipt"):
            require(receipt_ids(w) == a["receipt"] and (w["cwd"], w["place"]) == (a["cwd"], a["place"]))
            require(a["writer"] or w["tree"] == a["tree"], "linked input changed")
        else:
            require(w is None, "reconcile the prepared child")
        if starting or worker and not a["accepted"]:
            require(x["eligible"] is True and x["paused"] is x["stopped"] is False)
        require(fresh(x))
        parent = not worker and watcher(a, folder)
        if parent and (starting or not parent["revoked"]):
            unexpired(usable(parent))
        if not (recovery and a["revoked"]):
            unexpired(a)
    except (OSError, ValueError, TypeError, LookupError):
        sys.exit("Hold: reconcile linked target, claim and both grants before proceeding.")


def read_input():
    return json.load(sys.stdin, object_pairs_hook=distinct)


def preflight(common):
    p = read_input()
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
    require(set_up(p, common, me, own), "T3 Code does not show that the operator set this clone up for the run. "
            "Ask once for the run and pass the answer as setup")
    project = p.get("project")
    mode = p.get("projectMode", "external")
    require(not project or private or mode == "ordinary")
    runtime = project_check(cwd, project, mode)
    require(re.fullmatch("[a-z][a-z0-9-]*", p["skill"]))
    if not private:
        p["prompt"] = p["prompt"].strip()
        require(token(p["prompt"].replace("\n", " ")), "the prompt is empty or has control characters")
    writer = use == "implement" or p.get("writes", False)
    require(type(writer) is bool and not (writer and use == "review"))
    trees = None
    head = None if scratch else git(cwd, "rev-parse", "HEAD")
    if writer:
        proof = p.get("worktree") or {}
        source = me.get("worktreePath") or launch
        require(scratch is None and proof.get("supported") is True and token(me["projectId"]) and
                proof.get("projectId") == me["projectId"] and common_dir(source) == common,
                "verify T3 worktree support and project")
        base = head if p.get("follows") else git(source, "rev-parse", "HEAD")
        require(proof.get("base") == base, "T3 worktree base differs")
        if use == "maintenance":
            require(cwd not in (launch, source) and cwd in worktrees(source) and
                    re.fullmatch(r"tituskirch-skills/work/maintain-[1-9]\d*(\.major\.\w+)?",
                                 os.path.relpath(cwd, common)), "verify the maintenance worktree")
        elif not p.get("follows"):
            trees, head = worktrees(source), base
    plan = dict(
        {k: p.get(k) for k in ("skill prompt input reviewed phase ref follows driver instance model effort "
                               "issue run task attempt use catalog launch scratch project paid").split()},
        provider=provider, until=a["until"], parent=me["threadId"], mode=me["runtimeMode"],
        common=common, cwd=cwd, place=place(cwd, None if scratch else common), private=private,
        root=own["root"] if own else task, billing=billing, projectMode=mode, runtime=runtime,
        unattended=signal, nested=p.get("nested") is True,
        tree=tree(cwd) if use == "review" and not p.get("treeHeld") else None,
        watcher=own["id"] if own and own["use"] == "watch" else None,
        head=head, trees=trees, writer=writer, projectId=me["projectId"])
    if "placement" in p:
        plan["parentEnvironment"] = me.get("environmentId")
        try:
            plan["placement"] = route(p, plan)
        except KeyError as e:
            sys.exit(f"Hold: refresh placement evidence for {e.args[0]}.")
        plan["selected"] = p.get("selected")
    return plan


def contained(cwd, scratch):
    if scratch is not None:
        require(os.path.realpath(scratch) == scratch and os.path.commonpath([cwd, scratch]) == scratch)
        require(all(os.lstat(d).st_uid == os.geteuid() for d in (cwd, scratch)))


def state():
    base = os.getenv("XDG_STATE_HOME") or os.path.join(os.environ["HOME"], ".local/state")
    require(os.path.isabs(base))
    return base


def private_dir(path, base=None):
    folder = os.open(path, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW, dir_fd=base)
    s = os.fstat(folder)
    require(s.st_uid == os.geteuid() and stat.S_IMODE(s.st_mode) == 0o700)
    return folder


def vault(lock=None):
    path = os.path.join(state(), STORE)
    os.makedirs(path, 0o700, exist_ok=True)
    folder = private_dir(path)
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
    fields = ("id task parent watcher projectId cwd head reviewed issue use run attempt created receipt "
              "accepted revoked gaveUp conflict placement").split()
    return [{k: a.get(k) for k in fields if k != "placement" or k in a}
            for a in records(vault()) if a["common"] == common and not a["settled"]]


def exclusive(a, folder):
    if a["writer"]:
        require(not any(b["cwd"] == a["cwd"] and b["id"] != a.get("id") and not b["settled"]
                        and (b["trees"] is None or b["receipt"]) for b in records(folder)),
                "another assignment owns the worktree")


def assign(a, dry, book):
    folder = vault(fcntl.LOCK_EX)
    history = records(folder)
    item = [b for b in history if b["common"] == a["common"] and b["issue"] == a["issue"]]
    require(not any(not b["settled"] and (
            "placement" in b or "placement" in a or not b["receipt"] or b["revoked"] or b.get("gaveUp"))
            for b in item), "an earlier launch for this item is unresolved")
    if a["trees"] is None:
        exclusive(a, folder)
    before = None
    if not a["follows"]:
        require(not any(b["attempt"] == a["attempt"] for b in item),
                "this attempt was already started. A retry needs a fresh attempt ID")
    else:
        before = recall(folder, a["follows"])
        require(not any(b["follows"] == a["follows"] and (b["accepted"] or not b["settled"])
                        for b in history), "the earlier phase already has a successor")
        fields = "common task issue use skill private project place cwd driver instance model effort mode parent writer projectId"
        require("placement" not in before and before["accepted"] and before["settled"] and not before["revoked"] and
                pick(before, fields) == pick(a, fields), "the earlier phase does not match or has not settled")
        verify_child(before, settled=True)
    paid = a["paid"]
    if paid:
        same = [b for b in history if b.get("paid") and b["paid"]["id"] == paid["id"]]
        require(all(b["paid"] == paid and b["root"] == a["root"] for b in same),
                "this approval belongs to another run or was changed")
        require(a["billing"] in FREE or isinstance(paid["limit"], str) or
                sum(b["billing"] not in FREE for b in same) < paid["limit"]["starts"], "all approved starts are used")
    check_start(a, book)
    if a["watcher"]:
        unexpired(usable(watcher(a, folder)))
    link = a.get("placement")
    if dry:
        result = {"restricted": False}
        if link:
            result["placement"] = link
        if a["billing"] == "subscription":
            result["disclose"] = UNSEEN % (a["provider"].title(), SIGN_IN[a["provider"]][1])
        return result
    target = {}
    if link:
        require(a.pop("selected") == link["binding"], "placement changed since preview")
        ownership(a, folder, starting=True)
        target = pick(link, "environmentId projectId")
        a["phase"] = "artifact"
    key = secrets.token_hex(12)
    a.update(id=key, v=1, created=int(time.time()), receipt=None, accepted=None, revoked=None,
             settled=None, gaveUp=None, result=None, thread=before and before["receipt"]["thread"])
    save(folder, a, key + ".json")
    call = "python3 -I " + (shlex.quote(GUARD) if not a["private"] else
                            "<templates/worker-guard.py of the installed " + a["skill"] + " or implement-issue skill>")
    text = [
        "The operator authorized this %s work%s." % (a["use"], "" if a["private"] else " on " + a["issue"]),
        f"First run `{call} accept {key}` in the foreground. Allow a few minutes. On failure write nothing, "
        "start nothing and report its message.",
        f'Begin every later shell call with `enter=$({call} enter {key}) && eval "$enter" || exit 1`. '
        "Edit via absolute paths. Read and follow the entered checkout’s agent instructions. They take precedence.",
        f'End your turn only while your T3 children run or with one final fenced `json` object containing "assignment": "{key}". '
        "Write nothing after it.",
        "You may start workers with delegate_task." if a["nested"] else "Start no workers.",
        "Worker run id: " + a["attempt"],
    ]
    if a["use"] in ("implement", "review", "refine", "triage") and not a["phase"]:
        text.append("You own this item. Take its lock with this run id.")
    steps = "only the assigned artifact steps of " if target else ""
    text.append(f'Use {steps}the `{a["skill"]}` skill.')
    if a["private"]:
        text.append(f'Read `{call} input {key}`. Pipe the full result to `{call} result {key}`. '
                    f'End with only `{{"assignment": "{key}"}}` in a json block.')
    else:
        text.append(a["prompt"])
    if target:
        text.append("Coordinator owns locks, leases, tracker writes, publication and handoff. Stop writes on ownership "
                    "loss. Keep drafts and commits. Transfer bytes privately. Return assignment ID, SHA-256 as artifact "
                    f'and {link["binding"]} as placement.')
    text = "\n".join(text)
    if a["thread"]:
        return {"assignment": key, "tool": "t3_thread_send", "arguments": {
            "threadId": a["thread"], "mode": "queue", "clientRequestId": "w-" + key, "message": text}}
    return {"assignment": key, "tool": "delegate_task", "arguments": {
        "title": a["use"] + " " + (key[:8] if a["private"] else a["issue"]),
        "role": ROLES.get(a["use"], "general"), "mode": "async", "isolation": "worktree" if a["trees"] is not None else "shared",
        "clientRequestId": "w-" + key, "task": text, "target": {**target,
            "providerInstanceId": a["instance"], "model": a["model"],
            "options": {DRIVERS[a["driver"]][1]: a["effort"]}}}}


def usable(a):
    require(not a["revoked"] and not a["settled"], "this assignment was revoked or is finished")
    return a


def unexpired(a):
    end = a["until"]
    require(end is None or type(end) is int and time.time() < end, "assignment expired")


def check_worker(a, folder, accepting=False):
    require(accepting or a["accepted"] and a["receipt"]["thread"] == THREAD,
            "this thread did not accept the assignment")
    unexpired(a)
    exclusive(a, folder)
    if "placement" in a:
        ownership(a, folder, worker=True)
        verify_child(a, entering=not accepting)
        if accepting:
            check_start(a, rulebook(common_dir(a["cwd"]), True))
        ownership(a, folder, worker=True)
    elif not accepting:
        check_context(a, thread(THREAD))


def live(key):
    folder = vault(fcntl.LOCK_SH)
    a = usable(recall(folder, key))
    check_worker(a, folder)
    os.close(folder)
    return a


def check_owner(a, t):
    owner = {"projectId": a["projectId"], "parentThreadId": a["parent"], "relationshipToParent": "subagent"}
    if "placement" in a:
        owner.update(pick(a["placement"], "environmentId projectId"))
        parent = t.get("delegatedFrom")
        if t.get("movedTo") is not None or parent is not None and (
                not token(a.get("parentEnvironment")) or
                (parent["threadId"], parent["environmentId"]) != (a["parent"], a["parentEnvironment"])):
            raise ExitConflict("Hold: linked delegation changed.")
    if any(token(t.get(k)) and t[k] != v for k, v in owner.items()):
        raise ExitConflict("Hold: another parent or project.")
    require(all(token(t.get(k)) for k in owner), "cannot exclude another parent or project")


def check_context(a, t, exiting=False):
    cwd = a["cwd"]
    isolated = a["writer"] and a["use"] != "maintenance"
    linked = "placement" in a
    path = t.get("worktreePath")
    known = isinstance(path, str) and os.path.isabs(path)
    if (isolated or linked) and known and path != cwd:
        raise ExitConflict("Hold: T3 worktree changed.")
    check_owner(a, t)
    if isolated or linked:
        require(known, "missing T3 worktree")
    if linked and exiting:
        return
    settled_place(a)
    if isolated:
        require(cwd in worktrees(cwd), "T3 worktree changed")
    elif linked:
        require(tree(cwd) == a["tree"], "linked checkout changed")
    elif a["writer"]:
        require(cwd in worktrees(cwd) and git(cwd, "rev-parse", "HEAD") == a["head"],
                "maintenance worktree changed")


def verify_child(a, settled=False, entering=False):
    r, cwd = a["receipt"], a["cwd"]
    t = thread(r["thread"] if settled else THREAD, settled)
    require(settled or (THREAD == r["thread"] and t["activeRunId"] == r["run"]),
            "the assignment belongs to another thread or run")
    check_context(a, t)
    require(settled or not a["writer"] or a["use"] == "maintenance" or os.getcwd() == cwd, "wrong T3 worktree")
    chosen = json.loads(output("t3", "thread", "configure", t["threadId"], "--json"))
    options = {o["id"]: o["value"] for o in chosen.get("options", [])}
    require(t["providerInstanceId"] == chosen["instanceId"] == a["instance"] and
            t["model"] == chosen["model"] == a["model"] and
            options.get(DRIVERS[a["driver"]][1]) == a["effort"] and t["runtimeMode"] == a["mode"],
            "provider, model, effort or permission mode differs")
    linked = "placement" in a
    if not linked:
        require(settled or a["scratch"] or git(cwd, "rev-parse", "HEAD") == a["head"], "the checkout changed")
    project_check(cwd, a["project"], a["projectMode"], a["runtime"])
    if not linked:
        return
    now = thread(THREAD)
    fields = "activeRunId providerInstanceId model runtimeMode"
    require(pick(now, fields) == pick(t, fields), "linked child changed")
    check_context(a, now)
    if a["writer"]:
        if entering:
            git(cwd, "merge-base", "--is-ancestor", a["head"], "HEAD")
        else:
            prepared(a, now, cwd)


def accept(key, wait=240):
    folder, end = vault(), time.monotonic() + float(wait)
    a = recall(folder, key)
    while a["receipt"] is None and not a["revoked"] and time.monotonic() < end:
        time.sleep(1)
        a = recall(folder, key)
    checked = a["receipt"]
    if "placement" not in a and checked and not a["revoked"] and not a["gaveUp"]:
        verify_child(a)
    fcntl.flock(folder, fcntl.LOCK_EX)
    a = usable(recall(folder, key))
    require(not a["accepted"], "this assignment was already accepted")
    require(not a["gaveUp"], "this worker gave up before. Only a fresh start can continue")
    if not checked or checked != a["receipt"]:
        t = thread(THREAD)
        a["gaveUp"] = {"thread": t["threadId"], "run": t["activeRunId"]}
        save(folder, a, key + ".json")
        sys.exit("Hold: no launch receipt arrived.")
    check_worker(a, folder, accepting=True)
    a["accepted"] = int(time.time())
    save(folder, a, key + ".json")
    return {"accepted": key} if a["private"] else {
        "accepted": key, **pick(a, "issue use run attempt cwd head reviewed")}


def update(key, change, *args):
    folder = vault(fcntl.LOCK_EX)
    a = recall(folder, key)
    try:
        change(a, folder, *args)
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
    check_context(a, t, exiting=True)
    if "placement" in a:
        require(run == r["run"] and
                (status == "completed" or a["revoked"] or not a["accepted"]) and
                t["pendingBackgroundTasks"] == [] and t["pendingRequestCount"] == 0,
                "verify linked run and command exit")
    require(complete and token(t["runtimeMode"]) and token(run))
    if "placement" not in a and not a["accepted"] and a["trees"] is not None:
        prepared(a, t, a["cwd"])
    return [run, status]


def here(a):
    return common_dir(".") == a["common"] and thread(THREAD)["projectId"] == a["projectId"]


def coordinator(a, folder):
    require(not a.get("conflict"), "unresolved conflict")
    if "placement" in a:
        require(here(a))
    w = watcher(a, folder)
    if not w or not w["revoked"]:
        require(a["parent"] == THREAD, "only the coordinator parent may record or settle")
        return
    require(w["parent"] == THREAD and w["receipt"]["thread"] == a["parent"] and
            w["task"] == a["task"] and w["common"] == a["common"] and here(w) and a["revoked"])
    w["exit"] = exited(w)
    return w


def conflict(a, folder, report):
    a.update(settled=None, revoked=a["revoked"] or int(time.time()), conflict=report)
    save(folder, a, a["id"] + ".json")
    sys.exit("Hold: conflicting launch or exit evidence. Reconcile this assignment.")


def receipt(a, folder, r):
    got = receipt_ids(r)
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
    linked = "placement" in a
    if (a["writer"] or linked) and not a["follows"]:
        require(got["thread"].endswith("w-" + a["id"]), "the T3 child belongs to another request")
    # Old late receipts may still name the original local checkout.
    rebind = not linked and a["trees"] is not None and a["cwd"] in a["trees"]
    if rebind or (not a["receipt"] and (linked or a["trees"] is not None)):
        t = thread(got["thread"], recovery=late)
        check_owner(a, t)
        cwd = t["worktreePath"]
        require((t["activeRunId"] or t["latestRunId"]) == got["run"] and os.path.isabs(cwd)
                and (cwd not in a["trees"] if a["writer"] else cwd == a["remote"]["checkout"]),
                "verify the prepared T3 worktree")
        if not linked:
            settled_place(a)
            require(os.path.realpath(cwd) == cwd and cwd in worktrees(a["cwd"])
                    and common_dir(cwd) == a["common"], "verify the prepared T3 worktree")
            a["place"] = place(cwd, a["common"])
            prepared(a, t, cwd)
        a["cwd"] = cwd
        exclusive(a, folder)
    elif not a["receipt"] and not late:
        exclusive(a, folder)
    if linked and not a["settled"]:
        ownership(a, folder, receipt=got, recovery=True)
    else:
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


def evidence(key, verdict=False):
    # Route stdin before locking. Its producer may need the vault.
    folder = vault()
    a = recall(folder, key)
    if a["parent"] == THREAD:
        needed = "placement" in a or not verdict and not a["receipt"]
    else:
        w = not verdict and watcher(a, folder)
        needed = w and w["revoked"]
    return read_input() if needed else {}


def exit_proof(a, folder, data):
    w = coordinator(a, folder)
    linked, receipt = "placement" in a, a["receipt"]
    if w or linked or not receipt:
        fields = {"watcher", "task", "reconciled", "survivors", "proof"}
        if linked:
            fields.add("binding")
            delivering = a["accepted"] and not a["revoked"]
            if delivering:
                fields.update(("completion", "artifact"))
                raw = json.dumps(data["completion"], sort_keys=True)
                data["completion"] = digest(raw.encode())
            if a["settled"]:
                if data != a["exitProof"]:
                    conflict(a, folder, "different placement evidence")
                if receipt:
                    exited(a)
                return
            ownership(a, folder, recovery=True)
            require(data["binding"] == a["placement"]["binding"])
            if delivering:
                reply = output("sh", HERE + "/work-loop.sh", "worker-result", a["id"], input=raw, env=runtime_env(a))
                result = json.loads(reply)
                require(result["state"] == "result" and result["result"]["artifact"] == data["artifact"],
                        "verify the linked artifact and all descendants")
        require(data.get("watcher") == (w and w["id"]) and data["task"] == a["task"] and token(data["proof"]))
        if a["settled"] and any(v is not None and v != a["exitProof"].get(k) for k, v in data.items()):
            conflict(a, folder, data)
        require(data["reconciled"] is True and data["survivors"] == [])
        if receipt:
            require(data.keys() <= fields, "receipt proves start")
        else:
            require(data.keys() <= fields | {"request", "noStart"} and
                    a["revoked"] and not a["gaveUp"] and not a["accepted"] and
                    here(a) and data.get("request") == "w-" + a["id"] and
                    data.get("noStart") in ("neverInvoked", "refusedBeforeStart"),
                    "missing non-start proof or launch receipt")
    if linked or a["revoked"] or not a["accepted"]:
        status = [w and w["exit"], exited(a) if receipt else "noStart"]
        if linked:
            ownership(a, folder, recovery=True)
        return status, data


def settle(a, folder, data):
    proof = exit_proof(a, folder, data)
    if proof:
        status, evidence = proof
        if a.setdefault("terminal", status) != status:
            conflict(a, folder, status)
        a["exitProof"] = evidence
    a["settled"] = a["settled"] or int(time.time())


def assignment(cmd, args):
    key, *rest = args
    if cmd == "accept":
        return accept(key, *rest)
    if cmd == "verdict":
        data = evidence(key, verdict=True)
        folder = vault(fcntl.LOCK_SH)
        a = usable(recall(folder, key))
        require(a["use"] == "review")
        head = a["reviewed"]
        if head:
            require(rest == [head], "the reviewed head differs")
            if "placement" in a and THREAD == a["parent"]:
                require(a["accepted"])
                unexpired(a)
                exit_proof(a, folder, data)
                return {"tree": "unchanged"}
        check_worker(a, folder)
        if head:
            return {"tree": "unchanged"} if "placement" in a else unchanged(a)
        require(rest in (["blocked"], ["escalated"]))
        return dict(unchanged(a), outcome=rest[0])
    if cmd == "tree":
        folder = vault(fcntl.LOCK_SH)
        a = recall(folder, key)
        if "placement" in a:
            coordinator(a, folder)
            require(not rest and a["tree"] and a["receipt"])
            ownership(a, folder)
            return {"tree": "unchanged"}
        return unchanged(a, *rest)
    require(not rest)
    if cmd == "enter":
        return enter(live(key))
    if cmd in ("input", "paid"):
        return live(key)[cmd]
    if cmd == "result":
        live(key)
        value = read_input()
        def record(a, folder):
            if "placement" in a:
                check_worker(usable(a), folder)
            a["result"] = value
        update(key, record)
    elif cmd == "receipt":
        update(key, receipt, read_input())
    elif cmd == "settle":
        update(key, settle, evidence(key))
    else:
        def revoke(a, folder):
            a["revoked"] = a["revoked"] or int(time.time())
            if "placement" in a:
                coordinator(a, folder)
        update(key, revoke)
    return {cmd: key}


def rulebook(common, readonly):
    directory = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
    base = os.open(common, directory)
    require(os.fstat(base).st_uid == os.geteuid())
    if not readonly:
        try:
            os.mkdir(STORE, 0o700, dir_fd=base)
        except FileExistsError:
            pass
    try:
        return private_dir(STORE, base)
    except FileNotFoundError:
        require(readonly)


def main():
    os.umask(0o077)
    if sys.argv[1] in ("accept", "enter", "input", "paid", "result", "receipt", "tree", "verdict", "settle", "revoke-assignment"):
        done = assignment(sys.argv[1], sys.argv[2:])
        return done is None or print(json.dumps(done))
    common = common_dir(".")
    require(os.path.isabs(common) and "\n" not in common)
    folder = rulebook(common, sys.argv[1:] == ["status"])
    print(json.dumps(apply(common, folder, sys.argv[1], sys.argv[2:])))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, LookupError, RecursionError, subprocess.SubprocessError):
        sys.exit("Hold: check worker guard arguments and private restriction state.")
