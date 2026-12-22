#!/usr/bin/env python3
"""Deny new worker starts for this clone. Nothing here authorizes a launch."""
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


def check_tokens(values):
    require(len(values) == 4 and all(isinstance(s, str) and s and
            s.isprintable() and s == s.strip() for s in values))
    require(values[0] in ("-", "codex", "claude") and values[:2] != ["-", "-"])


def load_rules(folder):
    try:
        f = os.open(FILE, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    except FileNotFoundError:
        # A dangling symlink or an inaccessible path must never look empty.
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
    fcntl.flock(folder, fcntl.LOCK_EX)
    now = int(time.time())
    rules = [r for r in load_rules(folder) if r["until"] is None or now < r["until"]]
    if cmd == "status" and not args:
        return {"common": common, "rules": rules}
    if cmd == "check":
        check_tokens(args)
        require("-" not in args[:2])
        for r in rules:
            if all(r[k] in ("-", v) for k, v in zip(FIELDS, args)):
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


def main():
    os.umask(0o077)
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        text=True).removesuffix("\n")
    require(os.path.isabs(common) and "\n" not in common)
    directory = os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW
    base = os.open(common, directory)
    require(os.fstat(base).st_uid == os.geteuid())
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
