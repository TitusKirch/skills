#!/usr/bin/env python3
# worker-preflight: task-v2
# workspace-visit: 1
"""Clone restrictions. Never grants permission."""
import datetime as dt
import fcntl
import json
import os
import re
import secrets
import stat
import subprocess
import sys
import time

FIELDS = ("provider", "model", "issue", "run")
STORE = "tituskirch-worker-guard"
FILE = "rules.json"


def midnight(now):
    tomorrow = dt.datetime.fromtimestamp(now).date() + dt.timedelta(days=1)
    return int(dt.datetime.combine(tomorrow, dt.time()).timestamp())


def require(ok):
    if not ok:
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


def load_rules(folder):
    try:
        f = os.open(FILE, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    except FileNotFoundError:
        # A dangling link is not absence.
        require(FILE not in os.listdir(folder))
        return []
    with os.fdopen(f, encoding="utf-8") as src:
        s = os.fstat(f)
        require(stat.S_ISREG(s.st_mode) and s.st_nlink == 1 and
                s.st_uid == os.geteuid() and stat.S_IMODE(s.st_mode) == 0o600)
        data = json.load(src, object_pairs_hook=distinct)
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


def save(folder, rules):
    tmp = ".rules-" + secrets.token_hex(12)
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=folder)
    with os.fdopen(fd, "w", encoding="utf-8") as out:
        json.dump({"v": 1, "rules": rules}, out)
        out.flush()
        os.fsync(fd)
    os.replace(tmp, FILE, src_dir_fd=folder, dst_dir_fd=folder)
    os.fsync(folder)


def apply(common, folder, cmd, args):
    runs, until = (), None
    if cmd == "preflight":
        cmd = "check"
        args, runs, until = preflight(args)
    if cmd == "check":
        # Legacy callers skip preflight.
        for path in {__file__, os.path.realpath(__file__)}:
            check_recipe(os.path.join(os.path.dirname(os.path.dirname(path)), "REFERENCE.md"))
    fcntl.flock(folder, fcntl.LOCK_EX)
    now = int(time.time())
    rules = [r for r in load_rules(folder) if r["until"] is None or now < r["until"]]
    if cmd == "status" and not args:
        return {"common": common, "rules": rules}
    if cmd == "check":
        check_tokens(args)
        require("-" not in args[:2])
        require(until is None or (type(until) is int and now < until))
        for r in rules:
            if r["run"] in ("-", args[3], *runs) and all(
                    r[k] in ("-", v) for k, v in zip(FIELDS, args[:3])):
                sys.exit("Hold: operator restriction applies. Inspect private status.")
        return {"restricted": False}
    require(args and args.pop() == "--operator")
    if cmd == "restrict":
        expiry = args.pop()
        end = None if expiry == "-" else midnight(now) if expiry == "today" else int(expiry)
        require(end is None or end > now)
        check_tokens(args)
        rule = dict(zip(FIELDS, args), id=secrets.token_hex(12), until=end)
        save(folder, rules + [rule])
        return rule
    require(cmd == "revoke" and len(args) == 1)
    kept = [r for r in rules if r["id"] != args[0]]
    require(len(kept) == len(rules) - 1)
    save(folder, kept)
    return {"revoked": args[0]}


def project_env(p):
    fields = ("state", "binding", "tool")
    names = ["TITUSKIRCH_PROJECT_" + k.upper() for k in fields]
    if "project" not in p and not any(k in os.environ for k in names):
        return []
    values = [os.environ[k] for k in names]
    require(p["project"] == dict(zip(fields, values)))
    state, binding, tool = values
    require(re.fullmatch("[0-9a-f]{32}", binding) and tool.endswith("/templates/project-store.py"))
    # Both ends verify the installed helper and resolve the binding independently.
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
    return [k + "=" + v for k, v in zip(names, values)]


def covers(scope, value):
    return isinstance(scope, list) and value in scope and "-" not in scope and all(map(token, scope))


def check_recipe(path):
    require(type(path) is str and os.path.isabs(path) and os.path.isfile(path))
    with open(path, "rb") as src:
        prefixes = (b"<!-- worker-preflight:", b"# worker-preflight:")
        marker = next((s for s in src if s.startswith(prefixes)), b"")
        if marker.rstrip(b"\r\n") != b"<!-- worker-preflight: task-v2 -->":
            sys.exit("Hold: incompatible worker recipe.")


def preflight(args):
    # Private proof from coordinator.
    p = json.load(sys.stdin, object_pairs_hook=distinct)
    callers = p["callers"]
    require(type(callers) is list and callers)
    for path in callers:
        check_recipe(path)
    task, issue, run, attempt, cwd, hc, use, *argv = args
    require(attempt not in (task, run))
    require(all(token(s) and s != "-" for s in (task, issue, run, attempt, use)))
    a = p["authorization"]
    require(set(a) == {"run", "issues", "uses", "current", "until"})
    require(a["current"] is True and a["run"] == task and p["use"] == use)
    require(a["issues"] == "backlog" or covers(a["issues"], issue))
    require(covers(a["uses"], use))
    provider, model, effort = p["provider"], p["model"], p["effort"]
    require(token(effort))
    require(p["hc"] == hc and p["checkout"] == cwd and os.path.isabs(cwd) and os.path.isdir(cwd))
    require(all(p[k] is True for k in ("trust", "capability", "effortSupported")))
    billing = p["billing"]
    require((billing in ("subscription", "local") and p["billingVerified"] is True) or
            (billing in ("api", "unknown") and
             p["paidConsent"] == dict(provider=provider, use=use, billing=billing)))
    if use == "review":
        require(p["fresh"] is True and p["readOnly"] is True and p["independent"] is True)
    client, env = p["client"], p["env"]
    for path in (client, env, hc):
        require(os.path.isabs(path) and os.path.isfile(path) and os.access(path, os.X_OK))
    require(os.path.basename(client) == provider and os.path.basename(env) == "env")
    signal = os.getenv("TITUSKIRCH_SKILLS_UNATTENDED", "0")
    require(signal in ("0", "1") and "TITUSKIRCH_SKILLS_PROFILE" not in os.environ)
    expected = [env, "TITUSKIRCH_SKILLS_UNATTENDED=" + signal]
    expected.extend(project_env(p))
    if provider == "codex":
        expected.extend([client, "--no-daemon", "--no-alt-screen", "-m", model, "-c",
                         "model_reasoning_effort=" + json.dumps(effort)])
    else:
        expected.extend(["CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1", client,
                         "--model", model, "--effort", effort])
    require(argv[:-1] == expected and argv[-1] and not argv[-1].startswith("-"))
    return [provider, model, issue, run], (task, attempt), a["until"]


def main():
    os.umask(0o077)
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        text=True).removesuffix("\n")
    require(os.path.isabs(common) and "\n" not in common)
    directory = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
    base = os.open(common, directory)
    require(os.fstat(base).st_uid == os.geteuid())
    if sys.argv[1:] == ["status"]:
        try:
            os.stat(STORE, dir_fd=base, follow_symlinks=False)
        except FileNotFoundError:
            print(json.dumps({"common": common, "rules": []}))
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
