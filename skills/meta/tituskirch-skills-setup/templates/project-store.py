#!/usr/bin/env python3
"""Private local tracker. Only the coordinating clone supplies Git identity."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import sys
import time

OWNER = ".tkstack-owner"
STATE = "binding.json"


def need(ok, reason="invalid project state or request"):
    if not ok:
        raise ValueError(reason)


def distinct(pairs):
    result = dict(pairs)
    need(len(result) == len(pairs))
    return result


def decode(raw):
    obj = json.loads(raw, object_pairs_hook=distinct)
    need(isinstance(obj, dict))
    return obj


def encode(obj):
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def stamp(path):
    s = path.stat()
    return [s.st_dev, s.st_ino]


def present(path):
    try:
        path.lstat()
        return True
    except FileNotFoundError:
        return False


def safe(path, directory=False, private=False):
    s = path.lstat()
    need(s.st_uid == os.geteuid() and not (s.st_mode & (0o077 if private else 0o022)),
         "unsafe ownership or permissions")
    need(stat.S_ISDIR(s.st_mode) if directory else
         (stat.S_ISREG(s.st_mode) and s.st_nlink == 1), "expected a real, unshared path")


def read(path, private=False):
    safe(path, private=private)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as src:
        s = os.fstat(src.fileno())
        need(stat.S_ISREG(s.st_mode) and [s.st_dev, s.st_ino] == stamp(path))
        return src.read()


def atomic(path, raw, new=False):
    directory = os.open(path.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
    temp = ".write-" + secrets.token_hex(16)
    try:
        f = os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600, dir_fd=directory)
        with os.fdopen(f, "wb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        if new:
            os.link(temp, path.name, src_dir_fd=directory, dst_dir_fd=directory)
            os.unlink(temp, dir_fd=directory)
        else:
            os.replace(temp, path.name, src_dir_fd=directory, dst_dir_fd=directory)
        os.fsync(directory)
    finally:
        os.close(directory)
    need(read(path) == raw, "readback mismatch, preserve and reconcile")


def save(path, obj, new=False):
    atomic(path, encode(obj) + b"\n", new)


def git(*args):
    return subprocess.check_output(["git", "--no-optional-locks", *args], stderr=subprocess.PIPE)


def location(name):
    need(isinstance(name, str) and name and name.isprintable() and Path(name).is_absolute())
    need(".." not in Path(name).parts)
    return Path(name)


def separate(a, b):
    return a != b and a not in b.parents and b not in a.parents


class Project:
    def __init__(self):
        self.common = Path(os.fsdecode(git("rev-parse", "--path-format=absolute",
                                           "--git-common-dir")[:-1])).resolve(strict=True)
        trees = [Path(os.fsdecode(line[9:])).resolve() for line in
                 git("worktree", "list", "--porcelain", "-z").split(b"\0")
                 if line.startswith(b"worktree ")]
        need(trees)
        self.roots = [self.common] + trees
        self.main = None if trees[0] == self.common else trees[0]
        self.candidate = None if not self.main else Path(str(self.main) + ".tkstack")
        self.identity = {"common": str(self.common), "inode": stamp(self.common),
                         "main": str(self.main), "remote": digest(git("remote", "-v"))}
        key = digest(os.fsencode(self.common))
        xdg = os.getenv("XDG_STATE_HOME") or os.path.expanduser("~/.local/state")
        state = os.getenv("TITUSKIRCH_PROJECT_STATE") or str(
            location(xdg) / "tituskirch-skills" / "projects" / key)
        self.root = self.outside(location(state))
        need(self.root == Path(state), "redirected project state")
        self.path = self.root / STATE
        self.pending = self.root / "confirming.json"
        self.data = None

    def outside(self, path):
        target = path.resolve()
        need(all(separate(target, r) for r in self.roots), "overlaps a worktree or Git data")
        for parent in target.parents:
            if present(parent):
                s = parent.stat()
                need(not s.st_mode & 0o022 or (s.st_mode & stat.S_ISVTX and s.st_uid in
                     (0, os.geteuid())), "unsafe parent directory")
        return target

    def lock(self, create):
        if not present(self.root):
            if not create:
                return
            self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        safe(self.root, True, True)
        self.lock_fd = os.open(self.root, os.O_DIRECTORY | os.O_NOFOLLOW)
        fcntl.flock(self.lock_fd, fcntl.LOCK_EX)
        if present(self.path):
            obj = decode(read(self.path, True))
            need(obj["v"] == 1 and obj["clone"] == self.identity,
                 "project identity changed, reconcile binding")
            self.data = obj

    def committed(self):
        anchor = str(self.main or self.common)
        names = [".tituskirch-skills." + ext for ext in ("json", "yaml", "yml")]
        if not git("-C", anchor, "rev-parse", "--revs-only", "HEAD").strip():
            return None
        files = git("-C", anchor, "ls-tree", "-z", "--full-tree", "HEAD", "--", *names).split(b"\0")[:-1]
        if not files:
            return None
        need(len(files) == 1 and files[0].startswith(b"100"), "ambiguous committed config")
        path = files[0].split(b"\t", 1)[1].decode()
        return {"name": path, "text": git("-C", anchor, "show", "HEAD:" + path).decode()}

    def target(self, name, directory):
        path = location(name)
        target = self.outside(path)
        need(separate(self.root, target) and path == target, "redirected or overlapping selection")
        safe(target, directory)
        return {"path": str(path), "inode": stamp(path)}

    def marker(self, folder, identity):
        need(identity and decode(read(folder / OWNER)) == {
            "store": identity["store"], "binding": self.data["id"]},
            "foreign or replaced issue store")

    def preview(self, req):
        need(any(k in req for k in ("config", "issues", "refuse")), "select each location explicitly")
        cfg, issues = req.get("config"), req.get("issues")
        need(not req.get("refuse") or not (cfg or issues))
        info = {"clone": self.identity, "committed": self.committed(),
                "config": None, "issues": None, "current": self.data and self.data["id"]}
        if cfg is not None:
            selection = self.target(cfg, False)
            selection["text"] = read(Path(cfg)).decode()
            info["config"] = selection
        if issues is not None:
            selection = self.target(issues, True)
            if cfg:
                need(separate(Path(cfg), Path(issues)))
            folder = Path(issues)
            if present(folder / OWNER):
                self.marker(folder, self.data and self.data["issues"])
                need(selection["inode"] == self.data["issues"]["inode"], "copied store")
            selection["files"] = [{"name": f.name, "hash": digest(read(f))}
                                  for f in sorted(folder.glob("*.md"))]
            info["issues"] = selection
        info["token"] = digest(encode(info))
        return info

    def bind(self, req):
        info = self.preview(req)
        need(req.get("operator") is True and req.get("token") == info["token"],
             "confirm the displayed selection")
        current = self.data
        obj = current or {"v": 1, "id": secrets.token_hex(16), "clone": self.identity}
        issue = info["issues"]
        old = obj.get("issues")
        if old:
            need(issue and issue["inode"] == old["inode"] and issue["path"] == old["path"],
                 "use drained transfer or return for the active store")
            self.marker(Path(old["path"]), old)
        elif issue:
            old = {"path": issue["path"], "inode": issue["inode"], "store": secrets.token_hex(16)}

        cfg = info["config"]
        obj.update(config=None if not cfg else {"path": cfg["path"], "inode": cfg["inode"],
                   "hash": digest(cfg["text"].encode())},
                   committed=digest(encode(info["committed"])), issues=old)
        if issue:
            save(self.pending, obj, True)
            return self.finish_binding()
        self.data = obj
        save(self.path, obj)
        return self.resolve({})

    def finish_binding(self):
        # The operator already confirmed this exact intent. Never claim a
        # different directory or overwrite a marker if a competing clone won.
        obj = decode(read(self.pending, True))
        need(obj["clone"] == self.identity and (not self.data or obj["id"] == self.data["id"]))
        dest = obj["issues"]
        path = Path(dest["path"])
        need(self.target(str(path), True)["inode"] == dest["inode"])
        marker = path / OWNER
        if not present(marker):
            need(not self.data or not self.data["issues"], "missing marker")
            save(marker, {"store": dest["store"], "binding": obj["id"]}, True)
        self.data = obj
        result = self.resolve({})
        save(self.path, obj)
        self.pending.unlink()
        return result

    def resolve(self, req):
        data = self.data
        expected = os.getenv("TITUSKIRCH_PROJECT_BINDING")
        if expected or req.get("worker") or os.getenv("TITUSKIRCH_PROJECT_STATE"):
            need(data and os.getenv("TITUSKIRCH_PROJECT_STATE") and data["id"] == expected,
                 "pass the confirmed project state and binding to each worker")
        if not data:
            if self.candidate and present(self.candidate):
                need(req.get("inspect"), "confirm or refuse the sibling before using it")
                return {"mode": "unconfirmed", "candidate": str(self.candidate)}
            return {"mode": "ordinary"}
        cfg, issue = data["config"], data["issues"]
        for item, is_dir in [(cfg, False), (issue, True)]:
            if item:
                found = self.target(item["path"], is_dir)
                need(found["inode"] == item["inode"], "replaced selection, rebind explicitly")
        if issue:
            self.marker(Path(issue["path"]), issue)
        if cfg:
            need(digest(read(Path(cfg["path"]))) == cfg["hash"] and
                 digest(encode(self.committed())) == data["committed"],
                 "config changed, preview the alternatives again")
        return {"mode": "external" if cfg or issue else "ordinary", "id": data["id"],
                "state": str(self.root), "config": cfg and cfg["path"],
                "issues": issue and issue["path"]}

    def run(self, cmd, req):
        self.lock(cmd == "bind")
        if cmd == "recover-binding":
            need(req.get("operator") is True)
            return self.finish_binding()
        need(not present(self.pending), "incomplete confirmation, inspect and recover binding")
        if cmd == "preview":
            return self.preview(req)
        if cmd == "bind":
            return self.bind(req)
        if cmd in ("status", "resolve"):
            return self.resolve({**req, "inspect": cmd == "status"})
        need(False, "unknown store operation")


if __name__ == "__main__":
    os.umask(0o077)
    try:
        print(json.dumps(Project().run(sys.argv[1], decode(sys.stdin.read() or "{}"))))
    except (OSError, ValueError, LookupError, TypeError, RecursionError, subprocess.SubprocessError) as err:
        reason = str(err) if type(err) == ValueError else "unavailable or malformed binding"
        sys.exit("Hold: " + reason)
