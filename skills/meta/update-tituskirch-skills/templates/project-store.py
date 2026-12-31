#!/usr/bin/env python3
# workspace-visit: 1
"""Private local tracker. Only the coordinating clone supplies Git identity."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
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


def publish_new(directory, temp, name):
    # A kill between link and unlink would leave a shared inode that recovery
    # must reject. Publish exclusively in one rename or hold.
    try:
        import ctypes
        libc = ctypes.CDLL(None, use_errno=True)
        if sys.platform == "linux":
            rename, flag = libc.renameat2, 1  # RENAME_NOREPLACE
        elif sys.platform == "darwin":
            rename, flag = libc.renameatx_np, 4  # RENAME_EXCL
        else:
            raise ValueError("exclusive rename unavailable")
    except (ImportError, AttributeError):
        raise ValueError("exclusive rename unavailable") from None
    need("\0" not in name)
    if rename(directory, os.fsencode(temp), directory, os.fsencode(name), flag):
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def atomic(path, raw, new=False, mode=0o600):
    directory = os.open(path.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
    temp = ".write-" + secrets.token_hex(16)
    try:
        f = os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, mode, dir_fd=directory)
        with os.fdopen(f, "wb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        if new:
            publish_new(directory, temp, path.name)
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


JOURNAL = ".tkstack-journal"
STATES = {None, "approved", "implementing", "awaitingReview", "changesRequested",
          "escalated", "accepted", "blocked", "refining", "awaitingApproval"}


def positive(n):
    need(type(n) is int and n > 0)
    return n


def scalar(value):
    value = value.strip()
    if not value or value == "null":
        return None
    if value.startswith("'"):
        need(re.fullmatch(r"'(?:[^']|'')*'", value))
        return value[1:-1].replace("''", "'")
    if value.startswith('"'):
        v = json.loads(value)
        need(isinstance(v, str) and v.isprintable())
        return v
    need(re.fullmatch(r"[\w .:/@+-]+", value))
    return value


def labels(value):
    # Bound the parser to the documented one-line flow array.
    parts = []
    need(value.startswith("[") and value.endswith("]"))
    rest = value[1:-1].strip()
    while rest:
        token = re.match(r"""(?:'(?:[^']|'')*'|"(?:[^"\\]|\\.)*"|[^'"\[\],]+)\s*(,|$)""", rest)
        need(token)
        name = scalar(rest[:token.start(1)])
        need(name and name not in parts and name.isprintable())
        parts.append(name)
        rest = rest[token.end():].lstrip()
    return parts


def issue(raw, number):
    text = raw.decode()
    match = re.match(r"---\r?\n(.+?)\r?\n---(?:\r?\n|$)", text, re.S)
    need(match, "expected opening metadata")
    front = {}
    for line in match[1].splitlines():
        key, sep, value = line.partition(":")
        need(sep and key in ("number", "state", "labels", "priority", "assignee",
             "title", "parent", "blockedBy") and key not in front, "invalid issue metadata")
        front[key] = value.strip()
    need(front["number"] == str(positive(number)))
    title = scalar(front["title"])
    state = scalar(front.get("state", ""))
    need(title and state in STATES, "invalid title or lifecycle state")
    blockers = json.loads(front.get("blockedBy", "[]"))
    parent = json.loads(front.get("parent", "null"))
    need(isinstance(blockers, list) and all(positive(i) for i in blockers))
    need(parent is None or positive(parent))
    body = text[match.end():]
    tags = labels(front.get("labels", "[]"))
    return {"number": number, "hash": digest(raw), "state": state, "title": title,
            "body": body, "parent": parent, "blockedBy": blockers, "labels": tags,
            "priority": scalar(front.get("priority", "")), "assignee": scalar(front.get("assignee", "")),
            "held": any(t.casefold() == "ai: hold" for t in tags),
            "revision": digest(encode([title, body, blockers, parent]))}


def field(raw, name, value):
    front, sep, body = raw.partition(b"\n---")
    need(sep)
    cr = b"\r" if front.startswith(b"---\r\n") else b""
    key = name.encode() + b":"
    kept = [line for line in front.split(b"\n") if not line.startswith(key)]
    line = ("'" + value + "'").encode() if name == "state" and value else encode(value)
    return b"\n".join(kept + [key + b" " + line + cr]) + sep + body


def create(req, number):
    need(req.get("operator") is True and re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", req["slug"]))
    need(isinstance(req["title"], str) and req["title"].strip() and req["title"].isprintable())
    meta = dict(number=number, title=req["title"], state=None, priority=req.get("priority"),
                labels=req.get("labels", []), assignee=None, blockedBy=req.get("blockedBy", []),
                parent=req.get("parent"))
    body = req["body"]
    need(isinstance(body, str) and body.strip())
    return b"---\n" + b"".join(k.encode() + b": " + encode(v) + b"\n"
          for k, v in meta.items()) + b"---\n" + body.encode()


def seal(log):
    return digest(encode(log))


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
        self.pin = self.root.with_name(key + ".selected")
        self.receipt = self.root.with_name("%d-%d.binding" % tuple(self.identity["inode"]))
        need(self.root.name == key, "wrong project state")
        self.path = self.root / STATE
        self.pending = self.root / "confirming.json"
        self.data = None

    def outside(self, path):
        target = path.resolve()
        need(all(separate(target, r) for r in self.roots), "overlaps a worktree or Git data")
        for parent in target.parents:
            if present(parent):
                s = parent.stat()
                need(s.st_uid in (0, os.geteuid()) and
                     (not s.st_mode & 0o022 or s.st_mode & stat.S_ISVTX), "unsafe parent directory")
        return target

    def pinned(self, switch=None):
        pin = decode(read(self.receipt, True))
        need(pin["root"] == str(self.root) and pin["inode"] == stamp(self.root)
             and pin["clone"] == self.identity and
             os.path.samestat(os.fstat(self.lock_fd), self.root.stat()),
             "replaced or moved operational state")
        obj = decode(read(self.path, True)) if present(self.path) else None
        head = seal([pin, obj])
        mark = decode(read(self.pin, True)) if present(self.pin) else {"head": seal([pin, None])}
        if "next" in mark:
            need(not os.getenv("TITUSKIRCH_PROJECT_READ_ONLY"), "reconcile pending binding switch")
            # The switch was durable. Only finish from its exact predecessor
            # or verified replacement, even if a revocation was interrupted.
            need((not hasattr(self, "head") or mark == switch) and
                 mark["after"] == seal([pin, mark["next"]]) and
                 head in (mark["head"], mark["after"]), "stale binding switch")
            if head != mark["after"]:
                save(self.path, mark["next"], obj is None)
            obj, head = mark["next"], mark["after"]
            save(self.pin, {"head": head})
        else:
            need(not switch and mark["head"] == head == getattr(self, "head", head),
                 "missing or restored project binding")
        self.head = head
        return pin, obj

    def persist(self, generation=None):
        pin, old = self.pinned()
        self.data["generation"] = generation or secrets.token_hex(16)
        switch = dict(head=self.head, next=self.data, after=seal([pin, self.data]))
        save(self.pin, switch, old is None)
        self.pinned(switch)

    def lock(self, create=None):
        if not present(self.root):
            need(not present(self.pin) and not present(self.receipt), "missing or moved operational state")
            if not create:
                return
            self.root.mkdir(mode=0o700, parents=True)
        else:
            need(not create, "state appeared, confirm again")
        safe(self.root, True, True)
        self.lock_fd = os.open(self.root, os.O_DIRECTORY | os.O_NOFOLLOW)
        fcntl.flock(self.lock_fd, fcntl.LOCK_EX)
        if create:
            save(self.receipt, dict(root=str(self.root), inode=stamp(self.root), clone=self.identity,
                                    first=create), True)
        pin, obj = self.pinned()
        if obj is not None:
            need(obj["v"] == 1 and obj["clone"] == self.identity,
                 "project identity changed, reconcile binding")
            need(re.fullmatch("[0-9a-f]{32}", obj["id"]))
            self.data = obj
        elif not create and not present(self.pending):
            if not any(self.root.iterdir()):
                self.initial = pin["first"]
                return
            # The only first switch that can leave a receipt before binding.
            receipt, = self.root.iterdir()
            draft = decode(read(receipt, True))
            need(draft["prior"] == {} and draft["action"] == "migrate" and
                 draft["plan"]["clone"] == self.identity and
                 receipt.name == "transfer-" + seal(draft["plan"]) + ".json",
                 "missing binding, reconcile private state")
            self.first_transfer = draft["plan"]

    def first_receipt(self, cmd, token, scope):
        # Before the first intent allow a fresh config preview for the same
        # locations and issue inventory. Older receipts pin only the full token.
        key = seal(scope)
        if hasattr(self, "initial"):
            action, prior, *keys = self.initial
            need(action == cmd and (keys == [key] if keys else prior == token),
                 "resume the original selection")
        return [cmd, token, key]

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
        need(req.get("config") or req.get("issues") or req.get("refuse") is True or
             (self.data and self.data["config"] and "config" in req and req["config"] is None),
             "select each location explicitly")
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
                                  for f in self.files(folder).values()]
            info["issues"] = selection
        info["token"] = seal([self.head, info] if self.data else info)
        return info

    def bind(self, req, preview=False):
        info = self.preview(req)
        cfg, issue = info["config"], info["issues"]
        first = self.first_receipt("bind", info["token"], [cfg and cfg["path"], issue])
        if preview:
            return info
        need(req.get("operator") is True and req.get("token") == info["token"],
             "confirm the displayed selection")
        if not hasattr(self, "lock_fd"):
            self.lock(first)
            return self.bind(req)
        current = self.data
        obj = dict(current) if current else {"v": 1, "id": secrets.token_hex(16), "clone": self.identity}
        old = obj.get("issues")
        if old:
            need(issue and issue["inode"] == old["inode"] and issue["path"] == old["path"],
                 "use drained transfer or return for the active store")
            self.marker(Path(old["path"]), old)
        elif issue:
            old = {"path": issue["path"], "inode": issue["inode"], "store": secrets.token_hex(16)}

        obj.update(config=None if not cfg else {"path": cfg["path"], "inode": cfg["inode"],
                   "hash": digest(cfg["text"].encode())},
                   committed=digest(encode(info["committed"])), issues=old)
        if issue:
            obj["highest"] = self.highest(int(f["name"].partition("-")[0]) for f in issue["files"])
            save(self.pending, {"head": self.head, "binding": obj}, True)
            return self.finish_binding()
        self.data = obj
        self.persist()
        return self.resolve({})

    def finish_binding(self, recovering=False):
        # The operator already confirmed this exact intent. Never claim a
        # different directory or overwrite a marker if a competing clone won.
        intent = decode(read(self.pending, True))
        obj = intent["binding"]
        need(obj["clone"] == self.identity and (not self.data or obj["id"] == self.data["id"]))
        dest = obj["issues"]
        path = Path(dest["path"])
        need(self.target(str(path), True)["inode"] == dest["inode"])
        generation = seal(intent)
        if intent["head"] != self.head:
            need(self.data and self.data["generation"] == generation, "stale confirmation")
            result = self.resolve({}, recovering=recovering)
            self.pending.unlink()
            return result
        marker, journal = path / OWNER, path / JOURNAL
        if not present(marker):
            need((not self.data or not self.data["issues"]) and not present(journal), "missing marker")
            save(marker, {"store": dest["store"], "binding": obj["id"]}, True)
        self.data = obj
        self.marker(path, dest)
        if "checkpoint" not in dest:
            log = {"store": dest["store"], "entries": []}
            if present(journal):
                need(decode(read(journal, True)) == log, "foreign or restored journal")
            else:
                save(journal, log, True)
            dest.update(checkpoint=seal(log), count=0)
        result = self.resolve({}, recovering=recovering)
        self.persist(generation)
        self.pending.unlink()
        return result

    def binding(self, req):
        if hasattr(self, "lock_fd"):
            self.pinned()
        data = self.data
        expected = os.getenv("TITUSKIRCH_PROJECT_BINDING")
        if expected or req.get("worker") or os.getenv("TITUSKIRCH_PROJECT_STATE"):
            need(data and os.getenv("TITUSKIRCH_PROJECT_STATE") and data["id"] == expected,
                 "pass the confirmed project state and binding to each worker")
        if data and data["issues"]:
            store = data["issues"]
            need(self.target(store["path"], True)["inode"] == store["inode"], "replaced store")
            self.marker(Path(store["path"]), store)
            return self.history()

    def resolve(self, req, *, recovering=False):
        self.binding(req)
        data = self.data
        if not data:
            if self.candidate and present(self.candidate):
                need(req.get("inspect"), "confirm or refuse the sibling before using it")
                return {"mode": "unconfirmed", "candidate": str(self.candidate)}
            return {"mode": "ordinary"}
        cfg, issue = data["config"], data["issues"]
        if cfg:
            try:
                need(self.target(cfg["path"], False)["inode"] == cfg["inode"] and
                     digest(read(Path(cfg["path"]))) == cfg["hash"] and
                     seal(self.committed()) == data["committed"],
                     "config changed, preview the alternatives again")
            except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
                if not recovering:
                    raise
                return {"mode": "unconfirmed", "reconfirm": True}
        result = {"mode": "external" if cfg or issue else "ordinary", "id": data["id"],
                  "state": str(self.root), "config": cfg and cfg["path"],
                  "issues": issue and issue["path"]}
        if cfg or issue:
            folder = Path(cfg["path"]).parent if cfg else self.root
            result.update(main=str(self.main or self.common),
                          records=str(folder / ".tituskirch-skills.records.json"))
        else:
            result["revision"] = self.head
        return result

    def resolver(self, *args):
        path = Path(__file__).with_name("resolve-config.sh")
        raw = subprocess.check_output(["sh", path, *args], stderr=subprocess.PIPE)
        # A pre-cutover resolver prints nothing on a successful, empty committed read.
        return {} if not raw.strip() and "--committed-only" in args else decode(raw)

    def local_policies(self):
        yield self.resolver("--committed-only")
        if Path(os.fsdecode(git("rev-parse", "--absolute-git-dir")[:-1])) != self.common:
            yield self.resolver("--committed-only", "--repo", str(self.main or self.common))

    def preferences(self, info, check=True):
        name = info["config"]
        cfg = self.resolver("--document", name) if name else None
        if check:
            for doc in ([cfg] if name else self.local_policies()):
                owners = [doc.get(k) or {} for k in ("issue", "work")]
                dirs = {s.get("local", {}).get("dir") for s in owners} - {None}
                need(len(dirs) <= 1, "resolve conflicting tracker paths")
                if name and any(s.get("tracker") == "local" for s in owners):
                    need(info["issues"], "confirm an external issue store")
        return cfg

    def repo_dir(self):
        need(self.main)
        cfg = self.resolver("--repo", str(self.main), "--committed-only", "--revision", "HEAD")
        dirs = {(cfg.get(k) or {}).get("local", {}).get("dir") for k in ("issue", "work")}
        dirs.discard(None)
        need(len(dirs) <= 1, "resolve conflicting tracker paths")
        return (self.main / (dirs.pop() if dirs else ".agents/issues")).resolve()

    def destination(self, req):
        # The request names roles, never the ID or effective URLs to trust.
        spec = req["destination"]
        base = spec["base"]
        need(isinstance(base, str) and not base.startswith("-"))
        git("check-ref-format", "refs/heads/" + base)
        dest = {"base": base}
        for role in ("fetch", "push"):
            choice = spec[role]
            need(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*", choice["remote"]))
            need(choice["provider"] in ("github", "gitlab"))
            found = self.resolver("--forge", "--role", role, "--provider", choice["provider"],
                                  "--remote", choice["remote"], "--single-url",
                                  *(("--target", choice["target"]) if "target" in choice else ()))
            # Keep each invocation's checkout-bound fingerprint local to its resolver.
            # Approval instead pins both effective URLs (including push rewrites) per clone.
            dest[role] = {key: found[key] for key in
                          ("provider", "host", "repository", "id", "remote")}
            need(found["fingerprint"] and found["remote"] == choice["remote"])
            dest[role]["urls"] = self.identity["remote"]
        need(digest(git("remote", "-v")) == self.identity["remote"], "changed effective remotes")
        return dest

    def tip(self, req):
        tips = set(git("for-each-ref", "--format=%(objectname)", "refs/remotes").decode().split())
        if "governing" in req:
            need(req["governing"] in tips, "refresh the pushed base")
            return req["governing"]
        need(len(tips) <= 1, "specify the verified pushed base")
        return next(iter(tips), None)

    def policies(self, sha):
        if sha:
            yield self.resolver("--committed-only", "--revision", sha)
        yield from self.local_policies()
        if self.data["config"]:
            yield self.resolver("--document", self.data["config"]["path"])

    def allowed(self, sha, mode, claim=False):
        need(sha, "missing pushed base")
        if self.data.get("grants", {}).get(mode) != self.data["issues"]["store"]:
            return False
        for policy in self.policies(sha):
            work = policy.get("work", {})
            if work is False:
                return False
            labels = work.get("labels", {})
            refine = work.get("refine", {})
            if (not isinstance(refine, dict) or refine.get(mode, True) is not True
                    or labels.get("awaitingApproval") is False
                    or claim and labels.get("refining") is False):
                return False
        return True

    @staticmethod
    def disabled(policies, *required):
        off = set()
        for policy in policies:
            work = policy.get("work", {})
            need(work is not False, "work disabled")
            off.update(k for k, v in work.get("labels", {}).items() if v is False)
        need(off.isdisjoint(required), "required work mechanism disabled")
        return off

    def governed(self, dest, *steps, mode=None, claim=False):
        ref = "refs/remotes/" + dest["fetch"]["remote"] + "/" + dest["base"]
        sha = git("rev-parse", "--verify", ref + "^{commit}").decode().strip()
        if mode:
            need(self.allowed(sha, mode, claim), "refinement needs a store grant and no refusal")
        else:
            return sha, self.disabled(self.policies(sha), "approved", *steps)

    def identity_of(self, number):
        s = self.files()[number].stat()
        return [s.st_dev, s.st_ino, s.st_mtime_ns, s.st_ctime_ns]

    def proof(self, doc):
        number = doc["number"]
        a = self.data.get("authority", {}).get(str(number))
        if a and a["store"] == self.data["issues"]["store"] and a["project"] == self.data["id"] and \
           a["hash"] == doc["hash"] and a["file"] == self.identity_of(number):
            return a
        return {}

    def authority(self, doc):
        proof = self.proof(doc)
        return proof if "revision" in proof else {}

    def visible(self, doc):
        return {**doc, "adopted": bool(self.authority(doc))}

    def remember(self, number, auth, raw_hash):
        self.data["highest"] = max(self.data.get("highest", 0), number)
        key = str(number)
        if auth:
            self.data.setdefault("authority", {})[key] = {
                **auth, "store": self.data["issues"]["store"], "project": self.data["id"],
                "hash": raw_hash, "file": self.identity_of(number)}
        else:
            self.data.get("authority", {}).pop(key, None)

    def act(self, req, submit):
        action = req["action"]
        store = self.data["issues"]["store"]
        plan = {"store": store, "binding": self.data["id"], "action": action}
        grant = re.fullmatch(r"(grant|revoke)-(append|replaceBody)", action)
        if grant:
            plan["active"] = self.data.get("grants", {}).get(grant[2]) == store
        else:
            need(action in ("adopt", "approve", "adopt-approve", "revoke"))
            num = positive(req["number"])
            path = self.files()[num]
            raw = read(path)
            doc = issue(raw, num)
            need(doc["hash"] == req["expected"])
            auth = self.proof(doc)
            plan.update(issue=self.visible(doc), file=self.identity_of(num))
            if action != "revoke":
                need(not doc["held"], "held issue")
                need("lease" not in auth, "return the claim first")
                need(str(num) not in self.data.get("links", {}), "reconcile linked work first")
            if action == "approve":
                need(auth, "adopt this revision first")
            if action.endswith("approve"):
                need(doc["state"] in (None, "approved", "awaitingApproval", "changesRequested"))
                plan["destination"] = self.destination(req)
                plan["governing"], off = self.governed(plan["destination"], doc["state"])
                plan["state"] = "approved"
                if "needs triage" in doc["labels"] and "needsTriage" not in off:
                    plan["remove"] = "needs triage"
        plan["token"] = seal([self.head, plan])
        if not submit:
            return plan
        self.writable(req)
        need(req.get("operator") is True and req["token"] == plan["token"],
             "confirm the displayed action")
        if grant:
            grants = self.data.setdefault("grants", {})
            if grant[1] == "grant":
                grants[grant[2]] = store
            else:
                grants.pop(grant[2], None)
            self.persist()
            return {"action": action}
        need(read(path) == raw and self.identity_of(num) == plan["file"])
        next_auth = {} if action == "revoke" else {"revision": doc["revision"]}
        # Revocation leaves only the owner's proof for returning a live claim.
        if "lease" in auth:
            next_auth = {"lease": auth["lease"]}
        if action.endswith("approve"):
            next_auth["approval"] = plan["destination"]
            updated = raw if doc["state"] == "approved" else field(raw, "state", "approved")
            if "remove" in plan:
                updated = field(updated, "labels", [x for x in doc["labels"] if x != plan["remove"]])
            if updated != raw:
                return self.write(req, "state", path, num, raw, updated, next_auth)
        self.remember(num, next_auth, doc["hash"])
        self.persist()
        return self.visible(doc)

    def check(self, doc, req, to=None):
        need(doc["hash"] == req["expected"] and not doc["held"], "changed or held issue")
        auth = self.authority(doc)
        need(auth.get("approval") and auth["approval"] == self.destination(req),
             "approval missing or destination changed")
        self.governed(auth["approval"], doc["state"], to)
        return {"approved": True, "revision": auth["revision"]}

    def writable(self, req):
        self.preferences(self.resolve(req))
        self.locked(req)

    def locked(self, req):
        need(self.data and self.data["id"] == req["binding"] and self.data["issues"])
        run = req["run"]
        need(isinstance(run, str) and re.fullmatch(r"[a-zA-Z0-9._-]+", run))
        self.owner(req, self.common, "store")
        need(decode(read(self.path, True)) == self.data, "binding changed during write")

    def owner(self, req, base, lock):
        owner = base / "tituskirch-skills/work" / (lock + ".lock") / "owner"
        need(owner.resolve() == owner)
        record = distinct([s.split("=", 1) for s in read(owner).decode().splitlines()])
        run = req.get("treeRun", req["run"]) if lock == "tree" else req["run"]
        need(run and record["host"] == os.uname().nodename and record["run"] == run and
             record["refreshed"].isdigit(), "required lock lost")

    def history(self):
        store = self.data["issues"]
        journal = Path(store["path"]) / JOURNAL
        log = decode(read(journal, True))
        need(log["store"] == store["store"] and isinstance(log["entries"], list))
        entries = log["entries"]
        count = store["count"]
        need(len(entries) in (count, count + 1) and
             seal({**log, "entries": entries[:count]}) == store["checkpoint"],
             "missing or altered journal, history unknown")
        if len(entries) > count:
            last = entries[-1]
            need(last["outcome"] in ("intent", "complete", "not-applied") and
                 encode({**last, "outcome": "intent"}) == encode(self.data.get("writing")),
                 "unrecognized journal changes")
        return log

    def highest(self, numbers):
        data = self.data or {}
        last = max(data.get("highest", 0), max(numbers, default=0))
        if data.get("issues"):
            # Older bindings may only have evidence in the journal or private records.
            log = self.history()
            for entry in log["entries"]:
                if entry["outcome"] == "complete" or entry["before"] is not None:
                    last = max(last, entry["number"])
            for name in log.get("origin", {}).get("hashes", {}):
                last = max(last, int(name.partition("-")[0]))
            for key in ("authority", "links"):
                last = max(last, max(map(int, data.get(key, {})), default=0))
        return last

    def files(self, directory=None):
        directory = directory or Path(self.data["issues"]["path"])
        files = {}
        for file in sorted(directory.glob("*.md")):
            match = re.fullmatch(r"([0-9]{4,})-[a-zA-Z0-9_.-]+\.md", file.name)
            need(match, "unexpected file in issue directory")
            num = positive(int(match[1]))
            need(num not in files, "duplicate issue number")
            safe(file)
            files[num] = file
        return files

    def recovery_log(self, req):
        # Only settle pinned evidence. Config drift must not block reconfirmation.
        log = self.binding(req)
        self.locked(req)
        return log

    def recover(self, req):
        log = self.recovery_log(req)
        pending = self.data.get("writing")
        if not pending:
            return {"outcome": "idle"}
        store = self.data["issues"]
        folder = Path(store["path"])
        path = folder / pending["file"]
        number = pending["number"]
        files = self.files()
        need(files.get(number, path) == path, "issue path changed")
        current = digest(read(path)) if present(path) else None
        need(current in (pending["before"], pending["after"]),
             "outside edit, preserve both and reconcile")
        applied = current == pending["after"]
        outcome = "complete" if applied else "not-applied"
        result = {**pending, "outcome": outcome}
        entries = log["entries"]
        if len(entries) == store["count"]:
            need(not applied, "missing journal intent")
            entries.append(result)
        else:
            need(entries[-1]["outcome"] in ("intent", outcome), "history and issue disagree")
            entries[-1] = result
        save(folder / JOURNAL, log)
        need(self.recovery_log(req) == log, "journal changed during recovery")
        need((digest(read(path)) if present(path) else None) == current,
             "outside edit after replacement")
        store.update(checkpoint=seal(log), count=len(entries))
        self.data.pop("writing")
        next_auth = self.data.pop("next", {})
        if applied:
            self.remember(number, next_auth, current)
        self.persist()
        return {"outcome": outcome, "seq": result["seq"]}

    def write(self, req, cmd, path, number, before, after, next_auth=None):
        self.writable(req)
        store = self.data["issues"]
        log = self.history()
        need(not self.data.get("writing") and after != before)
        intent = {"seq": store["count"] + 1, "number": number, "file": path.name,
                  "transition": cmd, "prior": before.decode() if before else None,
                  "before": digest(before) if before else None, "after": digest(after),
                  "time": int(time.time()), "run": req["run"], "outcome": "intent",
                  "claim": req.get("claim")}
        claim = intent["claim"]
        need(claim is None or re.fullmatch(r"[A-Za-z0-9._:-]+", claim))
        # Save only an intent until the bytes are verified. No recovery path
        # ever replays a proposed edit, including an interrupted create.
        self.data["writing"] = intent
        self.data["next"] = next_auth or {}
        self.persist()
        self.writable(req)
        log["entries"].append(intent)
        save(path.parent / JOURNAL, log)
        self.writable(req)
        need(self.files().get(number) == (path if before else None))
        need((read(path) if present(path) else None) == before, "issue changed before replacement")
        atomic(path, after, before is None)
        need(self.recover(req)["outcome"] == "complete")
        self.writable(req)
        result = issue(read(path), number)
        need(result["hash"] == intent["after"], "outside edit at final read")
        return self.visible(result)

    def station(self, req, n, station="implement"):
        self.owner(req, self.common, f"{station}/{n}")
        if station == "implement":
            self.owner(req, Path(os.fsdecode(git("rev-parse", "--absolute-git-dir")[:-1])), "tree")

    @staticmethod
    def contributor(auth, run):
        if auth.setdefault("author", run) != run and run not in auth.get("resubmitters", []):
            auth["resubmitters"] = auth.get("resubmitters", []) + [run]

    def transition(self, req, doc, raw, path):
        current, to = doc["state"], req["to"]
        need(req["from"] == current and not doc["held"], "held or stale lifecycle")
        n, run = doc["number"], req["run"]
        auth = dict(self.proof(doc))
        claim = auth.get("lease")
        release = current in ("implementing", "refining") and claim and to == claim["from"]
        need("revision" in auth or release, "adopt a displayed revision before claiming it")
        def submit(head):
            auth["submitted"] = head
            self.contributor(auth, run)

        if "resubmit" in req:
            need(current == to == "awaitingReview" and req["resubmit"] == auth["submitted"])
            result = self.link_work("reconcile", req)
            commits = result["commits"]
            head = commits[-1]
            # Only a verified rebase can change a PR head without growing its series.
            need(not result["shared"] and result.get("pr") == "open" and
                 head != auth["submitted"] and any(
                     prior["commits"][-1] == auth["submitted"] and prior.get("pr") == "open" and
                     prior["request"] == result["request"] and prior["baseSha"] != result["baseSha"] and
                     len(prior["commits"]) == len(commits) for prior in result["history"]),
                 "expected a verified replay of the submitted request")
            # Replace only the private head. No issue edit, new round or review credit.
            self.writable(req)
            self.station(req, n)
            need(self.files()[n] == path and read(path) == raw and self.authority(doc) == auth)
            submit(head)
            self.data["authority"][str(n)] = auth
            self.persist()
            return dict(self.visible(doc), submitted=head)

        review = current == "awaitingReview"
        refine = to == "refining" or current == "refining"
        self.station(req, n, "review" if review else "refine" if refine else "implement")
        if not review:
            if release:
                need(claim["destination"] == self.destination(req), "claim destination changed")
            elif not refine:
                self.check(doc, req, to)
            if to in ("implementing", "refining"):
                need(current in ((None, "awaitingApproval") if refine else ("approved", "changesRequested")))
                dest = self.destination(req) if refine else auth["approval"]
                if refine:
                    self.governed(dest, mode="append", claim=True)
                claim = {"run": run, "from": current, "destination": dest}
                name = req.get("assignee")
                if name and not doc["assignee"]:
                    need(isinstance(name, str) and name.isprintable())
                    raw_out = field(raw, "assignee", name)
                    claim["assigned"] = name
                else:
                    raw_out = raw
                auth["lease"] = claim
            else:
                claim = auth.pop("lease")
                need(current in ("implementing", "refining") and claim["run"] == run)
                need(to == claim["from"] or (not refine and to in ("blocked", "escalated", "awaitingReview")))
                if to == "awaitingReview":
                    result = self.link_work("reconcile", req, to)
                    need(result["shared"] or result.get("pr") == "open")
                    head = result["commits"][-1]
                    need(auth.get("reviewed") != head, "no new work to review")
                    submit(head)
                if "assigned" in claim:
                    need(claim["assigned"] == doc["assignee"])
                    raw_out = field(raw, "assignee", None)
                else:
                    raw_out = raw
        else:
            need(to in ("accepted", "changesRequested", "escalated") and
                 run != auth["author"] and run not in auth.get("resubmitters", []))
            result = self.link_work("reconcile", req, to)
            need(result["commits"][-1] == auth["submitted"] and
                 (result["shared"] or result.get("pr") == "open"), "unreviewed or landed replacement")
            body = req["feedback"].strip()
            count = auth.get("round", 0) + 1
            need(body and positive(req["round"]) == count and
                 not re.search(r"^## AI review — round ", body, re.M))
            auth.update(reviewed=auth["submitted"], round=count)
            raw_out = raw + f"\n\n## AI review — round {count}\n\n{body}\n".encode()
        changed = field(raw_out, "state", to)
        need(issue(changed, n)["state"] == to)
        return self.write({**req, "claim": run}, to or "release", path, n, raw, changed,
                          auth if "revision" in auth else {})

    def store(self, cmd, req):
        if cmd == "recover":
            return self.recover(req)
        active = self.resolve(req)
        need(active.get("issues"), "confirm the issue store first")
        need("writing" not in self.data, "reconcile interrupted write")
        if cmd == "can-append":
            return {"binding": self.data["id"], "allowed": self.allowed(self.tip(req), "append")}
        if cmd in ("plan", "authorize"):
            return self.act(req, cmd == "authorize")
        if cmd == "history":
            return self.history()
        files = self.files()
        if cmd == "list":
            return {"issues": [self.visible(issue(read(path), num)) for num, path in files.items()]}
        if cmd == "create":
            self.writable(req)
            policies = list(self.policies(self.tip(req)))
            need(all(doc.get("issue") is not False for doc in policies),
                 "issue intake disabled")
            number = self.highest(files) + 1
            raw = create(req, number)
            parsed = issue(raw, number)
            if parsed["held"]:
                need(req.get("confirmHold") is True)
                self.disabled(policies, "hold")
            path = Path(active["issues"]) / f'{number:04}-{req["slug"]}.md'
            return self.write(req, cmd, path, number, None, raw, {"revision": parsed["revision"]})
        number = positive(req["number"])
        path = files[number]
        raw = read(path)
        doc = issue(raw, number)
        if cmd == "read":
            return self.visible(doc)
        if cmd == "check":
            return self.check(doc, req)
        self.writable(req)
        need(req["expected"] == doc["hash"], "issue changed, read again")
        if cmd == "transition":
            return self.transition(req, doc, raw, path)
        if cmd == "refine":
            need(str(number) not in self.data.get("links", {}), "reconcile linked work first")
            auth = self.authority(doc)
            need(auth and not doc["held"] and
                 doc["state"] in (None, "refining", "awaitingApproval", "approved"))
            mode = req["mode"]
            need(mode in ("append", "replaceBody") and req["body"].strip())
            dest = self.destination(req)
            need(auth.get("approval", dest) == dest, "destination changed")
            self.governed(dest, mode=mode, claim=doc["state"] == "refining")
            body = (doc["body"] + "\n\n" if mode == "append" else "") + req["body"]
            front = raw.decode().removesuffix(doc["body"])
            next_raw = field((front + body).encode(), "state", "awaitingApproval")
            self.owner(req, self.common, f"refine/{number}")
            if doc["state"] == "refining":
                lease = auth["lease"]
                need(lease["run"] == req["run"] and lease["destination"] == dest)
                if "assigned" in lease:
                    need(lease["assigned"] == doc["assignee"])
                    next_raw = field(next_raw, "assignee", None)
            new = issue(next_raw, number)
            need(new["revision"] != doc["revision"])
            return self.write(req, cmd, path, number, raw, next_raw, {"revision": new["revision"]})
        if cmd == "hold":
            need(req.get("operator") is True and type(req["held"]) is bool and
                 req["held"] != doc["held"], "operator confirmation required")
            self.disabled(self.policies(self.tip(req)), "hold")
            new = [t for t in doc["labels"] if t.casefold() != "ai: hold"]
            if req["held"]:
                new.append("ai: hold")
            return self.write(req, cmd, path, number, raw, field(raw, "labels", new), self.proof(doc))
        need(False, "unknown store operation")

    def link_source(self, *args):
        return git("--no-lazy-fetch", "--no-replace-objects", "-c", "core.fsmonitor=false", *args)

    def private_check(self, path, doc, text, branch=False):
        n = doc["number"]
        # Also recognize titles and issue filenames converted into branch slugs.
        def words(value):
            return " ".join(re.findall(r"[^\W_]+", value.casefold()))

        flat = " " + words(text) + " "
        secrets = [doc["title"], path.stem.split("-", 1)[1], doc["body"],
                   self.data["id"], self.data["issues"]["store"], str(self.root),
                   str(path.parent), doc["hash"], doc["revision"], doc["approvedRevision"]]
        if self.data["config"]:
            secrets.append(self.data["config"]["path"])
        secrets.extend(s for s in doc["body"].splitlines() if len(words(s)) >= 4)
        pattern = rf"(?:#\s*|\b(?:issue|local|ticket|refs?)[\W_]*|(?<![a-z0-9])0+)0*{n}(?!\d)"
        if branch:
            pattern += rf"|(?<![a-z0-9]){n}(?![a-z0-9])"
        need(not re.search(pattern + r"|\.tkstack|\b(?:approved|approval|changesRequested|"
                 r"awaitingReview|review history|brief record)\b", text, re.I)
             and not any(words(s) and " " + words(s) + " " in flat for s in secrets),
             "private material in proposed source work")

    def link_patch(self, path, doc, parent, commit=None, message=None):
        git = self.link_source
        if commit:
            headers, _, message = git("cat-file", "commit", commit).decode().partition("\n\n")
            need([s[7:] for s in headers.splitlines() if s.startswith("parent ")] == [parent],
                 "unexpected source ancestry")
        need(isinstance(message, str) and message.strip())
        diff = ("diff", "--no-relative", "--no-ext-diff", "--no-textconv", "--no-renames",
                "--ignore-submodules=none", "--submodule=short", "--no-color", "--full-index", "-U0", parent,
                commit if commit else "--cached", "--")
        patch = git(*diff)
        need(patch and b"\nBinary files " not in patch, "expected inspectable source changes")
        names = git(*diff[:1], "--name-only", "-z", *diff[1:]).decode()
        added = "\n".join(s[1:] for s in patch.decode().split("\n") if s.startswith("+"))
        self.private_check(path, doc, "\n".join([message, names, added]))
        return digest(encode([message.strip(), digest(patch)]))

    def link_work(self, cmd, req, to=None):
        active = self.resolve(req)
        need(active.get("issues") and "writing" not in self.data)
        number = positive(req["number"])
        path = self.files()[number]
        doc = issue(read(path), number)
        need(not doc["held"] and req["expected"] == doc["hash"])
        auth = self.authority(doc)
        dest = self.destination(req)
        need(auth.get("approval") and encode(auth["approval"]) == encode(dest),
             "missing approval or changed code destination")
        self.governed(dest, doc["state"], to)
        doc["approvedRevision"] = auth["revision"]
        identity = dict(store=self.data["issues"]["store"], number=number,
                        revision=auth["revision"], destination=dest)
        links = self.data.get("links", {})
        key = str(number)
        old = links.get(key)
        git = self.link_source

        def sha(value):
            need(re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", value))
            need(git("rev-parse", "--verify", value + "^{commit}").decode().strip() == value)
            return value

        def tip(ref):
            return sha(git("rev-parse", "--verify", "--end-of-options", ref).decode().strip())

        def ancestor(start, end):
            git("merge-base", "--is-ancestor", start, end)

        fetch, source, base = dest["fetch"], dest["push"], dest["base"]
        remote = "refs/remotes/" + fetch["remote"] + "/" + base
        planning = cmd == "link-plan" and "prText" not in req
        if old is None:
            need(planning, "missing linkage")
            shared = req["shared"]
            branch = req["branch"]
            need(type(shared) is bool and shared == (branch == base))
            if shared:
                need(all(fetch[k] == source[k] for k in ("provider", "host", "repository", "id")))
            old = dict(**identity, branch=branch, shared=shared, baseSha=tip(remote),
                       commits=[], offset=0, history=[])
        need(all(encode(old[k]) == encode(v) for k, v in identity.items()), "linkage changed")
        link = dict(old)
        shared, branch, commits = old["shared"], old["branch"], old["commits"]
        self.private_check(path, doc, branch, True)
        if planning:
            need(req["branch"] == branch and req["shared"] is shared and "landed" not in old)
            need(req["baseSha"] == tip(remote))
            git("check-ref-format", "refs/heads/" + branch)
            if "message" not in req:
                need(not any(k in req for k in ("push", "pr", "commits", "rebase")))
                return dict(branch=branch, shared=shared, baseSha=req["baseSha"])
        head = commits[-1] if commits else None
        if cmd == "linkage":
            if doc["state"] == "awaitingReview":
                return dict(old, submitted=auth["submitted"])
            return old
        pending = old.get("pending")
        rebase = req.get("rebase") is True
        if planning or "commits" in req:
            need(cmd == ("link-plan" if planning else "link") and "push" not in req and
                 "pr" not in req and "prText" not in req)
            need(git("symbolic-ref", "HEAD").decode().strip() == "refs/heads/" + branch)
            local = tip("HEAD")
            offset, start = old["offset"], old["baseSha"]
            if planning:
                need(not rebase and "commits" not in req)
                if shared and old.get("push"):
                    offset, start = len(commits), tip(remote)
                    ancestor(head, start)
                need(start == req["baseSha"])
                need(local == (head if len(commits) > offset else start), "unlinked local work")
                plan = dict(parent=local, patch=self.link_patch(path, doc, local, message=req["message"]))
                need(not pending or pending == plan)
                link.update(pending=plan)
            else:
                new = req["commits"]
                need(isinstance(new, list) and new and new[-1] == local)
                if rebase:
                    need(not pending and not (shared and old.get("push")))
                    parent = req["baseSha"]
                    need(parent == tip(remote) and parent != start and len(new) == len(commits) - offset)
                    ancestor(start, parent)
                    for before, after in zip(commits[offset:], new):
                        need(self.link_patch(path, doc, start, before) ==
                             self.link_patch(path, doc, parent, sha(after)), "rebase changed work")
                        start, parent = before, after
                    link.update(baseSha=req["baseSha"], commits=commits[:offset] + new)
                elif pending:
                    need(new == [local] and self.link_patch(path, doc, pending["parent"], local)
                         == pending["patch"], "commit differs from plan")
                    if shared and old.get("push"):
                        link.update(offset=len(commits), baseSha=pending["parent"])
                    link.pop("pending")
                    link.update(commits=commits + new)
                else:
                    need(new == [head], "unplanned commit")
                    return old
                if rebase or old.get("push"):
                    link["history"] = old["history"] + [{k: v for k, v in old.items()
                        if k in ("baseSha", "commits", "push", "pr", "prText", "request")}]
                for k in ("push", "pr", "prText"):
                    link.pop(k, None)
        else:
            need(head and not pending and not rebase, "incomplete linkage")
            if cmd == "link-plan":
                need(not shared and "push" not in req and "pr" not in req)
                text = req["prText"]
                self.private_check(path, doc, text["title"] + "\n" + text["body"])
                link["prText"] = digest(encode([text["title"], text["body"]]))
                need(old.get("prText", link["prText"]) == link["prText"])
            else:
                push = req["push"]
                actual = sha(push["head"])
                need(encode(push) == encode(dict(source=source, branch=branch, head=actual)))
                if shared:
                    need("pr" not in req and tip(remote) == actual)
                    ancestor(head, actual)
                    if "push" not in old:
                        need(actual == head, "verify exact initial push")
                else:
                    need(actual == head)
                link["push"] = dict(push, head=head)
                if "pr" in req:
                    pr = req["pr"]
                    text = digest(encode([pr["title"], pr["body"]]))
                    need(not shared and pr["base"] == base and old["prText"] == text)
                    self.private_check(path, doc, pr["title"] + "\n" + pr["body"])
                    need(encode(pr["target"]) == encode(fetch) and
                         all(encode(pr[k]) == encode(push[k]) for k in push))
                    need(positive(pr["number"]) == old.get("request", pr["number"]))
                    link.update(request=pr["number"], pr=pr["state"])
                    if pr["state"] == "merged":
                        landed = sha(pr["landed"])
                        need(landed != old["baseSha"])
                        ancestor(old["baseSha"], landed)
                        ancestor(landed, tip(remote))
                        if git("merge-base", head, landed).decode().strip() != head:
                            # For squash merges require the exact aggregate source delta.
                            diff = ("diff", "--no-relative", "--no-ext-diff", "--no-textconv",
                                    "--no-renames", "--full-index", "--binary", "--ignore-submodules=none")
                            need(git(*diff, landed + "^", landed) == git(*diff, old["baseSha"], head))
                        link["landed"] = landed
                    else:
                        need(pr["state"] == "open" and "landed" not in pr)
                else:
                    need("pr" not in old and (shared or cmd == "link"))
                need(all(link[k] == old[k] for k in ("push", "landed") if k in old))
                if cmd == "reconcile":
                    need(link == old, "record verified publication first")
                    since = req.get("since")
                    need(since is None or since in commits, "unknown prior issue head")
                    return dict(link, range=commits[commits.index(since)+1:] if since else commits,
                                tip=actual)
        need("landed" not in old or old == link)
        self.writable(req)
        need(self.files()[number] == path and digest(read(path)) == doc["hash"] and
             self.authority(doc) == auth)
        if link != old:
            state = doc["state"]
            if "landed" in link:
                self.station(req, number, "review")
                need(state in ("awaitingReview", "accepted") and
                     old.get("pr") == "open" and head == auth["submitted"])
            else:
                self.station(req, number)
                if state == "implementing":
                    need(auth["lease"]["run"] == req["run"], "different implementation lease")
                else:
                    need(state == "awaitingReview" and not shared and not planning)
                    if rebase:
                        need(old.get("pr") == "open" and head == auth["submitted"])
                    else:
                        need("pr" not in old and head != auth["submitted"])
                self.contributor(auth, req["run"])
            self.data["links"] = {**links, key: link}
            self.persist()
        return link

    @staticmethod
    def validate_records(obj):
        need(obj.keys() <= {"$schema", "featuresOffered", "declinedProductSkills", "syncTemplate"})
        need(isinstance(obj.get("$schema", ""), str))
        version = r"[0-9]+\.[0-9]+\.[0-9]+"
        if "featuresOffered" in obj:
            need(re.fullmatch(version, obj["featuresOffered"]), "invalid featuresOffered")
        ids = obj.get("declinedProductSkills", [])
        need(isinstance(ids, list) and all(re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", i)
             for i in ids) and len(ids) == len(set(ids)), "invalid declinedProductSkills")
        if "syncTemplate" in obj:
            sync = obj["syncTemplate"]
            need(sync.keys() <= {"tag", "deviations"} and re.fullmatch("v" + version, sync["tag"]))
            changes = sync.get("deviations", [])
            need(isinstance(changes, list))
            for d in changes:
                need(d.keys() == {"item", "reason", "verdict", "revision"} and
                     all(isinstance(d[k], str) and d[k] for k in ("item", "reason")) and
                     d["verdict"] in ("skip", "keep") and re.fullmatch("v" + version, d["revision"]))
        return obj

    def record_inputs(self, req):
        project = self.resolve({})
        need(project["mode"] == "external" and project["id"] == req["id"])
        if "value" in req:
            self.preferences(project)
        need(os.path.samestat(os.fstat(self.lock_fd), self.root.stat()) and
             decode(read(self.path, True)) == self.data, "binding changed")
        path = Path(project["records"])
        cfg = project["config"]
        need(str(path) != cfg and self.outside(path) == path, "unsafe records path")
        safe(path.parent, True)

        # Pin both blobs to one main revision, even from a linked worktree.
        def source(*args):
            return self.link_source("-C", project["main"], *args)

        rev = source("rev-parse", "--revs-only", "HEAD").decode().strip()
        names = [path.name]
        if not cfg:
            names.extend(".tituskirch-skills." + ext for ext in ("json", "yaml", "yml"))
        base, legacy = {}, None
        if rev:
            rows = source("ls-tree", "-z", "--full-tree", rev, "--", *names)
            for row in rows.split(b"\0")[:-1]:
                head, name = row.decode().split("\t")
                need(head.startswith(("100644 blob ", "100755 blob ")), "unsafe committed file")
                if name.endswith(".json"):
                    obj = decode(source("cat-file", "blob", rev + ":" + name).decode())
                else:
                    obj = self.resolver("--document", "--repo", project["main"], "--revision", rev)
                if name == path.name:
                    base = self.validate_records(obj)
                else:
                    need(legacy is None, "ambiguous committed config")
                    legacy = obj
        if cfg:
            file = Path(cfg)
            raw = read(file)
            need(digest(raw) == self.data["config"]["hash"], "config changed")
            ext = file.suffix[1:]
            legacy = self.resolver("--document", "--format", ext, cfg) if ext in ("yml", "yaml") \
                else decode(raw.decode())

        context = seal([req["key"], project, self.data, rev, base, legacy, cfg and file.stat().st_mode,
                        stamp(path.parent), path.parent.stat().st_mode])
        raw, identity = None, None
        if present(path):
            raw = read(path, True)
            need(not cfg or not path.samefile(cfg), "records alias config")
            identity = [stamp(path), path.stat().st_mode, digest(raw)]
        return path, raw, base, legacy or {}, context, seal([context, identity])

    def records(self, req):
        key = req["key"]
        owners = {"featuresOffered", "syncTemplate"}
        need(key in owners or key == "declinedProductSkills")
        write = "value" in req
        need(req.keys() == ({"id", "key", "token", "value"} if write else {"id", "key"}))
        path, raw, base, legacy, context, token = self.record_inputs(req)
        private = {} if raw is None else decode(raw.decode())
        old = self.validate_records({k: legacy[k] for k in owners & legacy.keys()})

        def merged():
            stored = {**base, **self.validate_records(private)}
            for k, v in old.items():
                need(stored.get(k, v) == v, k + " differs from legacy config")
            return stored

        stored = merged()
        if write:
            need(req["token"] == token, "stale records preview")
            private[key] = req["value"]
            stored = merged()
            candidate = encode(private) + b"\n"
            need(raw is None or stat.S_IMODE(path.stat().st_mode) == 0o600, "expected mode 0600")
            need(self.record_inputs(req)[-1] == token, "records inputs changed")
            atomic(path, candidate, new=raw is None)
            _, actual, _, _, current, token = self.record_inputs(req)
            need(actual == candidate and current == context, "records changed, reconcile")
        return dict(stored=stored, legacy=legacy if key in owners else {}, token=token)

    def proposal(self, issue, revision, expected):
        """Only issue and content hashes cross the argument boundary."""
        info = self.resolve({"worker": True})
        need(info["issues"] and all(re.fullmatch("[0-9a-f]{40}(?:[0-9a-f]{24})?", h)
                                    for h in (issue, revision, expected or issue)))
        if not expected:
            self.preferences(info)
        folder = self.root
        for key in [info["id"], "refine-proposals", issue, revision]:
            folder /= key
            if not expected and not present(folder):
                folder.mkdir(mode=0o700)
            safe(folder, True, True)
        def blob(raw):
            need(raw)
            return subprocess.check_output(["git", "hash-object", "--stdin"], input=raw).decode().strip()
        raw = None if expected else sys.stdin.buffer.read()
        name = expected or blob(raw)
        path = folder / name
        if not expected and not present(path):
            atomic(path, raw, True, 0o400)
        saved = read(path, True)
        need((raw is None or saved == raw) and blob(saved) == name and
             self.resolve({"worker": True}) == info)
        return {"path": str(path), "hash": name}

    def settings(self, mode, checks):
        """One selected document. Pushed policy is always queried separately."""
        info = self.resolve({})
        if mode == "project":
            return info
        if info["mode"] == "ordinary":
            return None
        cfg = self.preferences(info, bool(checks.strip()))
        need(self.resolve({}) == info, "changed selection")
        if cfg is None:
            return None
        # A local preference may restrict an action but cannot authorize it.
        for key in ("trustedBots", "verifyCi", "verifyTiers", "release",
                    "superviseRepo.closeAccepted", "maintainRepo.schedule", "triageInbox.comment",
                    "work.refine.append", "work.refine.replaceBody", "work.review.githubLabelMirror",
                    "mergeDeps.merge", "mergeDeps.gitlab"):
            obj = cfg
            *fields, leaf = key.split(".")
            for part in fields:
                obj = obj.get(part) or {}
            if obj.get(leaf) is not False:
                obj.pop(leaf, None)
        if "trust" in cfg:
            cfg["trust"] = {k: v for k, v in cfg["trust"].items() if v == "manual"}
        hints = (((cfg.get("work") or {}).get("review") or {}).get("hints") or {})
        if "followUp" in hints:
            hints["followUp"] = {k: v for k, v in hints["followUp"].items() if v in (False, "list")}
        return cfg

    def drained(self, previous):
        pending = {}

        def scan(folder, deep=False):
            need(folder.resolve() == folder)
            if not present(folder):
                return
            for item in folder.iterdir():
                name = item.name
                need(not name.endswith((".lock", ".lease")) and folder.name != "leases",
                     "drain locks and leases first")
                if deep or name in ("gate", "push", "implement", "review", "refine",
                                    "leases", "refine-proposals", "drafts", "pending"):
                    need(not item.is_symlink())
                    if item.is_dir():
                        scan(item, True)
                    else:
                        pending[str(item)] = digest(read(item))

        if previous:
            scan(self.root / previous["id"], True)
        linked = self.common / "worktrees"
        need(linked.resolve() == linked)
        for admin in [self.common, *(linked.iterdir() if present(linked) else ())]:
            need(admin.resolve() == admin)
            for name in ("implement", "review", "refine", "tree", "store",
                         "tituskirch-work-review-queue", "tituskirch-skills-records"):
                need(not present(admin / (name + ".lock")), "drain outstanding locks")
            scan(admin / "tituskirch-skills/work")
        refs = git("for-each-ref", "refs/tituskirch-skills/pending/")
        if refs:
            pending["refs"] = digest(refs)
        return pending

    def repo_copy(self, path, files, tracker):
        # Compare literal paths against both trees. A missing tracked issue must
        # not disappear just because it is absent from the directory listing.
        need(self.main and self.main in path.parents and path.resolve() == path)
        rel = str(path.relative_to(self.main))
        expected = {str(f.relative_to(self.main)): raw for f, raw in files.items()}
        for tree in (["ls-tree", "-rz", "HEAD"], ["ls-files", "-sz"]):
            seen = set()
            for row in git("-C", str(self.main), "--literal-pathspecs", *tree, "--",
                           *([rel] if tracker else expected)).split(b"\0")[:-1]:
                fields, name = row.decode().split("\t", 1)
                if tracker and not name.endswith(".md"):
                    continue
                mode, a, b = fields.split()
                need(mode.startswith("100") and (a == "blob" or b == "0") and
                     name in expected and read(self.main / name) == expected[name] ==
                     git("cat-file", "blob", b if a == "blob" else a), "verify committed copy")
                seen.add(name)
            need(seen == expected.keys(), "missing or extra issue or config")

    def transfer_plan(self, req):
        domain, action = req["domain"], req["action"]
        tracker = domain == "issues"
        moving, returning = action == "migrate", action == "return"
        need(domain in ("issues", "config") and action in ("migrate", "stage", "return"))
        source, target = location(req["source"]), location(req["target"])
        need(returning == ("repo" in req))
        repo = location(req["repo"]) if returning else None
        records = req.get("records", False)
        need(type(records) is bool and not (tracker and records))
        old = self.data or {}
        need("writing" not in old and not present(self.pending), "recover interrupted operation")
        active = old.get(domain)
        committed = self.committed()
        if returning and not tracker and active:
            # A return can add a competing config. Verify the approved copy below.
            self.data = {**old, "committed": seal(committed)}
        self.resolve({"inspect": True})
        self.data = old or None
        if active:
            need(str(source) == active["path"])
        else:
            need(moving and self.main)
        local = None
        store = old.get("issues")
        if (not store or (tracker and returning)) and self.main:
            local = self.repo_dir()
            need(self.main in local.parents and local.resolve() == local and
                 all(separate(local, r) for r in self.roots if r != self.main))
        if not active or returning:
            inside = repo or source
            need(self.main and inside == (local if tracker else self.main / committed["name"]),
                 "use the supported main-tree location")
        folder = target if tracker else target.parent
        need(target == self.outside(target) and separate(self.root, target) and
             separate(source, target) and ".git" not in target.parts)
        safe(folder, True)
        other = old.get("config" if tracker else "issues")
        if other:
            need(separate(Path(other["path"]), target))
        pending = self.drained(old)
        directory = Path(store["path"]) if store else local
        payload = {}
        numbers = []
        if directory and (tracker or present(directory)):
            safe(directory, True)
            for f in sorted(directory.iterdir()):
                if not f.name.endswith(".md"):
                    need(not f.name.endswith((".lock", ".lease")), "drain tracker first")
                    if f.name not in (OWNER, JOURNAL, ".git"):
                        need(not f.is_symlink() and f.is_file(), "reconcile extra store directory")
                        pending[str(f)] = digest(read(f))
                    continue
                match = re.fullmatch(r"([0-9]{4,})-[a-zA-Z0-9_.-]+\.md", f.name)
                need(match and int(match[1]) not in numbers, "invalid or duplicate issue")
                n = int(match[1])
                raw = read(f)
                need(issue(raw, n)["state"] not in ("implementing", "refining"), "live lease")
                numbers.append(n)
                payload[f.name] = raw
        if tracker:
            need(store or payload, "missing committed tracker")
        else:
            if local:
                self.repo_copy(local, {local / k: v for k, v in payload.items()}, True)
            name = ".tituskirch-skills.records.json"
            need(name not in (source.name, target.name) and source.suffix == target.suffix and
                 source.suffix in (".json", ".yaml", ".yml") and
                 (not returning or repo.suffix == source.suffix))
            payload = {target.name: read(source)}
            if records:
                need(separate(self.root, folder / name) and self.outside(folder / name) == folder / name)
                payload[name] = read(source.parent / name)
        if not active or returning:
            copies = {(inside / k if tracker else inside if k == target.name else inside.parent / k): v
                      for k, v in payload.items()}
            self.repo_copy(inside, copies, tracker)
            if returning and tracker:
                safe(repo, True)
                need({p.name for p in repo.iterdir() if p.name.endswith(".md")} == set(payload))
        evidence, preserved = req.get("evidence"), req.get("preserved")
        need(isinstance(evidence, str) and evidence.strip() and
             (not pending or isinstance(preserved, str) and preserved.strip()),
             "document drain and separate preservation of drafts and proposals")
        head = git("-C", str(self.main), "rev-parse", "HEAD").decode().strip() if self.main else None
        origin = dict(revision=head if not active else seal(active), history="unknown",
                      checkpoint=store["checkpoint"] if tracker and store else None,
                      hashes={k: digest(v) for k, v in payload.items()})
        if hasattr(self, "first_transfer"):
            # Keep origin distinct from the new HEAD.
            origin["revision"] = self.first_transfer["origin"]["revision"]
        plan = dict(domain=domain, source=str(source), target=str(target), origin=origin,
                    clone=self.identity, prior=seal(old), folder=stamp(folder), inode=stamp(source))
        need(getattr(self, "first_transfer", plan) == plan,
             f"{domain} transfer changed, keep both copies and preview the original inputs again")
        receipt = self.root / ("transfer-" + seal(plan) + ".json")
        intent = decode(read(receipt, True)) if present(receipt) else None
        need(intent or not hasattr(self, "first_transfer"), "lost transfer receipt")
        if intent:
            need(intent["plan"] == plan and intent["action"] == ("migrate" if moving else "stage"))
        if returning:
            need(intent and "staged" in intent, "stage and verify an outside copy first")
        if tracker and moving and intent:
            log = dict(store=intent["store"], entries=[], origin=origin)
            payload = {OWNER: encode(dict(store=log["store"], binding=intent["id"])) + b"\n",
                       JOURNAL: encode(log) + b"\n", **payload}
        found = ({p.name for p in folder.iterdir() if p.name != ".git"} if tracker else
                 {k for k in payload if present(folder / k)})
        collisions = sorted(found - (set(payload) if intent else set()))
        if intent:
            for k in found & set(payload):
                need(read(folder / k, k == JOURNAL) == payload[k], "staged copy changed")
            if "staged" in intent:
                need(intent["staged"] == {k: stamp(folder / k) for k in payload})
        info = dict(**plan, action=action, repo=req.get("repo"), head=head, committed=committed,
                    collisions=collisions, renew=numbers if tracker else [], pending=pending,
                    evidence=evidence, preserved=preserved)
        if not tracker:
            info["config"] = payload[target.name].decode()
            info["records"] = records
            if not records and present(source.parent / name):
                info["retainedRecords"] = digest(read(source.parent / name))
        return info, receipt, intent, folder, payload, plan

    def transfer(self, req, preview):
        info, receipt, intent, folder, payload, plan = self.transfer_plan(req)
        token = seal(info)
        tracker = info["domain"] == "issues"
        issues = [info["inode"], info["origin"]["hashes"]] if tracker else None
        first = self.first_receipt("transfer", token, [info["source"], info["target"],
                                   info["folder"], info.get("records"), issues])
        if preview:
            return dict(info, token=token)
        need(req.get("operator") is True and req.get("token") == token and not info["collisions"],
             "confirm a fresh transfer preview with no collisions")
        if not hasattr(self, "lock_fd"):
            self.lock(first)
            return self.transfer(req, False)
        old = self.data or {}
        action = info["action"]
        if not intent:
            save(receipt, dict(plan=plan, prior=old, preview=info, action=action,
                               id=secrets.token_hex(16) if tracker or not old else old["id"],
                               store=secrets.token_hex(16)), True)
            return self.transfer(req, False)
        for k, raw in payload.items():
            dest = folder / k
            if not present(dest):
                need(action != "return" and self.outside(dest) == dest and
                     stamp(folder) == info["folder"])
                atomic(dest, raw, True)
        need(self.transfer_plan(req)[0] == info and all(read(folder / k) == raw
             for k, raw in payload.items()), "transfer changed, recheck copies")
        if action == "stage":
            intent["staged"] = {k: stamp(folder / k) for k in payload}
            save(receipt, intent)
            return {"staged": info["target"]}
        obj = dict(v=1, id=intent["id"], clone=self.identity, config=old.get("config"),
                   issues=None, committed=seal(info["committed"]))
        if not tracker:
            obj.update(old)
            obj.update(config=None, committed=seal(info["committed"]))
        else:
            obj["highest"] = self.highest(info["renew"])
        if action == "migrate":
            item = self.target(info["target"], tracker)
            if tracker:
                log = decode(payload[JOURNAL])
                item.update(store=log["store"], count=0, checkpoint=seal(log))
            else:
                item.update(hash=info["origin"]["hashes"][Path(info["target"]).name])
            obj[info["domain"]] = item
        self.data = obj
        result = self.resolve({})
        need((decode(read(self.path, True)) if present(self.path) else {}) == old,
             "binding changed during transfer")
        need(self.drained(old) == {k: v for k, v in info["pending"].items()
                 if k == "refs" or any(d in Path(k).parents for d in (self.common, self.root))})
        self.persist()
        return self.resolve({}) if result["mode"] == "ordinary" else result

    def run(self, cmd, req):
        here = Path(__file__).parent
        subprocess.run(["sh", here / "check-dependencies.sh", here.parent, "--core-only=4"],
                       check=True, stdout=subprocess.DEVNULL)
        if cmd in ("preview", "bind", "recover-binding"):
            need(not os.getenv("TITUSKIRCH_PROJECT_STATE") and not os.getenv("TITUSKIRCH_PROJECT_BINDING"),
                 "bind only from the coordinating account outside a worker selection")
        self.lock()
        if hasattr(self, "initial") and self.initial[0] == "bind":
            need(cmd in ("preview", "bind"), "resume the original selection")
        elif hasattr(self, "initial") or hasattr(self, "first_transfer"):
            if cmd == "status":
                return {"mode": "unconfirmed", "transfer": "pending"}
            need(cmd in ("transfer-preview", "transfer"), "reconcile the interrupted transfer")
        if cmd == "recover-binding":
            need(req.get("operator") is True)
            return self.finish_binding(recovering=True)
        need(not present(self.pending), "incomplete confirmation, inspect and recover binding")
        need(not (self.data or {}).get("writing") or cmd == "recover", "recover interrupted write")
        if cmd in ("preview", "bind"):
            return self.bind(req, cmd == "preview")
        if cmd == "pending":
            return self.proposal(*sys.argv[2:])
        if cmd == "settings":
            return self.settings(*sys.argv[2:])
        if cmd in ("status", "resolve"):
            return self.resolve({**req, "inspect": cmd == "status"})
        if cmd == "records":
            return self.records(req)
        if cmd in ("link-plan", "link", "linkage", "reconcile"):
            return self.link_work(cmd, req)
        if cmd in ("transfer-preview", "transfer"):
            return self.transfer(req, cmd == "transfer-preview")
        return self.store(cmd, req)


if __name__ == "__main__":
    os.umask(0o077)
    try:
        cmd = sys.argv[1]
        answer = Project().run(cmd, {} if cmd == "pending" else decode(sys.stdin.read() or "{}"))
        if answer is not None:
            print(json.dumps(answer))
    except (OSError, ValueError, LookupError, TypeError, AttributeError, RecursionError, subprocess.SubprocessError) as err:
        reason = str(err) if type(err) == ValueError else "unavailable or malformed binding"
        sys.exit("Hold: " + reason)
